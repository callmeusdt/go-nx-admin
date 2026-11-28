package app

import (
	"context"
	"time"

	"go-nx-admin/internal/notify"
)

// NotifyTransport selects which realtime transport(s) the backend exposes.
type NotifyTransport = string

const (
	NotifySSE  NotifyTransport = notify.TransportSSE
	NotifyWS   NotifyTransport = notify.TransportWS
	NotifyBoth NotifyTransport = notify.TransportBoth
)

// NotifyMessage is the decoupled real-time message envelope pushed to online
// admins. Core only interprets routing and permission fields; Payload is open.
type NotifyMessage = notify.Message

// NotifyHub is the producer-side contract for pushing messages to connected
// admins. The default in-memory implementation works for single-instance
// deployments; multi-instance deployments may plug in an external Pub/Sub hub.
type NotifyHub = notify.SubscriberHub

// ErrNotifyHubClosed is returned when publishing to or subscribing on a closed hub.
var ErrNotifyHubClosed = notify.ErrHubClosed

// MemoryNotifyHubOptions configures NewMemoryNotifyHub.
type MemoryNotifyHubOptions = notify.MemoryHubOptions

// NewMemoryNotifyHub returns the default in-process notification hub.
func NewMemoryNotifyHub(opts ...MemoryNotifyHubOptions) *notify.MemoryHub {
	var cfg MemoryNotifyHubOptions
	if len(opts) > 0 {
		cfg = opts[0]
	}
	return notify.NewMemoryHub(cfg)
}

// NotifyOptions configures the opt-in real-time notification channel on
// app.Options. Disabled by default: when nil or Enabled is false, no routes or
// background goroutines are registered.
type NotifyOptions struct {
	Enabled bool
	// Transport selects "sse" (default), "ws", or "both".
	Transport NotifyTransport
	// Hub is optional. When nil, the runtime creates an in-memory hub and closes
	// it during Runtime.Close. A supplied hub is also closed on Runtime.Close so
	// active long-lived streams drain without stalling shutdown.
	Hub NotifyHub
	// MaxConnsPerUser caps concurrent connections per admin when the runtime
	// creates the default in-memory hub (defaults to 5).
	MaxConnsPerUser int
	// HeartbeatInterval controls keepalive cadence and periodic session checks
	// (defaults to 25s).
	HeartbeatInterval time.Duration
	// AllowPollFallback enables GET /api/v1/notifications/poll as an emergency
	// fallback for restrictive proxies. Disabled by default and discouraged for
	// regular deployments.
	AllowPollFallback bool
	// OnConnect is an optional hook invoked on initial connect/reconnect to send
	// permitted snapshot messages (for example current pending counts).
	OnConnect func(ctx context.Context, actor Actor, lastEventID string) ([]NotifyMessage, error)
}
