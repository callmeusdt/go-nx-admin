package notify

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/casbin/casbin/v2"
	"github.com/gofiber/contrib/websocket"
	"github.com/gofiber/fiber/v2"
	"github.com/valyala/fasthttp"
	"gorm.io/gorm"

	"go-nx-admin/internal/cache"
	"go-nx-admin/internal/config"
	"go-nx-admin/internal/middleware"
	"go-nx-admin/internal/models"
)

const (
	TransportSSE  = "sse"
	TransportWS   = "ws"
	TransportBoth = "both"

	defaultHeartbeat = 25 * time.Second
	ticketTTL        = 30 * time.Second
	ticketKeyPrefix  = "notify:ticket:"
)

// SubscriberHub extends Hub with stream subscription and permission-checker
// wiring required by the built-in SSE and WebSocket endpoints.
type SubscriberHub interface {
	Hub
	Subscribe(actor Actor, channels []string) (*Subscription, error)
	SetPermissionChecker(fn PermissionChecker)
}

// PollableHub is an optional capability for hubs that retain a bounded recent
// buffer to back the opt-in fallback polling endpoint.
type PollableHub interface {
	Poll(actor Actor, channels []string, sinceID string) ([]Message, string)
}

// HTTPConfig controls how the built-in notification transport endpoints behave.
type HTTPConfig struct {
	Hub               SubscriberHub
	DB                *gorm.DB
	Enforcer          *casbin.Enforcer
	Transport         string
	AllowPollFallback bool
	HeartbeatInterval time.Duration
	OnConnect         func(ctx context.Context, actor Actor, lastEventID string) ([]Message, error)
}

// CanRoleReceive reports whether role satisfies permKey under the active Casbin
// policy. Empty permKey is allowed for any authenticated actor; unknown keys
// fail closed.
func CanRoleReceive(e *casbin.Enforcer, role, permKey string) bool {
	if permKey == "" {
		return true
	}
	if role == "" || e == nil {
		return false
	}
	raw := e.GetFilteredPolicy(0, role)
	for _, p := range raw {
		if len(p) >= 3 && p[1] == ".*" && p[2] == ".*" {
			return true
		}
	}
	expected := models.ExpandPermission(permKey)
	if len(expected) == 0 {
		return false
	}
	for _, ep := range expected {
		found := false
		for _, rp := range raw {
			if len(rp) >= 3 && (rp[1] == ep[1] || rp[1] == ".*") && (rp[2] == ep[0] || rp[2] == ".*") {
				found = true
				break
			}
		}
		if !found {
			return false
		}
	}
	return true
}

func (c HTTPConfig) transportMode() string {
	switch strings.ToLower(strings.TrimSpace(c.Transport)) {
	case "", TransportSSE:
		return TransportSSE
	case TransportWS:
		return TransportWS
	case TransportBoth:
		return TransportBoth
	default:
		return ""
	}
}

func (c HTTPConfig) heartbeat() time.Duration {
	if c.HeartbeatInterval > 0 {
		return c.HeartbeatInterval
	}
	return defaultHeartbeat
}

// ValidateTransport reports whether the transport option is empty, sse, ws or both.
func ValidateTransport(t string) error {
	switch strings.ToLower(strings.TrimSpace(t)) {
	case "", TransportSSE, TransportWS, TransportBoth:
		return nil
	default:
		return fmt.Errorf("notify: unsupported transport %q (expected sse, ws, or both)", t)
	}
}

// RegisterProtected mounts the authenticated HTTP endpoints (SSE stream, WS
// bearer ticket issuer, and opt-in poll fallback) onto the protected /api/v1 group.
func RegisterProtected(api fiber.Router, cfg HTTPConfig) {
	if cfg.Hub == nil {
		return
	}
	mode := cfg.transportMode()
	if mode == TransportSSE || mode == TransportBoth {
		api.Get("/notifications/stream", sseHandler(cfg))
	}
	if mode == TransportWS || mode == TransportBoth {
		api.Post("/notifications/ticket", wsTicketHandler())
	}
	if cfg.AllowPollFallback {
		api.Get("/notifications/poll", pollHandler(cfg))
	}
}

// RegisterWS mounts the WebSocket upgrade endpoint directly on the Fiber app so
// browsers in Bearer mode can authenticate with a one-shot ticket (browsers
// cannot set custom Authorization headers on WebSocket handshakes). Cookie mode
// enforces strict Origin checking to prevent cross-site WebSocket hijacking.
func RegisterWS(app *fiber.App, cfg HTTPConfig) {
	if cfg.Hub == nil {
		return
	}
	mode := cfg.transportMode()
	if mode != TransportWS && mode != TransportBoth {
		return
	}
	app.Use("/api/v1/notifications/ws", wsAuthMiddleware(cfg))
	app.Get("/api/v1/notifications/ws", websocket.New(wsStreamHandler(cfg)))
}

