package app

import (
	"bufio"
	"context"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/fasthttp/websocket"
	"github.com/pquerna/otp/totp"
	"golang.org/x/crypto/bcrypt"

	"go-nx-admin/internal/models"
)

func setupNotifyRuntime(t *testing.T, nOpts *NotifyOptions, cookieMode bool) (*Runtime, string, *models.User, *models.User) {
	t.Helper()
	opts := runtimeOptions(t)
	if cookieMode {
		opts.Config.Session.Cookie = true
		opts.Config.Session.Origin = "https://admin.example.test"
	}
	if err := MigrateSchema(opts.DB); err != nil {
		t.Fatal(err)
	}
	adminRole := models.Role{Name: "Admin", Slug: "admin"}
	viewerRole := models.Role{Name: "Viewer", Slug: "viewer"}
	if err := opts.DB.Create(&adminRole).Error; err != nil {
		t.Fatal(err)
	}
	if err := opts.DB.Create(&viewerRole).Error; err != nil {
		t.Fatal(err)
	}
	hash, err := bcrypt.GenerateFromPassword([]byte("notify-test-pass"), bcrypt.MinCost)
	if err != nil {
		t.Fatal(err)
	}
	admin := models.User{Username: "notifyadmin", Password: string(hash), RoleID: adminRole.ID, Status: 1}
	viewer := models.User{Username: "notifyviewer", Password: string(hash), RoleID: viewerRole.ID, Status: 1}
	if err := opts.DB.Create(&admin).Error; err != nil {
		t.Fatal(err)
	}
	if err := opts.DB.Create(&viewer).Error; err != nil {
		t.Fatal(err)
	}
	if err := opts.DB.Exec(`INSERT INTO admin_casbin_rule(ptype,v0,v1,v2) VALUES('p','admin','.*','.*')`).Error; err != nil {
		t.Fatal(err)
	}
	if err := opts.DB.Exec(`INSERT INTO admin_casbin_rule(ptype,v0,v1,v2) VALUES('p','viewer','/api/v1/dashboard/stats','GET')`).Error; err != nil {
		t.Fatal(err)
	}
	opts.Extensions.Notifications = nOpts
	r, err := NewRuntime(opts)
	if err != nil {
		t.Fatal(err)
	}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		_ = r.Close(context.Background())
		t.Fatal(err)
	}
	go func() { _ = r.App.Listener(ln) }()
	t.Cleanup(func() {
		http.DefaultClient.CloseIdleConnections()
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		if err := r.Close(ctx); err != nil {
			t.Errorf("runtime close failed: %v", err)
		}
	})
	return r, "http://" + ln.Addr().String(), &admin, &viewer
}

func bearerLoginToken(t *testing.T, baseURL, username, password string) string {
	t.Helper()
	res, err := http.Post(baseURL+"/api/v1/auth/login", "application/json",
		strings.NewReader(`{"username":"`+username+`","password":"`+password+`"}`))
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		t.Fatalf("login %s status=%d", username, res.StatusCode)
	}
	var out map[string]any
	if err := json.NewDecoder(res.Body).Decode(&out); err != nil {
		t.Fatal(err)
	}
	tok, _ := out["token"].(string)
	if tok == "" {
		t.Fatalf("missing bearer token for %s", username)
	}
	return tok
}

func TestNotifyDisabledRegistersNoRoutes(t *testing.T) {
	r, baseURL, _, _ := setupNotifyRuntime(t, nil, false)
	tok := bearerLoginToken(t, baseURL, "notifyadmin", "notify-test-pass")
	if r.NotifyHub() != nil {
		t.Fatal("disabled notifications created a hub")
	}
	for _, tc := range []struct{ method, path string }{
		{"GET", "/api/v1/notifications/stream"},
		{"GET", "/api/v1/notifications/ws"},
		{"POST", "/api/v1/notifications/ticket"},
		{"GET", "/api/v1/notifications/poll"},
	} {
		req := httptest.NewRequest(tc.method, tc.path, nil)
		req.Header.Set("Authorization", "Bearer "+tok)
		res, err := r.App.Test(req, 3000)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != 404 {
			t.Fatalf("%s %s = %d, want 404 when disabled", tc.method, tc.path, res.StatusCode)
		}
	}
}

