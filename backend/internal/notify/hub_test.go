package notify

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"testing"
	"time"
)

func mustSubscribe(t *testing.T, h *MemoryHub, actor Actor, channels ...string) *Subscription {
	t.Helper()
	sub, err := h.Subscribe(actor, channels)
	if err != nil {
		t.Fatalf("Subscribe(%d, %v): %v", actor.ID, channels, err)
	}
	return sub
}

func wantMessage(t *testing.T, sub *Subscription) Message {
	t.Helper()
	select {
	case m := <-sub.C():
		return m
	case <-time.After(2 * time.Second):
		t.Fatalf("timed out waiting for message on subscription %d", sub.Actor().ID)
		return Message{}
	}
}

func wantNoMessage(t *testing.T, sub *Subscription) {
	t.Helper()
	select {
	case m := <-sub.C():
		t.Fatalf("unexpected message on subscription %d: %+v", sub.Actor().ID, m)
	case <-time.After(50 * time.Millisecond):
	}
}

func wantClosed(t *testing.T, sub *Subscription) {
	t.Helper()
	select {
	case <-sub.Done():
	case <-time.After(2 * time.Second):
		t.Fatalf("subscription %d was not closed", sub.Actor().ID)
	}
}

func wantOpen(t *testing.T, sub *Subscription) {
	t.Helper()
	select {
	case <-sub.Done():
		t.Fatalf("subscription %d was unexpectedly closed", sub.Actor().ID)
	default:
	}
}

// 1. Broadcast and channel matching: exact, "*" and "prefix.*".
func TestMemoryHub_BroadcastAndChannelMatch(t *testing.T) {
	h := NewMemoryHub(MemoryHubOptions{})
	defer h.Close()

	exact := mustSubscribe(t, h, Actor{ID: 1, Role: "admin"}, "orders.created")
	wildcard := mustSubscribe(t, h, Actor{ID: 2, Role: "admin"}, "*")
	prefix := mustSubscribe(t, h, Actor{ID: 3, Role: "admin"}, "orders.*")
	other := mustSubscribe(t, h, Actor{ID: 4, Role: "admin"}, "billing.*")
	empty := mustSubscribe(t, h, Actor{ID: 5, Role: "admin"})

	if err := h.Publish(context.Background(), Message{Channel: "orders.created", Payload: "first"}); err != nil {
		t.Fatalf("Publish: %v", err)
	}

	for _, sub := range []*Subscription{exact, wildcard, prefix, empty} {
		got := wantMessage(t, sub)
		if got.Channel != "orders.created" {
			t.Fatalf("sub %d channel = %q", sub.Actor().ID, got.Channel)
		}
		if got.ID == "" {
			t.Fatalf("sub %d got empty message id", sub.Actor().ID)
		}
		if got.CreatedAt.IsZero() {
			t.Fatalf("sub %d got zero CreatedAt", sub.Actor().ID)
		}
	}
	wantNoMessage(t, other)

	// "orders.*" also matches the bare prefix channel.
	if err := h.Publish(context.Background(), Message{Channel: "orders"}); err != nil {
		t.Fatalf("Publish: %v", err)
	}
	wantMessage(t, prefix)
	wantMessage(t, wildcard)
	wantMessage(t, empty)
	wantNoMessage(t, exact)
	wantNoMessage(t, other)
}

