// Package notify provides a transport-agnostic in-memory notification hub.
//
// The hub only manages in-process subscriptions, channel matching, per-user
// connection limits, a bounded ring of recent messages (for optional polling
// fallback) and graceful shutdown. It has no dependency on Fiber, Casbin or
// GORM: authorization is injected as a PermissionChecker callback so the
// caller keeps ownership of policy decisions.
package notify

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"sync"
	"time"
)

// ErrHubClosed is returned when the hub no longer accepts publishes or
// subscriptions.
var ErrHubClosed = errors.New("notify: hub closed")

const (
	defaultMaxConnsPerUser = 5
	defaultQueueSize       = 64
	defaultHistorySize     = 200
	defaultHistoryTTL      = 5 * time.Minute
)

// Actor is the identity attached to a subscription. The hub never resolves
// roles itself; Role is only used to consult the injected PermissionChecker.
type Actor struct {
	ID       uint
	Username string
	Role     string
	RoleID   uint
}

// Message is the unit published to subscribers and kept in the history buffer.
type Message struct {
	ID         string    `json:"id,omitempty"`
	Channel    string    `json:"channel"`
	Event      string    `json:"event,omitempty"`
	Permission string    `json:"-"`
	Payload    any       `json:"payload,omitempty"`
	CreatedAt  time.Time `json:"created_at"`
}

// PermissionChecker returns true if role is allowed to receive permission.
// When nil, messages with a non-empty Permission fail closed (denied).
type PermissionChecker func(role, permission string) bool

// Hub is the publishing surface shared by transports (SSE, WebSocket, polling).
type Hub interface {
	Publish(ctx context.Context, msg Message) error
	PublishToUser(ctx context.Context, userID uint, msg Message) error
	DisconnectUser(userID uint)
	Close() error
}

// MemoryHubOptions configures a MemoryHub. Non-positive values select defaults.
type MemoryHubOptions struct {
	MaxConnsPerUser int           // <=0 defaults to 5
	QueueSize       int           // <=0 defaults to 64
	HistorySize     int           // <=0 defaults to 200
	HistoryTTL      time.Duration // <=0 defaults to 5 * time.Minute
	CanDeliver      PermissionChecker
}

func normalizeOptions(opts MemoryHubOptions) MemoryHubOptions {
	if opts.MaxConnsPerUser <= 0 {
		opts.MaxConnsPerUser = defaultMaxConnsPerUser
	}
	if opts.QueueSize <= 0 {
		opts.QueueSize = defaultQueueSize
	}
	if opts.HistorySize <= 0 {
		opts.HistorySize = defaultHistorySize
	}
	if opts.HistoryTTL <= 0 {
		opts.HistoryTTL = defaultHistoryTTL
	}
	return opts
}

// normalizeChannels trims and de-duplicates channel patterns. An empty result
// or an explicit "*" means "all channels".
func normalizeChannels(list []string) (channels []string, all bool) {
	seen := make(map[string]struct{}, len(list))
	for _, c := range list {
		c = strings.TrimSpace(c)
		if c == "" {
			continue
		}
		if c == "*" {
			all = true
			continue
		}
		if _, ok := seen[c]; ok {
			continue
		}
		seen[c] = struct{}{}
		channels = append(channels, c)
	}
	if len(channels) == 0 {
		all = true
	}
	return channels, all
}

// matchPattern reports whether pattern selects channel. Supported forms are the
// exact channel, the global "*" and a trailing wildcard "prefix.*" which also
// matches the bare prefix ("orders.*" matches "orders" and "orders.created").
func matchPattern(pattern, channel string) bool {
	if pattern == "" || channel == "" {
		return false
	}
	if pattern == "*" {
		return true
	}
	if pattern == channel {
		return true
	}
	if base, ok := strings.CutSuffix(pattern, ".*"); ok {
		return channel == base || strings.HasPrefix(channel, base+".")
	}
	return false
}