func TestNotifyAuthAndPendingMFARejected(t *testing.T) {
	r, baseURL, admin, _ := setupNotifyRuntime(t, &NotifyOptions{
		Enabled:           true,
		Transport:         NotifyBoth,
		AllowPollFallback: true,
	}, false)

	// 1. Unauthenticated requests must return 401.
	for _, path := range []string{"/api/v1/notifications/stream", "/api/v1/notifications/poll"} {
		req := httptest.NewRequest("GET", path, nil)
		res, err := r.App.Test(req, 3000)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != 401 {
			t.Fatalf("unauthenticated %s = %d, want 401", path, res.StatusCode)
		}
	}

	// 2. Pending MFA interim token must be rejected.
	tok := bearerLoginToken(t, baseURL, admin.Username, "notify-test-pass")
	setupReq, _ := http.NewRequest("POST", baseURL+"/api/v1/auth/mfa/setup", strings.NewReader(`{}`))
	setupReq.Header.Set("Authorization", "Bearer "+tok)
	setupReq.Header.Set("Content-Type", "application/json")
	setupRes, err := http.DefaultClient.Do(setupReq)
	if err != nil {
		t.Fatal(err)
	}
	var setupData map[string]any
	_ = json.NewDecoder(setupRes.Body).Decode(&setupData)
	setupRes.Body.Close()
	code, err := totp.GenerateCode(setupData["secret"].(string), time.Now())
	if err != nil {
		t.Fatal(err)
	}
	enReq, _ := http.NewRequest("POST", baseURL+"/api/v1/auth/mfa/enable", strings.NewReader(`{"code":"`+code+`"}`))
	enReq.Header.Set("Authorization", "Bearer "+tok)
	enReq.Header.Set("Content-Type", "application/json")
	enRes, err := http.DefaultClient.Do(enReq)
	if err != nil {
		t.Fatal(err)
	}
	enRes.Body.Close()

	// Re-login gets interim mfa_token only.
	loginRes, err := http.Post(baseURL+"/api/v1/auth/login", "application/json",
		strings.NewReader(`{"username":"notifyadmin","password":"notify-test-pass"}`))
	if err != nil {
		t.Fatal(err)
	}
	var loginData map[string]any
	_ = json.NewDecoder(loginRes.Body).Decode(&loginData)
	loginRes.Body.Close()
	mfaTok, _ := loginData["mfa_token"].(string)
	if mfaTok == "" {
		t.Fatal("expected mfa_token")
	}

	req := httptest.NewRequest("GET", "/api/v1/notifications/stream", nil)
	req.Header.Set("Authorization", "Bearer "+mfaTok)
	res, err := r.App.Test(req, 3000)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != 401 {
		t.Fatalf("interim MFA token SSE = %d, want 401", res.StatusCode)
	}
}