// 2. AddChannels / RemoveChannels / SetChannels take effect immediately.
func TestMemoryHub_DynamicChannels(t *testing.T) {
	h := NewMemoryHub(MemoryHubOptions{})
	defer h.Close()

	sub := mustSubscribe(t, h, Actor{ID: 1, Role: "admin"}, "orders.*")
	wantNoMessage(t, sub)

	sub.AddChannels([]string{"billing.created"})
	if err := h.Publish(context.Background(), Message{Channel: "billing.created"}); err != nil {
		t.Fatalf("Publish: %v", err)
	}
	wantMessage(t, sub)

	sub.RemoveChannels([]string{"orders.*"})
	if err := h.Publish(context.Background(), Message{Channel: "orders.created"}); err != nil {
		t.Fatalf("Publish: %v", err)
	}
	wantNoMessage(t, sub)
	if err := h.Publish(context.Background(), Message{Channel: "billing.created"}); err != nil {
		t.Fatalf("Publish: %v", err)
	}
	wantMessage(t, sub)

	sub.SetChannels([]string{"*"})
	if err := h.Publish(context.Background(), Message{Channel: "anything.at.all"}); err != nil {
		t.Fatalf("Publish: %v", err)
	}
	wantMessage(t, sub)

	// Removing "*" stops the global match.
	sub.RemoveChannels([]string{"*"})
	if err := h.Publish(context.Background(), Message{Channel: "anything.at.all"}); err != nil {
		t.Fatalf("Publish: %v", err)
	}
	wantNoMessage(t, sub)

	sub.SetChannels(nil)
	if err := h.Publish(context.Background(), Message{Channel: "after.reset"}); err != nil {
		t.Fatalf("Publish: %v", err)
	}
	wantMessage(t, sub)
}

// 3. PublishToUser only reaches the target user.
func TestMemoryHub_PublishToUser(t *testing.T) {
	h := NewMemoryHub(MemoryHubOptions{})
	defer h.Close()

	user1 := mustSubscribe(t, h, Actor{ID: 1, Role: "user"}, "*")
	user1b := mustSubscribe(t, h, Actor{ID: 1, Role: "user"}, "orders.*")
	user2 := mustSubscribe(t, h, Actor{ID: 2, Role: "user"}, "*")

	if err := h.PublishToUser(context.Background(), 1, Message{Channel: "orders.created"}); err != nil {
		t.Fatalf("PublishToUser: %v", err)
	}
	wantMessage(t, user1)
	wantMessage(t, user1b)
	wantNoMessage(t, user2)

	// Zero target must not degrade into a broadcast.
	if err := h.PublishToUser(context.Background(), 0, Message{Channel: "orders.created"}); err != nil {
		t.Fatalf("PublishToUser(0): %v", err)
	}
	wantNoMessage(t, user1)
	wantNoMessage(t, user2)
}

// 4. Permission isolation, including fail-closed when no checker is installed.
func TestMemoryHub_PermissionIsolation(t *testing.T) {
	allowed := map[string]bool{"admin": true}
	h := NewMemoryHub(MemoryHubOptions{
		CanDeliver: func(role, permission string) bool {
			return allowed[role] && permission == "orders:read"
		},
	})
	defer h.Close()

	admin := mustSubscribe(t, h, Actor{ID: 1, Role: "admin"}, "*")
	viewer := mustSubscribe(t, h, Actor{ID: 2, Role: "viewer"}, "*")

	if err := h.Publish(context.Background(), Message{Channel: "orders.created", Permission: "orders:read"}); err != nil {
		t.Fatalf("Publish: %v", err)
	}
	wantMessage(t, admin)
	wantNoMessage(t, viewer)

	// A permission the checker denies for everyone is delivered to nobody.
	if err := h.Publish(context.Background(), Message{Channel: "orders.created", Permission: "orders:delete"}); err != nil {
		t.Fatalf("Publish: %v", err)
	}
	wantNoMessage(t, admin)
	wantNoMessage(t, viewer)

	// Messages without Permission skip the check entirely.
	if err := h.Publish(context.Background(), Message{Channel: "orders.created"}); err != nil {
		t.Fatalf("Publish: %v", err)
	}
	wantMessage(t, admin)
	wantMessage(t, viewer)

	// Fail closed: a nil checker blocks permission-carrying messages.
	h.SetPermissionChecker(nil)
	if err := h.Publish(context.Background(), Message{Channel: "orders.created", Permission: "orders:read"}); err != nil {
		t.Fatalf("Publish: %v", err)
	}
	wantNoMessage(t, admin)
	wantNoMessage(t, viewer)

	// Re-installing a checker takes effect immediately.
	h.SetPermissionChecker(func(role, permission string) bool { return true })
	if err := h.Publish(context.Background(), Message{Channel: "orders.created", Permission: "orders:read"}); err != nil {
		t.Fatalf("Publish: %v", err)
	}
	wantMessage(t, admin)
	wantMessage(t, viewer)
}