func matchAny(channels []string, all bool, channel string) bool {
	if all {
		return true
	}
	for _, p := range channels {
		if matchPattern(p, channel) {
			return true
		}
	}
	return false
}

// Subscription is a single active connection. The caller consumes it with
//
//	select {
//	case m := <-sub.C():
//	case <-sub.Done():
//	}
//
// Closing the subscription never closes C(), so publishers cannot panic on a
// send racing with Close; the done channel is the shutdown signal instead.
type Subscription struct {
	hub   *MemoryHub
	actor Actor
	id    uint64

	c    chan Message
	done chan struct{}

	chMu     sync.RWMutex
	channels []string
	all      bool

	closeOnce sync.Once
}

// C returns the message stream. It is never closed.
func (s *Subscription) C() <-chan Message { return s.c }

// Done is closed when the subscription is closed or evicted.
func (s *Subscription) Done() <-chan struct{} { return s.done }

// Actor returns the identity bound to this subscription.
func (s *Subscription) Actor() Actor { return s.actor }

// AddChannels adds channel patterns to the subscription. Adding "*" makes the
// subscription receive every channel.
func (s *Subscription) AddChannels(channels []string) {
	add, addAll := normalizeChannels(channels)
	s.chMu.Lock()
	defer s.chMu.Unlock()
	if addAll {
		s.all = true
	}
	seen := make(map[string]struct{}, len(s.channels)+len(add))
	for _, c := range s.channels {
		seen[c] = struct{}{}
	}
	for _, c := range add {
		if _, ok := seen[c]; ok {
			continue
		}
		seen[c] = struct{}{}
		s.channels = append(s.channels, c)
	}
}

// RemoveChannels removes channel patterns from the subscription. Removing "*"
// turns the global match off.
func (s *Subscription) RemoveChannels(channels []string) {
	drop := make(map[string]struct{}, len(channels))
	dropAll := false
	for _, c := range channels {
		c = strings.TrimSpace(c)
		if c == "" {
			continue
		}
		if c == "*" {
			dropAll = true
			continue
		}
		drop[c] = struct{}{}
	}
	s.chMu.Lock()
	defer s.chMu.Unlock()
	if dropAll {
		s.all = false
	}
	if len(drop) == 0 {
		return
	}
	kept := s.channels[:0]
	for _, c := range s.channels {
		if _, ok := drop[c]; ok {
			continue
		}
		kept = append(kept, c)
	}
	s.channels = kept
}

// SetChannels replaces the subscription channel set. An empty list or "*"
// means "all channels".
func (s *Subscription) SetChannels(channels []string) {
	next, all := normalizeChannels(channels)
	s.chMu.Lock()
	defer s.chMu.Unlock()
	s.channels = next
	s.all = all
}

func (s *Subscription) matches(channel string) bool {
	s.chMu.RLock()
	defer s.chMu.RUnlock()
	return matchAny(s.channels, s.all, channel)
}

// trySend delivers without blocking the publisher. When the queue is full the
// oldest queued message is dropped so the newest one always wins.
func (s *Subscription) trySend(msg Message) {
	select {
	case <-s.done:
		return
	default:
	}
	select {
	case s.c <- msg:
		return
	default:
	}
	select {
	case <-s.c:
	default:
	}
	select {
	case s.c <- msg:
	default:
	}
}

// Close detaches the subscription from its hub and signals Done. It is
// idempotent and safe to call concurrently.
func (s *Subscription) Close() {
	s.closeOnce.Do(func() {
		if s.hub != nil {
			s.hub.detach(s)
		}
		close(s.done)
	})
}

type historyEntry struct {
	id           string
	targetUserID uint
	message      Message
	createdAt    time.Time
}

// MemoryHub is the in-process Hub implementation. It is safe for concurrent use.
type MemoryHub struct {
	opts MemoryHubOptions

	mu         sync.Mutex
	closed     bool
	seq        uint64
	lastID     string
	nextSubID  uint64
	subs       map[uint64]*Subscription
	byUser     map[uint][]uint64
	canDeliver PermissionChecker

	histMu  sync.Mutex
	history []historyEntry
}