func TestNotifySSEPermissionIsolationSnapshotAndGracefulClose(t *testing.T) {
	hub := NewMemoryNotifyHub(MemoryNotifyHubOptions{MaxConnsPerUser: 2})
	r, baseURL, _, _ := setupNotifyRuntime(t, &NotifyOptions{
		Enabled:           true,
		Transport:         NotifySSE,
		Hub:               hub,
		HeartbeatInterval: 100 * time.Millisecond,
		OnConnect: func(_ context.Context, actor Actor, _ string) ([]NotifyMessage, error) {
			return []NotifyMessage{
				{ID: "snap-1", Channel: "dash", Event: "snapshot", Permission: "dashboard:view", Payload: map[string]any{"ok": true}},
				{ID: "snap-secret", Channel: "users", Event: "snapshot", Permission: "users:list", Payload: map[string]any{"secret": 1}},
			}, nil
		},
	}, false)

	adminTok := bearerLoginToken(t, baseURL, "notifyadmin", "notify-test-pass")
	viewerTok := bearerLoginToken(t, baseURL, "notifyviewer", "notify-test-pass")

	openSSE := func(token string) (*http.Response, *bufio.Reader) {
		t.Helper()
		req, _ := http.NewRequest("GET", baseURL+"/api/v1/notifications/stream", nil)
		req.Header.Set("Authorization", "Bearer "+token)
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		if res.StatusCode != 200 {
			t.Fatalf("SSE status=%d want=200", res.StatusCode)
		}
		if got := res.Header.Get("X-Accel-Buffering"); got != "no" {
			t.Fatalf("X-Accel-Buffering=%q want=no", got)
		}
		return res, bufio.NewReader(res.Body)
	}

	readDataLine := func(br *bufio.Reader) NotifyMessage {
		t.Helper()
		for {
			line, err := br.ReadString('\n')
			if err != nil {
				t.Fatalf("read SSE: %v", err)
			}
			if strings.HasPrefix(line, "data: ") {
				var msg NotifyMessage
				if err := json.Unmarshal([]byte(strings.TrimPrefix(strings.TrimSpace(line), "data: ")), &msg); err != nil {
					t.Fatalf("decode SSE data: %v", err)
				}
				return msg
			}
		}
	}

	adminRes, adminBR := openSSE(adminTok)
	defer adminRes.Body.Close()
	viewerRes, viewerBR := openSSE(viewerTok)
	defer viewerRes.Body.Close()

	// Admin receives both snapshot messages; viewer only receives dashboard:view snapshot.
	a1 := readDataLine(adminBR)
	a2 := readDataLine(adminBR)
	if a1.ID != "snap-1" || a2.ID != "snap-secret" {
		t.Fatalf("admin snapshots = %q, %q", a1.ID, a2.ID)
	}
	v1 := readDataLine(viewerBR)
	if v1.ID != "snap-1" {
		t.Fatalf("viewer snapshot = %q want snap-1", v1.ID)
	}

	// Publish a protected users:list event followed by an open event.
	// Viewer must NEVER see the users:list event; it should receive the open event directly.
	if err := hub.Publish(context.Background(), NotifyMessage{
		ID: "evt-secret", Channel: "users", Event: "changed", Permission: "users:list", Payload: "restricted",
	}); err != nil {
		t.Fatal(err)
	}
	if err := hub.Publish(context.Background(), NotifyMessage{
		ID: "evt-open", Channel: "system", Event: "ping", Payload: "hello",
	}); err != nil {
		t.Fatal(err)
	}

	if got := readDataLine(adminBR); got.ID != "evt-secret" {
		t.Fatalf("admin next = %q want evt-secret", got.ID)
	}
	if got := readDataLine(adminBR); got.ID != "evt-open" {
		t.Fatalf("admin second = %q want evt-open", got.ID)
	}
	if got := readDataLine(viewerBR); got.ID != "evt-open" {
		t.Fatalf("viewer leaked restricted event: got %q want evt-open", got.ID)
	}

	// Runtime.Close must drain active SSE connections cleanly within 1s.
	http.DefaultClient.CloseIdleConnections()
	start := time.Now()
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	if err := r.Close(ctx); err != nil {
		t.Fatalf("Runtime.Close with active SSE failed: %v", err)
	}
	if elapsed := time.Since(start); elapsed >= time.Second {
		t.Fatalf("Runtime.Close took %v (>=1s)", elapsed)
	}
}

