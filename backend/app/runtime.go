package app

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"

	"github.com/casbin/casbin/v2"
	gormadapter "github.com/casbin/gorm-adapter/v3"
	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/adaptor"
	fiberLog "github.com/gofiber/fiber/v2/middleware/logger"
	fiberRecover "github.com/gofiber/fiber/v2/middleware/recover"
	"gorm.io/gorm"

	"go-nx-admin/internal/cache"
	"go-nx-admin/internal/config"
	"go-nx-admin/internal/handlers"
	"go-nx-admin/internal/middleware"
	"go-nx-admin/internal/models"
	"go-nx-admin/internal/notify"
	"go-nx-admin/internal/routes"
	"go-nx-admin/internal/storage"
)

// Config is the public configuration surface for explicit runtime construction.
type Config = config.Config

// RuntimeOptions never reads environment/config files, opens a database, migrates,
// seeds users, or discovers APIs. The caller owns the supplied database pool.
type RuntimeOptions struct {
	Config        Config
	DB            *gorm.DB
	Extensions    Options
	LogOutput     io.Writer
	DisableMedia  bool
	PublicUploads bool
	// Cache is optional. When nil the runtime creates an in-memory cache and
	// closes it with the runtime; a supplied cache is owned by the caller.
	Cache Cache
	// Storage is optional and only used when media is enabled. When nil, the
	// driver named by Config.Upload is built; local files are served only if
	// PublicUploads is set. A supplied storage is owned by the caller.
	Storage Storage
}

// Storage is the file backend contract (local disk, S3-compatible, or custom).
type Storage = storage.Storage

// ErrStorageNotFound is the error a custom Storage returns for absent objects.
var ErrStorageNotFound = storage.ErrNotFound

// Cache is the key/value contract used for rate limits, captchas and sessions.
type Cache = cache.Cache

// ErrCacheMiss is the error a custom Cache must return for absent keys.
var ErrCacheMiss = cache.ErrMiss

// Runtime owns the HTTP listener, not the caller's database or signal handling.
// The legacy handlers retain process-wide settings: only one explicit runtime
// may exist per process, and it must not be combined with Run.
type Runtime struct {
	App                 *fiber.App
	address             string
	previousConfig      *config.Config
	previousPermissions []PermissionDef
	previousDashboard   handlers.DashboardStatsProvider
	previousExpand      func(string) [][]string
	previousCache       cache.Cache
	previousStorage     *storage.Registry
	storageInstalled    bool
	ownedCache          cache.Cache
	cacheInstalled      bool
	notifyHub           notify.SubscriberHub
	ownedNotifyHub      bool
	closeMu             sync.Mutex
	closeErr            error
	once                sync.Once
}

var runtimeGuard struct {
	sync.Mutex
	active bool
}