func parseChannels(raw string) []string {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if trimmed := strings.TrimSpace(p); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}

func actorFromCtx(c *fiber.Ctx) (Actor, string, bool) {
	id, ok1 := c.Locals("user_id").(uint)
	username, ok2 := c.Locals("username").(string)
	role, ok3 := c.Locals("role").(string)
	roleID, ok4 := c.Locals("role_id").(uint)
	token, _ := c.Locals("token").(string)
	if !ok1 || id == 0 || !ok2 || username == "" || !ok3 || role == "" || !ok4 || roleID == 0 {
		return Actor{}, "", false
	}
	return Actor{ID: id, Username: username, Role: role, RoleID: roleID}, strings.Clone(token), true
}

func sessionAlive(db *gorm.DB, cookieMode bool, userID uint, token string) bool {
	if db == nil || userID == 0 || token == "" {
		return false
	}
	var user models.User
	if err := db.Select("id", "status", "must_change_password").First(&user, userID).Error; err != nil {
		return false
	}
	if user.Status != 1 || user.MustChangePassword {
		return false
	}
	var count int64
	if cookieMode {
		err := db.Model(&models.BrowserSession{}).
			Where("token_hash = ? AND user_id = ? AND purpose = ? AND expires_at > ?", token, userID, "full", time.Now().UTC()).
			Count(&count).Error
		return err == nil && count > 0
	}
	err := db.Model(&models.OnlineUser{}).
		Where("token = ? AND user_id = ?", token, userID).
		Count(&count).Error
	return err == nil && count > 0
}

func initialEvents(cfg HTTPConfig, actor Actor, lastEventID string) []Message {
	if cfg.OnConnect == nil {
		return nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	events, err := cfg.OnConnect(ctx, actor, lastEventID)
	if err != nil || len(events) == 0 {
		return nil
	}
	filtered := make([]Message, 0, len(events))
	for _, ev := range events {
		if !CanRoleReceive(cfg.Enforcer, actor.Role, ev.Permission) {
			continue
		}
		if ev.CreatedAt.IsZero() {
			ev.CreatedAt = time.Now().UTC()
		}
		filtered = append(filtered, ev)
	}
	return filtered
}

func writeSSEMessage(w *bufio.Writer, msg Message) error {
	payload, err := json.Marshal(msg)
	if err != nil {
		return nil
	}
	if msg.ID != "" {
		id := strings.NewReplacer("\r", "", "\n", "").Replace(msg.ID)
		if _, err := fmt.Fprintf(w, "id: %s\n", id); err != nil {
			return err
		}
	}
	if msg.Event != "" {
		ev := strings.NewReplacer("\r", "", "\n", "").Replace(msg.Event)
		if _, err := fmt.Fprintf(w, "event: %s\n", ev); err != nil {
			return err
		}
	}
	if _, err := fmt.Fprintf(w, "data: %s\n\n", payload); err != nil {
		return err
	}
	return w.Flush()
}

func sseHandler(cfg HTTPConfig) fiber.Handler {
	hbInterval := cfg.heartbeat()
	return func(c *fiber.Ctx) error {
		actor, token, ok := actorFromCtx(c)
		if !ok {
			return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "unauthorized"})
		}
		cookieMode := middleware.CookieMode()
		// Double-check account status (JWTAuth checks OnlineUser & must_change_password,
		// but a disabled account with a still-present token must not establish a stream).
		if !sessionAlive(cfg.DB, cookieMode, actor.ID, token) {
			return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "session expired"})
		}
		channels := parseChannels(c.Query("channels"))
		lastEventID := strings.Clone(strings.TrimSpace(c.Get("Last-Event-ID")))

		sub, err := cfg.Hub.Subscribe(actor, channels)
		if err != nil {
			if errors.Is(err, ErrHubClosed) {
				return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"message": "notifications unavailable"})
			}
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "internal error"})
		}
		snapshot := initialEvents(cfg, actor, lastEventID)

		c.Set("Content-Type", "text/event-stream; charset=utf-8")
		c.Set("Cache-Control", "no-cache, no-store, no-transform")
		c.Set("Connection", "keep-alive")
		c.Set("X-Accel-Buffering", "no")

		// Never capture or touch *fiber.Ctx inside the StreamWriter goroutine:
		// Fiber recycles the context as soon as this handler returns.
		db := cfg.DB
		c.Context().SetBodyStreamWriter(fasthttp.StreamWriter(func(w *bufio.Writer) {
			defer sub.Close()
			if _, err := w.WriteString(": connected\n\n"); err != nil {
				return
			}
			if err := w.Flush(); err != nil {
				return
			}
			for _, msg := range snapshot {
				if err := writeSSEMessage(w, msg); err != nil {
					return
				}
			}
			ticker := time.NewTicker(hbInterval)
			defer ticker.Stop()
			for {
				select {
				case <-sub.Done():
					return
				case msg := <-sub.C():
					if err := writeSSEMessage(w, msg); err != nil {
						return
					}
				case <-ticker.C:
					if !sessionAlive(db, cookieMode, actor.ID, token) {
						return
					}
					if _, err := w.WriteString(": keepalive\n\n"); err != nil {
						return
					}
					if err := w.Flush(); err != nil {
						return
					}
				}
			}
		}))
		return nil
	}
}