// 5. Per-user connection limit evicts the oldest subscription (FIFO).
func TestMemoryHub_MaxConnsPerUser(t *testing.T) {
	h := NewMemoryHub(MemoryHubOptions{MaxConnsPerUser: 2})
	defer h.Close()

	actor := Actor{ID: 7, Role: "user"}
	first := mustSubscribe(t, h, actor, "*")
	second := mustSubscribe(t, h, actor, "*")
	if got := h.ActiveCount(actor.ID); got != 2 {
		t.Fatalf("ActiveCount = %d, want 2", got)
	}

	third := mustSubscribe(t, h, actor, "*")
	wantClosed(t, first)
	wantOpen(t, second)
	wantOpen(t, third)
	if got := h.ActiveCount(actor.ID); got != 2 {
		t.Fatalf("ActiveCount after eviction = %d, want 2", got)
	}

	// Another user is unaffected by another user's eviction.
	other := mustSubscribe(t, h, Actor{ID: 8, Role: "user"}, "*")
	if err := h.Publish(context.Background(), Message{Channel: "orders.created"}); err != nil {
		t.Fatalf("Publish: %v", err)
	}
	wantMessage(t, second)
	wantMessage(t, third)
	wantMessage(t, other)
}

// 6. Poll: cursor-only first call, incremental fetch, filters and TTL.
func TestMemoryHub_Poll(t *testing.T) {
	allowed := map[string]bool{"admin": true}
	h := NewMemoryHub(MemoryHubOptions{
		HistorySize: 10,
		HistoryTTL:  time.Minute,
		CanDeliver:  func(role, _ string) bool { return allowed[role] },
	})
	defer h.Close()

	user1 := Actor{ID: 1, Role: "admin"}
	user2 := Actor{ID: 2, Role: "user"}

	ctx := context.Background()
	if err := h.Publish(ctx, Message{Channel: "orders.created"}); err != nil { // 1
		t.Fatalf("Publish: %v", err)
	}
	if err := h.Publish(ctx, Message{Channel: "orders.paid"}); err != nil { // 2
		t.Fatalf("Publish: %v", err)
	}
	if err := h.Publish(ctx, Message{Channel: "billing.created"}); err != nil { // 3
		t.Fatalf("Publish: %v", err)
	}
	if err := h.PublishToUser(ctx, user2.ID, Message{Channel: "orders.created"}); err != nil { // 4
		t.Fatalf("PublishToUser: %v", err)
	}
	if err := h.Publish(ctx, Message{Channel: "orders.deleted", Permission: "orders:delete"}); err != nil { // 5
		t.Fatalf("Publish: %v", err)
	}

	msgs, latest := h.Poll(user1, nil, "")
	if msgs != nil {
		t.Fatalf("first poll messages = %+v, want nil", msgs)
	}
	if latest != "5" {
		t.Fatalf("latest cursor = %q, want 5", latest)
	}

	msgs, latest = h.Poll(user1, []string{"orders.*"}, "1")
	if latest != "5" {
		t.Fatalf("latest cursor = %q, want 5", latest)
	}
	gotIDs := ids(msgs)
	// 2 (orders.paid) and 5 (orders.deleted, admin allowed); 4 is user2-only.
	if want := []string{"2", "5"}; !equalStrings(gotIDs, want) {
		t.Fatalf("poll ids = %v, want %v", gotIDs, want)
	}

	// Non-admin misses the permission-gated message.
	msgs, _ = h.Poll(user2, []string{"orders.*"}, "1")
	if want := []string{"2", "4"}; !equalStrings(ids(msgs), want) {
		t.Fatalf("user2 poll ids = %v, want %v", ids(msgs), want)
	}

	// Cursor at the newest entry yields nothing.
	msgs, _ = h.Poll(user1, nil, "5")
	if len(msgs) != 0 {
		t.Fatalf("poll from latest returned %+v", msgs)
	}

	// A cursor that has slid out of the buffer replays the whole buffer.
	if err := h.Publish(ctx, Message{Channel: "orders.created"}); err != nil { // 6
		t.Fatalf("Publish: %v", err)
	}
	// 4 stays hidden: it was addressed to user2 only.
	msgs, _ = h.Poll(user1, nil, "gone")
	if want := []string{"1", "2", "3", "5", "6"}; !equalStrings(ids(msgs), want) {
		t.Fatalf("lost cursor poll ids = %v, want %v", ids(msgs), want)
	}

	// History size is bounded: only the newest HistorySize entries survive.
	for i := 0; i < 12; i++ {
		if err := h.Publish(ctx, Message{Channel: "orders.created"}); err != nil {
			t.Fatalf("Publish: %v", err)
		}
	}
	msgs, _ = h.Poll(user1, []string{"orders.created"}, "overflow")
	if len(msgs) > 10 {
		t.Fatalf("poll returned %d messages, want <= 10", len(msgs))
	}
}