func NewRuntime(opts RuntimeOptions) (result *Runtime, resultErr error) {
	if opts.DB == nil {
		return nil, errors.New("app: database is required")
	}
	if err := opts.Config.Validate(); err != nil {
		return nil, fmt.Errorf("app: %w", err)
	}
	if opts.PublicUploads && (opts.DisableMedia || opts.Config.Upload.Dir == "") {
		return nil, errors.New("app: public uploads require media and an explicit directory")
	}
	if opts.Config.Session.Cookie {
		u, err := url.Parse(opts.Config.Session.Origin)
		if err != nil || u.Scheme != "https" || u.Host == "" || u.User != nil || u.Path != "" || u.RawQuery != "" || u.Fragment != "" {
			return nil, errors.New("app: cookie sessions require one exact HTTPS origin")
		}
	}
	if opts.Extensions.Notifications != nil && opts.Extensions.Notifications.Enabled {
		if err := notify.ValidateTransport(opts.Extensions.Notifications.Transport); err != nil {
			return nil, fmt.Errorf("app: %w", err)
		}
	}
	runtimeGuard.Lock()
	defer runtimeGuard.Unlock()
	if runtimeGuard.active {
		return nil, errors.New("app: only one runtime per process is supported")
	}
	enforcer, err := middleware.LoadCasbin(opts.DB)
	if err != nil {
		return nil, fmt.Errorf("app: load existing policy: %w", err)
	}
	output := opts.LogOutput
	if output == nil {
		output = os.Stdout
	}
	r := &Runtime{previousConfig: config.AppConfig,
		previousPermissions: models.ExtraPermissionDefs, previousExpand: models.ExtraPermissionExpand, previousDashboard: handlers.ExtraDashboardStats,
		address: net.JoinHostPort(opts.Config.Server.Host, strconv.Itoa(opts.Config.Server.Port))}
	defer func() {
		if recover() != nil {
			r.rollbackGlobals()
			result, resultErr = nil, errors.New("app: runtime construction failed")
		}
	}()
	r.App = fiber.New(fiber.Config{DisableStartupMessage: true, CaseSensitive: true, StrictRouting: true,
		BodyLimit: bodyLimit(opts), ErrorHandler: errorHandler})
	config.AppConfig = &opts.Config
	if opts.Cache != nil {
		r.previousCache = cache.Set(opts.Cache)
	} else {
		r.ownedCache = cache.NewMemory()
		r.previousCache = cache.Set(r.ownedCache)
	}
	r.cacheInstalled = true
	if !opts.DisableMedia {
		var reg *storage.Registry
		if opts.Storage != nil {
			// Keep local reachable so files uploaded before the switch still resolve.
			local, lerr := storage.NewLocal(opts.Config.Upload.Dir, "")
			if lerr != nil {
				err = lerr
			} else {
				reg = storage.NewRegistry(opts.Storage, local)
			}
		} else {
			reg, err = storage.NewFromConfig(opts.Config.Upload, opts.PublicUploads)
		}
		if err != nil {
			r.rollbackGlobals()
			return nil, fmt.Errorf("app: storage: %w", err)
		}
		r.previousStorage = storage.Set(reg)
		r.storageInstalled = true
	}
	models.ExtraPermissionDefs = opts.Extensions.ExtraPermissions
	models.ExtraPermissionExpand = opts.Extensions.ExtraPermissionExpand
	handlers.ExtraDashboardStats = opts.Extensions.DashboardStats
	r.App.Use(fiberRecover.New())
	r.App.Use(fiberLog.New(fiberLog.Config{Output: output, Format: "[${time}] ${status} - ${latency} ${method} ${path}\n"}))
	r.App.Get("/health", func(c *fiber.Ctx) error {
		db, err := opts.DB.DB()
		if err != nil || db.PingContext(c.UserContext()) != nil {
			return c.Status(503).JSON(fiber.Map{"status": "unavailable", "db": "disconnected"})
		}
		return c.JSON(fiber.Map{"status": "ok", "db": "connected"})
	})
	var (
		notifyCfg   notify.HTTPConfig
		notifyReady bool
	)
	if nOpts := opts.Extensions.Notifications; nOpts != nil && nOpts.Enabled {
		hub := nOpts.Hub
		if hub == nil {
			hub = notify.NewMemoryHub(notify.MemoryHubOptions{MaxConnsPerUser: nOpts.MaxConnsPerUser})
			r.ownedNotifyHub = true
		}
		hub.SetPermissionChecker(func(role, permission string) bool {
			return notify.CanRoleReceive(enforcer, role, permission)
		})
		r.notifyHub = hub
		var onConnect func(ctx context.Context, actor notify.Actor, lastEventID string) ([]notify.Message, error)
		if nOpts.OnConnect != nil {
			hook := nOpts.OnConnect
			onConnect = func(ctx context.Context, actor notify.Actor, lastEventID string) ([]notify.Message, error) {
				return hook(ctx, Actor{ID: actor.ID, Username: actor.Username, Role: actor.Role, RoleID: actor.RoleID}, lastEventID)
			}
		}
		notifyCfg = notify.HTTPConfig{
			Hub:               hub,
			DB:                opts.DB,
			Enforcer:          enforcer,
			Transport:         nOpts.Transport,
			AllowPollFallback: nOpts.AllowPollFallback,
			HeartbeatInterval: nOpts.HeartbeatInterval,
			OnConnect:         onConnect,
		}
		notifyReady = true
	}
	if notifyReady {
		// RegisterWS mounts before /api/v1 group fallback so WebSocket upgrades can
		// authenticate via Cookie+Origin or Bearer one-shot ticket.
		notify.RegisterWS(r.App, notifyCfg)
	}
	extraRoutes := opts.Extensions.ExtraRoutes
	if notifyReady {
		downstream := extraRoutes
		extraRoutes = func(api fiber.Router, db *gorm.DB, e *casbin.Enforcer) {
			notify.RegisterProtected(api, notifyCfg)
			if downstream != nil {
				downstream(api, db, e)
			}
		}
	}
	routes.RegisterWithOptions(r.App, opts.DB, enforcer, extraRoutes, opts.DisableMedia)
	if opts.Extensions.ExtraPublicRoutes != nil {
		opts.Extensions.ExtraPublicRoutes(r.App, opts.DB, enforcer)
	}
	if opts.PublicUploads {
		serveUploads(r.App, opts.Config.Upload.Dir)
	}
	r.App.Use(func(c *fiber.Ctx) error {
		p := c.Path()
		if p == "/api" || strings.HasPrefix(p, "/api/") || p == "/uploads" || strings.HasPrefix(p, "/uploads/") {
			return c.Status(404).JSON(fiber.Map{"message": "Not Found"})
		}
		return c.Next()
	})
	if opts.Extensions.EmbedFS != nil {
		r.App.Use(adaptor.HTTPHandler(StaticHandler(opts.Extensions.EmbedFS)))
	}
	runtimeGuard.active = true
	return r, nil
}