type wsTicketPayload struct {
	Actor Actor  `json:"actor"`
	Token string `json:"token"`
}

func wsTicketHandler() fiber.Handler {
	return func(c *fiber.Ctx) error {
		if middleware.CookieMode() {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "cookie sessions connect directly to websocket"})
		}
		actor, token, ok := actorFromCtx(c)
		if !ok || token == "" {
			return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "unauthorized"})
		}
		ticket, err := middleware.RandomSecret()
		if err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "internal error"})
		}
		raw, err := json.Marshal(wsTicketPayload{Actor: actor, Token: token})
		if err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "internal error"})
		}
		if err := cache.Default().Set(c.UserContext(), ticketKeyPrefix+ticket, raw, ticketTTL); err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "internal error"})
		}
		return c.JSON(fiber.Map{
			"ticket":     ticket,
			"expires_in": int(ticketTTL.Seconds()),
		})
	}
}

type wsAuthInfo struct {
	actor       Actor
	token       string
	cookieMode  bool
	channels    []string
	lastEventID string
}

const wsAuthLocalKey = "notify_ws_auth"

func wsAuthMiddleware(cfg HTTPConfig) fiber.Handler {
	return func(c *fiber.Ctx) error {
		if !websocket.IsWebSocketUpgrade(c) {
			return fiber.ErrUpgradeRequired
		}
		cookieMode := middleware.CookieMode()
		var (
			actor Actor
			token string
		)
		if cookieMode {
			if c.Get("Origin") != config.AppConfig.Session.Origin {
				return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"code": "ORIGIN_REJECTED", "message": "ORIGIN_REJECTED"})
			}
			credential := c.Cookies(middleware.SessionCookie)
			if len(credential) != 64 {
				return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"code": "UNAUTHENTICATED", "message": "UNAUTHENTICATED"})
			}
			tokenHash := middleware.Digest(credential)
			var session models.BrowserSession
			if err := cfg.DB.Where("token_hash = ? AND expires_at > ?", tokenHash, time.Now().UTC()).First(&session).Error; err != nil {
				return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"code": "UNAUTHENTICATED", "message": "UNAUTHENTICATED"})
			}
			if session.Purpose == "mfa" {
				return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"code": "MFA_REQUIRED", "message": "MFA_REQUIRED"})
			}
			if session.Purpose != "full" {
				return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"code": "UNAUTHENTICATED", "message": "UNAUTHENTICATED"})
			}
			var user models.User
			if err := cfg.DB.Preload("Role").First(&user, session.UserID).Error; err != nil || user.Status != 1 {
				return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"code": "UNAUTHENTICATED", "message": "UNAUTHENTICATED"})
			}
			if user.MustChangePassword {
				return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"code": "PASSWORD_CHANGE_REQUIRED", "message": "PASSWORD_CHANGE_REQUIRED"})
			}
			actor = Actor{ID: user.ID, Username: user.Username, Role: user.Role.Slug, RoleID: user.RoleID}
			token = tokenHash
		} else {
			if ticket := strings.TrimSpace(c.Query("ticket")); ticket != "" {
				raw, err := cache.Default().GetDel(c.UserContext(), ticketKeyPrefix+ticket)
				if err != nil {
					return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "invalid or expired ticket"})
				}
				var payload wsTicketPayload
				if err := json.Unmarshal(raw, &payload); err != nil {
					return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "invalid or expired ticket"})
				}
				actor = payload.Actor
				token = payload.Token
			} else if hdr := c.Get("Authorization"); strings.HasPrefix(hdr, "Bearer ") {
				rawTok := strings.TrimPrefix(hdr, "Bearer ")
				claims, err := middleware.ParseToken(rawTok)
				if err != nil || claims.Purpose == middleware.PurposeMFA {
					return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "invalid or expired token"})
				}
				actor = Actor{ID: claims.UserID, Username: claims.Username, Role: claims.Role, RoleID: claims.RoleID}
				token = rawTok
			} else {
				return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "missing or invalid ticket"})
			}
			if !sessionAlive(cfg.DB, false, actor.ID, token) {
				return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "session expired"})
			}
		}

		c.Locals(wsAuthLocalKey, wsAuthInfo{
			actor:       actor,
			token:       strings.Clone(token),
			cookieMode:  cookieMode,
			channels:    parseChannels(c.Query("channels")),
			lastEventID: strings.Clone(strings.TrimSpace(c.Query("last_event_id"))),
		})
		return c.Next()
	}
}