func TestNotifyWebSocketTicketReplayDynamicSubscribeAndPollFallback(t *testing.T) {
	hub := NewMemoryNotifyHub(MemoryNotifyHubOptions{MaxConnsPerUser: 2})
	_, baseURL, _, _ := setupNotifyRuntime(t, &NotifyOptions{
		Enabled:           true,
		Transport:         NotifyBoth,
		Hub:               hub,
		AllowPollFallback: true,
	}, false)

	tok := bearerLoginToken(t, baseURL, "notifyadmin", "notify-test-pass")
	wsURL := "ws" + strings.TrimPrefix(baseURL, "http") + "/api/v1/notifications/ws"

	// 1. Missing ticket fails upgrade with 401.
	_, resp, err := websocket.DefaultDialer.Dial(wsURL, nil)
	if err == nil || resp == nil || resp.StatusCode != 401 {
		t.Fatalf("unauthenticated WS dial: err=%v resp=%v", err, resp)
	}

	// 2. Request one-shot ticket.
	tReq, _ := http.NewRequest("POST", baseURL+"/api/v1/notifications/ticket", nil)
	tReq.Header.Set("Authorization", "Bearer "+tok)
	tRes, err := http.DefaultClient.Do(tReq)
	if err != nil {
		t.Fatal(err)
	}
	var ticketBody struct {
		Ticket string `json:"ticket"`
	}
	_ = json.NewDecoder(tRes.Body).Decode(&ticketBody)
	tRes.Body.Close()
	if ticketBody.Ticket == "" {
		t.Fatal("empty ws ticket")
	}

	// 3. Connect WS with ticket subscribing initially to channel "alpha".
	conn, _, err := websocket.DefaultDialer.Dial(wsURL+"?ticket="+ticketBody.Ticket+"&channels=alpha", nil)
	if err != nil {
		t.Fatalf("WS dial failed: %v", err)
	}
	defer conn.Close()

	// 4. Replaying the same one-shot ticket must be rejected with 401.
	_, replayResp, err := websocket.DefaultDialer.Dial(wsURL+"?ticket="+ticketBody.Ticket, nil)
	if err == nil || replayResp == nil || replayResp.StatusCode != 401 {
		t.Fatalf("replayed ticket accepted: err=%v resp=%v", err, replayResp)
	}

	// 5. Dynamic subscribe to "beta" and unsubscribe from "alpha".
	if err := conn.WriteJSON(map[string]any{"op": "subscribe", "channels": []string{"beta"}}); err != nil {
		t.Fatal(err)
	}
	if err := conn.WriteJSON(map[string]any{"op": "unsubscribe", "channels": []string{"alpha"}}); err != nil {
		t.Fatal(err)
	}
	// Give the reader goroutine a moment to apply channel mutations.
	time.Sleep(50 * time.Millisecond)

	_ = hub.Publish(context.Background(), NotifyMessage{ID: "m-alpha", Channel: "alpha", Payload: 1})
	_ = hub.Publish(context.Background(), NotifyMessage{ID: "m-beta", Channel: "beta", Payload: 2})

	_ = conn.SetReadDeadline(time.Now().Add(2 * time.Second))
	var got NotifyMessage
	if err := conn.ReadJSON(&got); err != nil {
		t.Fatalf("WS read failed: %v", err)
	}
	if got.ID != "m-beta" {
		t.Fatalf("WS received %q, want m-beta (alpha should be unsubscribed)", got.ID)
	}

	// 6. Optional fallback poll endpoint works incrementally.
	pollReq := func(since string) ([]NotifyMessage, string) {
		t.Helper()
		u := baseURL + "/api/v1/notifications/poll"
		if since != "" {
			u += "?since=" + since
		}
		req, _ := http.NewRequest("GET", u, nil)
		req.Header.Set("Authorization", "Bearer "+tok)
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		if res.StatusCode != 200 {
			b, _ := io.ReadAll(res.Body)
			t.Fatalf("poll status=%d body=%s", res.StatusCode, b)
		}
		var out struct {
			Data   []NotifyMessage `json:"data"`
			LastID string          `json:"last_id"`
		}
		if err := json.NewDecoder(res.Body).Decode(&out); err != nil {
			t.Fatal(err)
		}
		return out.Data, out.LastID
	}

	initial, cursor := pollReq("")
	if len(initial) != 0 || cursor == "" {
		t.Fatalf("first poll expected empty + cursor, got len=%d cursor=%q", len(initial), cursor)
	}
	_ = hub.Publish(context.Background(), NotifyMessage{ID: "m-poll", Channel: "beta", Payload: 3})
	delta, nextCursor := pollReq(cursor)
	if len(delta) != 1 || delta[0].ID != "m-poll" || nextCursor != "m-poll" {
		t.Fatalf("incremental poll got %+v cursor=%q", delta, nextCursor)
	}
}

func TestNotifyWebSocketCookieOriginEnforced(t *testing.T) {
	_, baseURL, admin, _ := setupNotifyRuntime(t, &NotifyOptions{
		Enabled:   true,
		Transport: NotifyWS,
	}, true)

	loginReq, _ := http.NewRequest("POST", baseURL+"/api/v1/auth/login",
		strings.NewReader(`{"username":"`+admin.Username+`","password":"notify-test-pass"}`))
	loginReq.Header.Set("Content-Type", "application/json")
	loginReq.Header.Set("Origin", "https://admin.example.test")
	loginRes, err := http.DefaultClient.Do(loginReq)
	if err != nil {
		t.Fatal(err)
	}
	cookies := loginRes.Cookies()
	loginRes.Body.Close()
	if len(cookies) == 0 {
		t.Fatal("expected session cookies")
	}
	var cookieHeader []string
	for _, ck := range cookies {
		cookieHeader = append(cookieHeader, ck.Name+"="+ck.Value)
	}

	wsURL := "ws" + strings.TrimPrefix(baseURL, "http") + "/api/v1/notifications/ws"

	// Cross-site Origin must be rejected with 403.
	badHdr := http.Header{
		"Origin": {"https://evil.example.test"},
		"Cookie": {strings.Join(cookieHeader, "; ")},
	}
	_, badResp, err := websocket.DefaultDialer.Dial(wsURL, badHdr)
	if err == nil || badResp == nil || badResp.StatusCode != 403 {
		t.Fatalf("cross-origin WS allowed: err=%v resp=%v", err, badResp)
	}

	// Exact Session.Origin succeeds.
	goodHdr := http.Header{
		"Origin": {"https://admin.example.test"},
		"Cookie": {strings.Join(cookieHeader, "; ")},
	}
	conn, _, err := websocket.DefaultDialer.Dial(wsURL, goodHdr)
	if err != nil {
		t.Fatalf("same-origin cookie WS failed: %v", err)
	}
	conn.Close()
}