// rollbackGlobals puts back every process-wide setting the runtime replaced.
func (r *Runtime) rollbackGlobals() {
	if r.ownedNotifyHub && r.notifyHub != nil {
		_ = r.notifyHub.Close()
		r.notifyHub = nil
		r.ownedNotifyHub = false
	}
	r.restoreStorage()
	r.restoreCache()
	config.AppConfig = r.previousConfig
	models.ExtraPermissionDefs = r.previousPermissions
	models.ExtraPermissionExpand = r.previousExpand
	handlers.ExtraDashboardStats = r.previousDashboard
}

// NotifyHub returns the active notification hub, or nil when notifications are disabled.
func (r *Runtime) NotifyHub() NotifyHub { return r.notifyHub }

func (r *Runtime) restoreStorage() {
	if !r.storageInstalled {
		return
	}
	r.storageInstalled = false
	storage.Set(r.previousStorage)
}

func (r *Runtime) restoreCache() {
	if !r.cacheInstalled {
		return
	}
	r.cacheInstalled = false
	cache.Set(r.previousCache)
	if r.ownedCache != nil {
		r.ownedCache.Close()
		r.ownedCache = nil
	}
}

func (r *Runtime) Listen() error { return r.App.Listen(r.address) }

func (r *Runtime) Close(ctx context.Context) error {
	r.closeMu.Lock()
	defer r.closeMu.Unlock()
	// fasthttp forgets listeners after a timed-out shutdown, so a subsequent
	// nil result cannot prove old handlers drained. Keep globals reserved until
	// process exit in this exceptional case rather than permit unsafe reuse.
	if r.closeErr != nil {
		return r.closeErr
	}
	// Close active notification streams before draining HTTP so long-lived SSE
	// and WebSocket connections exit immediately instead of stalling shutdown.
	if r.notifyHub != nil {
		_ = r.notifyHub.Close()
	}
	err := r.App.ShutdownWithContext(ctx)
	if err != nil {
		r.closeErr = err
		return err
	}
	r.once.Do(func() {
		runtimeGuard.Lock()
		defer runtimeGuard.Unlock()
		r.rollbackGlobals()
		runtimeGuard.active = false
	})
	return nil
}

// MigrateSchema is an explicit maintenance operation. It creates no default users.
func MigrateSchema(db *gorm.DB, extraModels ...interface{}) error {
	if db == nil {
		return errors.New("app: database is required")
	}
	if err := models.AutoMigrate(db, extraModels...); err != nil {
		return err
	}
	if err := db.AutoMigrate(&models.BrowserSession{}); err != nil {
		return err
	}
	// The policy table belongs to the schema, but policy seeds remain explicit.
	if err := db.Table("admin_casbin_rule").AutoMigrate(&gormadapter.CasbinRule{}); err != nil {
		return err
	}
	if err := middleware.NormalizeLegacyPolicies(db); err != nil {
		return err
	}
	return middleware.UpgradeWildcardPolicies(db)
}

// errorHandler answers every failure with a generic status message. The cause
// of a 5xx may contain SQL, file paths or driver text, so it is logged and
// never returned.
func errorHandler(c *fiber.Ctx, err error) error {
	status := fiber.StatusInternalServerError
	var fe *fiber.Error
	if errors.As(err, &fe) {
		status = fe.Code
	}
	if status >= 500 {
		log.Printf("%s %s: %v", c.Method(), c.Path(), err)
	}
	return c.Status(status).JSON(fiber.Map{"message": http.StatusText(status)})
}

// bodyLimit lets a request carry a full upload plus multipart framing. Fiber's
// 4 MiB default would reject any upload the configuration allows beyond that
// before the handler could apply its own, clearer limit.
func bodyLimit(opts RuntimeOptions) int {
	const floor, framing = 4 << 20, 1 << 20
	if opts.DisableMedia || opts.Config.Upload.MaxSize <= 0 {
		return floor
	}
	limit := opts.Config.Upload.MaxSize + framing
	if limit < floor || limit > int64(^uint(0)>>1) {
		return floor
	}
	return int(limit)
}