// NewMemoryHub creates a hub with the given options, filling defaults.
func NewMemoryHub(opts MemoryHubOptions) *MemoryHub {
	opts = normalizeOptions(opts)
	return &MemoryHub{
		opts:       opts,
		subs:       make(map[uint64]*Subscription),
		byUser:     make(map[uint][]uint64),
		canDeliver: opts.CanDeliver,
	}
}

// SetPermissionChecker replaces the authorization callback. A nil checker makes
// permission-carrying messages fail closed.
func (h *MemoryHub) SetPermissionChecker(fn PermissionChecker) {
	h.mu.Lock()
	h.canDeliver = fn
	h.mu.Unlock()
}

// Subscribe registers a new subscription. When the actor already holds
// MaxConnsPerUser connections, the oldest one is closed first (FIFO).
func (h *MemoryHub) Subscribe(actor Actor, channels []string) (*Subscription, error) {
	chans, all := normalizeChannels(channels)

	h.mu.Lock()
	if h.closed {
		h.mu.Unlock()
		return nil, ErrHubClosed
	}

	var evicted []*Subscription
	for len(h.byUser[actor.ID]) >= h.opts.MaxConnsPerUser {
		oldestID := h.byUser[actor.ID][0]
		old, ok := h.subs[oldestID]
		h.removeLocked(oldestID)
		if ok {
			evicted = append(evicted, old)
		}
	}

	h.nextSubID++
	sub := &Subscription{
		hub:      h,
		actor:    actor,
		id:       h.nextSubID,
		c:        make(chan Message, h.opts.QueueSize),
		done:     make(chan struct{}),
		channels: chans,
		all:      all,
	}
	h.subs[sub.id] = sub
	h.byUser[actor.ID] = append(h.byUser[actor.ID], sub.id)
	h.mu.Unlock()

	for _, old := range evicted {
		old.Close()
	}
	return sub, nil
}

// Publish broadcasts msg to every matching subscription of every user.
func (h *MemoryHub) Publish(ctx context.Context, msg Message) error {
	return h.publish(ctx, 0, true, msg)
}

// PublishToUser delivers msg to matching subscriptions of userID only. A zero
// user id is rejected as a no-op so it can never turn into a broadcast.
func (h *MemoryHub) PublishToUser(ctx context.Context, userID uint, msg Message) error {
	if userID == 0 {
		if ctx != nil {
			if err := ctx.Err(); err != nil {
				return err
			}
		}
		return nil
	}
	return h.publish(ctx, userID, false, msg)
}

func (h *MemoryHub) publish(ctx context.Context, targetUserID uint, broadcast bool, msg Message) error {
	if ctx != nil {
		if err := ctx.Err(); err != nil {
			return err
		}
	}

	h.mu.Lock()
	if h.closed {
		h.mu.Unlock()
		return ErrHubClosed
	}
	if msg.CreatedAt.IsZero() {
		msg.CreatedAt = time.Now().UTC()
	}
	h.seq++
	if msg.ID == "" {
		msg.ID = strconv.FormatUint(h.seq, 10)
	}
	h.lastID = msg.ID
	canDeliver := h.canDeliver

	subs := make([]*Subscription, 0, len(h.subs))
	for _, s := range h.subs {
		if !broadcast && s.actor.ID != targetUserID {
			continue
		}
		subs = append(subs, s)
	}
	h.mu.Unlock()

	h.record(historyEntry{
		id:           msg.ID,
		targetUserID: targetUserID,
		message:      msg,
		createdAt:    msg.CreatedAt,
	})

	for _, s := range subs {
		if msg.Permission != "" {
			if canDeliver == nil || !canDeliver(s.actor.Role, msg.Permission) {
				continue
			}
		}
		if !s.matches(msg.Channel) {
			continue
		}
		s.trySend(msg)
	}
	return nil
}