type wsClientCommand struct {
	Op       string   `json:"op"`
	Channels []string `json:"channels"`
}

func wsStreamHandler(cfg HTTPConfig) func(*websocket.Conn) {
	hbInterval := cfg.heartbeat()
	return func(conn *websocket.Conn) {
		defer conn.Close()
		auth, ok := conn.Locals(wsAuthLocalKey).(wsAuthInfo)
		if !ok {
			_ = conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(4401, "unauthorized"), time.Now().Add(time.Second))
			return
		}
		sub, err := cfg.Hub.Subscribe(auth.actor, auth.channels)
		if err != nil {
			_ = conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(websocket.CloseGoingAway, "unavailable"), time.Now().Add(time.Second))
			return
		}
		defer sub.Close()

		for _, msg := range initialEvents(cfg, auth.actor, auth.lastEventID) {
			_ = conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
			if err := conn.WriteJSON(msg); err != nil {
				return
			}
		}

		// Dedicated reader handles dynamic subscribe/unsubscribe frames and client disconnects.
		readDone := make(chan struct{})
		go func() {
			defer close(readDone)
			conn.SetReadLimit(4096)
			for {
				_, data, err := conn.ReadMessage()
				if err != nil {
					return
				}
				var cmd wsClientCommand
				if err := json.Unmarshal(data, &cmd); err != nil {
					continue
				}
				switch strings.ToLower(strings.TrimSpace(cmd.Op)) {
				case "subscribe":
					sub.AddChannels(cmd.Channels)
				case "unsubscribe":
					sub.RemoveChannels(cmd.Channels)
				case "set":
					sub.SetChannels(cmd.Channels)
				}
			}
		}()

		ticker := time.NewTicker(hbInterval)
		defer ticker.Stop()

		for {
			select {
			case <-sub.Done():
				_ = conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(websocket.CloseGoingAway, "shutdown"), time.Now().Add(500*time.Millisecond))
				return
			case <-readDone:
				return
			case msg := <-sub.C():
				_ = conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
				if err := conn.WriteJSON(msg); err != nil {
					return
				}
			case <-ticker.C:
				if !sessionAlive(cfg.DB, auth.cookieMode, auth.actor.ID, auth.token) {
					_ = conn.SetWriteDeadline(time.Now().Add(time.Second))
					_ = conn.WriteJSON(map[string]any{"type": "auth_error", "status": 401})
					_ = conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(4401, "session expired"), time.Now().Add(500*time.Millisecond))
					return
				}
				if err := conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(5*time.Second)); err != nil {
					return
				}
			}
		}
	}
}

func pollHandler(cfg HTTPConfig) fiber.Handler {
	return func(c *fiber.Ctx) error {
		actor, token, ok := actorFromCtx(c)
		if !ok {
			return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "unauthorized"})
		}
		if !sessionAlive(cfg.DB, middleware.CookieMode(), actor.ID, token) {
			return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "session expired"})
		}
		pollable, ok := cfg.Hub.(PollableHub)
		if !ok {
			return c.Status(fiber.StatusNotImplemented).JSON(fiber.Map{"message": "poll fallback not supported by hub"})
		}
		since := strings.TrimSpace(c.Query("since"))
		channels := parseChannels(c.Query("channels"))
		msgs, latestID := pollable.Poll(actor, channels, since)
		if msgs == nil {
			msgs = []Message{}
		}
		return c.JSON(fiber.Map{
			"data":    msgs,
			"last_id": latestID,
		})
	}
}