func TestMemoryHub_PollTTL(t *testing.T) {
	h := NewMemoryHub(MemoryHubOptions{HistoryTTL: 40 * time.Millisecond})
	defer h.Close()

	ctx := context.Background()
	if err := h.Publish(ctx, Message{Channel: "orders.created"}); err != nil { // 1
		t.Fatalf("Publish: %v", err)
	}
	if err := h.Publish(ctx, Message{Channel: "orders.paid"}); err != nil { // 2
		t.Fatalf("Publish: %v", err)
	}
	time.Sleep(80 * time.Millisecond)
	if err := h.Publish(ctx, Message{Channel: "orders.shipped"}); err != nil { // 3
		t.Fatalf("Publish: %v", err)
	}

	msgs, latest := h.Poll(Actor{ID: 1, Role: "admin"}, nil, "1")
	if latest != "3" {
		t.Fatalf("latest = %q, want 3", latest)
	}
	if want := []string{"3"}; !equalStrings(ids(msgs), want) {
		t.Fatalf("poll ids after TTL = %v, want %v", ids(msgs), want)
	}
}

// 7. DisconnectUser and Close are immediate, idempotent and terminal.
func TestMemoryHub_DisconnectAndClose(t *testing.T) {
	h := NewMemoryHub(MemoryHubOptions{MaxConnsPerUser: 4})
	u1a := mustSubscribe(t, h, Actor{ID: 1, Role: "user"}, "*")
	u1b := mustSubscribe(t, h, Actor{ID: 1, Role: "user"}, "*")
	u2 := mustSubscribe(t, h, Actor{ID: 2, Role: "user"}, "*")

	u1a.Close()
	u1a.Close() // idempotent
	wantClosed(t, u1a)
	if got := h.ActiveCount(1); got != 1 {
		t.Fatalf("ActiveCount(1) after Close = %d, want 1", got)
	}

	h.DisconnectUser(1)
	wantClosed(t, u1b)
	if got := h.ActiveCount(1); got != 0 {
		t.Fatalf("ActiveCount(1) after DisconnectUser = %d, want 0", got)
	}
	wantOpen(t, u2)

	// Closing a subscription twice via DisconnectUser must not panic.
	h.DisconnectUser(1)

	if err := h.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}
	wantClosed(t, u2)
	if err := h.Close(); err != nil {
		t.Fatalf("second Close: %v", err)
	}

	if err := h.Publish(context.Background(), Message{Channel: "orders.created"}); !errors.Is(err, ErrHubClosed) {
		t.Fatalf("Publish after Close err = %v, want ErrHubClosed", err)
	}
	if err := h.PublishToUser(context.Background(), 2, Message{Channel: "orders.created"}); !errors.Is(err, ErrHubClosed) {
		t.Fatalf("PublishToUser after Close err = %v, want ErrHubClosed", err)
	}
	if sub, err := h.Subscribe(Actor{ID: 3, Role: "user"}, nil); !errors.Is(err, ErrHubClosed) || sub != nil {
		t.Fatalf("Subscribe after Close = (%v, %v), want (nil, ErrHubClosed)", sub, err)
	}

	// A cancelled context is reported before the closed-hub check ordering
	// matters for callers: cancelled contexts always surface ctx.Err().
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := h.Publish(ctx, Message{Channel: "x"}); err != nil && !errors.Is(err, ErrHubClosed) && !errors.Is(err, context.Canceled) {
		t.Fatalf("Publish with cancelled ctx err = %v", err)
	}
}