func (h *MemoryHub) record(e historyEntry) {
	h.histMu.Lock()
	defer h.histMu.Unlock()
	h.history = append(h.history, e)
	if over := len(h.history) - h.opts.HistorySize; over > 0 {
		copy(h.history, h.history[over:])
		h.history = h.history[:h.opts.HistorySize]
	}
}

// Poll replays matching history entries newer than sinceID. It is the optional
// fallback when a live transport is unavailable.
//
// An empty sinceID returns no messages, only the cursor to start from, so a
// fresh subscriber never replays the whole buffer. When sinceID is no longer in
// the buffer every non-expired matching entry is returned.
func (h *MemoryHub) Poll(actor Actor, channels []string, sinceID string) ([]Message, string) {
	chans, all := normalizeChannels(channels)

	h.mu.Lock()
	lastID := h.lastID
	canDeliver := h.canDeliver
	h.mu.Unlock()

	h.histMu.Lock()
	history := make([]historyEntry, len(h.history))
	copy(history, h.history)
	h.histMu.Unlock()

	latestID := lastID
	if latestID == "" && len(history) > 0 {
		latestID = history[len(history)-1].id
	}
	if sinceID == "" {
		return nil, latestID
	}

	start := 0
	for i, e := range history {
		if e.id == sinceID {
			start = i + 1
			break
		}
	}

	cutoff := time.Now().UTC().Add(-h.opts.HistoryTTL)
	var out []Message
	for _, e := range history[start:] {
		if e.createdAt.Before(cutoff) {
			continue
		}
		if e.targetUserID != 0 && e.targetUserID != actor.ID {
			continue
		}
		if !matchAny(chans, all, e.message.Channel) {
			continue
		}
		if e.message.Permission != "" {
			if canDeliver == nil || !canDeliver(actor.Role, e.message.Permission) {
				continue
			}
		}
		out = append(out, e.message)
	}
	return out, latestID
}

// DisconnectUser closes every active subscription of userID.
func (h *MemoryHub) DisconnectUser(userID uint) {
	h.mu.Lock()
	ids := append([]uint64(nil), h.byUser[userID]...)
	subs := make([]*Subscription, 0, len(ids))
	for _, id := range ids {
		if s, ok := h.subs[id]; ok {
			subs = append(subs, s)
		}
	}
	h.mu.Unlock()

	for _, s := range subs {
		s.Close()
	}
}

// ActiveCount reports how many subscriptions userID currently holds.
func (h *MemoryHub) ActiveCount(userID uint) int {
	h.mu.Lock()
	defer h.mu.Unlock()
	return len(h.byUser[userID])
}

// Close shuts the hub down and closes all subscriptions. It is idempotent.
func (h *MemoryHub) Close() error {
	h.mu.Lock()
	if h.closed {
		h.mu.Unlock()
		return nil
	}
	h.closed = true
	subs := make([]*Subscription, 0, len(h.subs))
	for _, s := range h.subs {
		subs = append(subs, s)
	}
	h.subs = make(map[uint64]*Subscription)
	h.byUser = make(map[uint][]uint64)
	h.mu.Unlock()

	for _, s := range subs {
		s.Close()
	}
	return nil
}

func (h *MemoryHub) detach(s *Subscription) {
	if s == nil {
		return
	}
	h.mu.Lock()
	h.removeLocked(s.id)
	h.mu.Unlock()
}

// removeLocked drops the subscription bookkeeping; callers hold h.mu.
func (h *MemoryHub) removeLocked(subID uint64) {
	s, ok := h.subs[subID]
	if !ok {
		return
	}
	delete(h.subs, subID)
	list := h.byUser[s.actor.ID]
	for i, id := range list {
		if id != subID {
			continue
		}
		list = append(list[:i], list[i+1:]...)
		break
	}
	if len(list) == 0 {
		delete(h.byUser, s.actor.ID)
		return
	}
	h.byUser[s.actor.ID] = list
}