func TestMemoryHub_ContextErrors(t *testing.T) {
	h := NewMemoryHub(MemoryHubOptions{})
	defer h.Close()

	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := h.Publish(ctx, Message{Channel: "orders.created"}); !errors.Is(err, context.Canceled) {
		t.Fatalf("Publish err = %v, want context.Canceled", err)
	}
	if err := h.PublishToUser(ctx, 1, Message{Channel: "orders.created"}); !errors.Is(err, context.Canceled) {
		t.Fatalf("PublishToUser err = %v, want context.Canceled", err)
	}
	// nil context is tolerated.
	if err := h.Publish(nil, Message{Channel: "orders.created"}); err != nil {
		t.Fatalf("Publish(nil ctx): %v", err)
	}
}

// Full queue drops the oldest message instead of blocking the publisher.
func TestMemoryHub_FullQueueDropsOldest(t *testing.T) {
	h := NewMemoryHub(MemoryHubOptions{QueueSize: 1})
	defer h.Close()

	sub := mustSubscribe(t, h, Actor{ID: 1, Role: "user"}, "*")
	ctx := context.Background()
	for i := 0; i < 3; i++ {
		if err := h.Publish(ctx, Message{Channel: "orders.created", Payload: i}); err != nil {
			t.Fatalf("Publish %d: %v", i, err)
		}
	}
	got := wantMessage(t, sub)
	if got.Payload != 2 {
		t.Fatalf("payload = %v, want 2 (newest wins)", got.Payload)
	}
	wantNoMessage(t, sub)
}

// 8. Concurrency stress: publish/subscribe/channel updates/poll/close under -race.
func TestMemoryHub_ConcurrentStress(t *testing.T) {
	h := NewMemoryHub(MemoryHubOptions{
		MaxConnsPerUser: 3,
		QueueSize:       8,
		HistorySize:     16,
		HistoryTTL:      time.Minute,
		CanDeliver:      func(role, _ string) bool { return role == "admin" || role == "user" },
	})

	var wg sync.WaitGroup
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func(n int) {
			defer wg.Done()
			for j := 0; j < 60; j++ {
				ch := fmt.Sprintf("chan.%d", j%4)
				_ = h.Publish(ctx, Message{Channel: ch, Permission: "orders:read"})
				_ = h.PublishToUser(ctx, uint(n%3+1), Message{Channel: ch})
			}
		}(i)
	}

	for i := 0; i < 6; i++ {
		wg.Add(1)
		go func(n int) {
			defer wg.Done()
			actor := Actor{ID: uint(n%3 + 1), Role: []string{"admin", "user", "viewer"}[n%3]}
			for j := 0; j < 40; j++ {
				sub, err := h.Subscribe(actor, []string{"chan.0"})
				if err != nil {
					return
				}
				sub.AddChannels([]string{fmt.Sprintf("chan.%d", j%4)})
				sub.RemoveChannels([]string{"chan.0"})
				sub.SetChannels([]string{"chan.1", "chan.2"})
				go func() {
					select {
					case <-sub.C():
					case <-sub.Done():
					case <-time.After(20 * time.Millisecond):
					}
				}()
				if j%3 == 0 {
					sub.Close()
				}
			}
		}(i)
	}

	for i := 0; i < 4; i++ {
		wg.Add(1)
		go func(n int) {
			defer wg.Done()
			actor := Actor{ID: uint(n + 1), Role: "admin"}
			since := ""
			for j := 0; j < 40; j++ {
				msgs, latest := h.Poll(actor, []string{"chan.1"}, since)
				if latest != "" {
					since = latest
				}
				_ = msgs
			}
		}(i)
	}

	wg.Add(1)
	go func() {
		defer wg.Done()
		time.Sleep(20 * time.Millisecond)
		h.DisconnectUser(2)
	}()

	wg.Wait()

	if err := h.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}
	// Post-close everything stays refused.
	if _, err := h.Subscribe(Actor{ID: 99}, nil); !errors.Is(err, ErrHubClosed) {
		t.Fatalf("Subscribe after Close err = %v", err)
	}
}

func ids(msgs []Message) []string {
	out := make([]string, 0, len(msgs))
	for _, m := range msgs {
		out = append(out, m.ID)
	}
	return out
}

func equalStrings(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}
