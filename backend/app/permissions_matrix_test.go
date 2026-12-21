package app

import (
	"fmt"
	"sort"
	"testing"

	"go-nx-admin/internal/models"
)

// TestNativePagesPermissionMatrix verifies server-side Casbin enforcement across
// all six built-in management modules (/users, /roles, /menus, /apis,
// /login-logs, /audit-logs) for unauthenticated, zero-permission, read-only,
// narrowly-scoped write, and administrator principals.
func TestNativePagesPermissionMatrix(t *testing.T) {
	h := newBearerHarness(t, nil)
	adminToken, _ := h.login()

	extractID := func(data map[string]any) int {
		t.Helper()
		if v, ok := data["id"].(float64); ok {
			return int(v)
		}
		if inner, ok := data["data"].(map[string]any); ok {
			if v, ok := inner["id"].(float64); ok {
				return int(v)
			}
		}
		t.Fatalf("missing id in response: %v", data)
		return 0
	}

	// Seed one fixture target per resource so PUT/DELETE/sub-resource probes hit
	// real IDs rather than 404s when authorization passes.
	seedRoleCode, seedRoleData := h.do("POST", "/api/v1/roles", body(map[string]any{
		"name": "Target Role",
		"slug": "target_role",
	}), adminToken)
	if seedRoleCode != 200 {
		t.Fatalf("create target role=%d %v", seedRoleCode, seedRoleData)
	}
	targetRoleID := extractID(seedRoleData)

	seedUserCode, seedUserData := h.do("POST", "/api/v1/users", body(map[string]any{
		"username": "target_user",
		"password": "target-user-pw",
		"role_id":  targetRoleID,
	}), adminToken)
	if seedUserCode != 200 {
		t.Fatalf("create target user=%d %v", seedUserCode, seedUserData)
	}
	targetUserID := extractID(seedUserData)

	seedMenuCode, seedMenuData := h.do("POST", "/api/v1/menus", body(map[string]any{
		"name":       "Target Menu",
		"path":       "/target-menu",
		"icon":       "Circle",
		"permission": "target:view",
		"sort":       99,
	}), adminToken)
	if seedMenuCode != 200 {
		t.Fatalf("create target menu=%d %v", seedMenuCode, seedMenuData)
	}
	targetMenuID := extractID(seedMenuData)

	seedApiCode, seedApiData := h.do("POST", "/api/v1/apis", body(map[string]any{
		"group":       "测试",
		"name":        "Target API",
		"path":        "/api/v1/target-probe",
		"method":      "GET",
		"description": "fixture",
	}), adminToken)
	if seedApiCode != 200 {
		t.Fatalf("create target api=%d %v", seedApiCode, seedApiData)
	}
	targetApiID := extractID(seedApiData)

	createPrincipal := func(slug, username string, keys []string) string {
		t.Helper()
		c, r := h.do("POST", "/api/v1/roles", body(map[string]any{"name": slug, "slug": slug}), adminToken)
		if c != 200 {
			t.Fatalf("create role %s=%d %v", slug, c, r)
		}
		roleID := extractID(r)
		if len(keys) > 0 {
			c, r = h.do("PUT", "/api/v1/roles/"+slug+"/permissions", body(map[string]any{"keys": keys}), adminToken)
			if c != 200 {
				t.Fatalf("grant %s=%d %v", slug, c, r)
			}
		}
		c, r = h.do("POST", "/api/v1/users", body(map[string]any{
			"username": username,
			"password": "matrix-password-1",
			"role_id":  roleID,
		}), adminToken)
		if c != 200 {
			t.Fatalf("create user %s=%d %v", username, c, r)
		}
		c, r = h.do("POST", "/api/v1/auth/login", body(map[string]any{
			"username": username,
			"password": "matrix-password-1",
		}), "")
		if c != 200 {
			t.Fatalf("login %s=%d %v", username, c, r)
		}
		return r["token"].(string)
	}

	noneToken := createPrincipal("matrix_none", "matrix_none_u", nil)
	readOnlyKeys := []string{"users:list", "roles:list", "menus:list", "apis:list", "logins:view", "audit:view"}
	readOnlyToken := createPrincipal("matrix_ro", "matrix_ro_u", readOnlyKeys)
	scopedKeys := []string{"users:list", "users:create", "menus:list", "menus:create", "apis:list", "apis:create"}
	scopedToken := createPrincipal("matrix_scoped", "matrix_scoped_u", scopedKeys)

	// Verify /auth/permissions accurately mirrors each principal's grants.
	assertPermissions := func(token string, wantAll bool, wantKeys []string) {
		t.Helper()
		c, data := h.do("GET", "/api/v1/auth/permissions", "", token)
		if c != 200 {
			t.Fatalf("GET /auth/permissions=%d %v", c, data)
		}
		if gotAll, _ := data["all"].(bool); gotAll != wantAll {
			t.Fatalf("permissions all=%v want=%v (%v)", gotAll, wantAll, data)
		}
		if wantAll {
			return
		}
		raw, _ := data["granted"].([]any)
		var got []string
		for _, item := range raw {
			if s, ok := item.(string); ok {
				got = append(got, s)
			}
		}
		sort.Strings(got)
		expected := append([]string(nil), wantKeys...)
		sort.Strings(expected)
		if fmt.Sprint(got) != fmt.Sprint(expected) {
			t.Fatalf("granted=%v want=%v", got, expected)
		}
	}

	assertPermissions(noneToken, false, nil)
	assertPermissions(readOnlyToken, false, readOnlyKeys)
	assertPermissions(scopedToken, false, scopedKeys)
	assertPermissions(adminToken, true, nil)

	type probe struct {
		method string
		path   string
		body   string
	}
	readProbes := []probe{
		{"GET", "/api/v1/users", ""},
		{"GET", "/api/v1/roles", ""},
		{"GET", "/api/v1/menus", ""},
		{"GET", "/api/v1/apis", ""},
		{"GET", "/api/v1/login-logs", ""},
		{"GET", "/api/v1/audit-logs", ""},
	}
	writeAndSubProbes := []probe{
		{"POST", "/api/v1/users", body(map[string]any{"username": "nope_u", "password": "nope-password", "role_id": targetRoleID})},
		{"PUT", fmt.Sprintf("/api/v1/users/%d", targetUserID), body(map[string]any{"role_id": targetRoleID, "status": 1})},
		{"DELETE", fmt.Sprintf("/api/v1/users/%d", targetUserID), ""},
		{"DELETE", "/api/v1/users", body(map[string]any{"ids": []int{targetUserID}})},
		{"PUT", "/api/v1/users/status", body(map[string]any{"ids": []int{targetUserID}, "status": 0})},
		{"DELETE", fmt.Sprintf("/api/v1/users/%d/mfa", targetUserID), ""},
		{"GET", fmt.Sprintf("/api/v1/users/%d/ip-whitelists", targetUserID), ""},
		{"POST", fmt.Sprintf("/api/v1/users/%d/ip-whitelists", targetUserID), body(map[string]any{"ip": "127.0.0.1"})},
		{"DELETE", "/api/v1/online-users/99999", ""},
		{"POST", "/api/v1/roles", body(map[string]any{"name": "Nope", "slug": "nope_role"})},
		{"PUT", fmt.Sprintf("/api/v1/roles/%d", targetRoleID), body(map[string]any{"name": "Nope"})},
		{"DELETE", fmt.Sprintf("/api/v1/roles/%d", targetRoleID), ""},
		{"DELETE", "/api/v1/roles", body(map[string]any{"ids": []int{targetRoleID}})},
		{"GET", fmt.Sprintf("/api/v1/roles/%d/menus", targetRoleID), ""},
		{"PUT", fmt.Sprintf("/api/v1/roles/%d/menus", targetRoleID), body(map[string]any{"menu_ids": []int{targetMenuID}})},
		{"GET", "/api/v1/roles/target_role/permissions", ""},
		{"PUT", "/api/v1/roles/target_role/permissions", body(map[string]any{"keys": []string{"users:list"}})},
		{"POST", "/api/v1/menus", body(map[string]any{"name": "Nope", "path": "/nope"})},
		{"PUT", fmt.Sprintf("/api/v1/menus/%d", targetMenuID), body(map[string]any{"name": "Nope"})},
		{"DELETE", fmt.Sprintf("/api/v1/menus/%d", targetMenuID), ""},
		{"POST", "/api/v1/apis", body(map[string]any{"group": "g", "name": "Nope", "path": "/api/v1/nope", "method": "GET"})},
		{"PUT", fmt.Sprintf("/api/v1/apis/%d", targetApiID), body(map[string]any{"name": "Nope"})},
		{"DELETE", fmt.Sprintf("/api/v1/apis/%d", targetApiID), ""},
		{"DELETE", "/api/v1/apis", body(map[string]any{"ids": []int{targetApiID}})},
	}

	// 1. Anonymous requests must be rejected with 401.
	for _, p := range readProbes {
		if c, _ := h.do(p.method, p.path, p.body, ""); c != 401 {
			t.Fatalf("anon %s %s=%d want=401", p.method, p.path, c)
		}
	}

	// 2. Zero-permission principal must receive 403 on every read and write endpoint.
	for _, p := range append(append([]probe(nil), readProbes...), writeAndSubProbes...) {
		if c, data := h.do(p.method, p.path, p.body, noneToken); c != 403 {
			t.Fatalf("none %s %s=%d want=403 (%v)", p.method, p.path, c, data)
		}
	}

	// 3. Read-only principal can read all 6 modules, and is forbidden on all writes/sub-resources.
	for _, p := range readProbes {
		if c, data := h.do(p.method, p.path, p.body, readOnlyToken); c != 200 {
			t.Fatalf("ro %s %s=%d want=200 (%v)", p.method, p.path, c, data)
		}
	}
	for _, p := range writeAndSubProbes {
		if c, data := h.do(p.method, p.path, p.body, readOnlyToken); c != 403 {
			t.Fatalf("ro %s %s=%d want=403 (%v)", p.method, p.path, c, data)
		}
	}

	// 4. Scoped writer can only execute its granted creates/reads; sibling reads and mutations are 403.
	if c, data := h.do("POST", "/api/v1/users", body(map[string]any{
		"username": "scoped_created",
		"password": "scoped-password-1",
		"role_id":  targetRoleID,
	}), scopedToken); c != 200 {
		t.Fatalf("scoped POST /users=%d %v", c, data)
	}
	if c, data := h.do("POST", "/api/v1/menus", body(map[string]any{
		"name": "Scoped Menu",
		"path": "/scoped-menu",
	}), scopedToken); c != 200 {
		t.Fatalf("scoped POST /menus=%d %v", c, data)
	}
	if c, data := h.do("POST", "/api/v1/apis", body(map[string]any{
		"group":  "测试",
		"name":   "Scoped API",
		"path":   "/api/v1/scoped-probe",
		"method": "GET",
	}), scopedToken); c != 200 {
		t.Fatalf("scoped POST /apis=%d %v", c, data)
	}
	for _, p := range []probe{
		{"GET", "/api/v1/roles", ""},
		{"GET", "/api/v1/login-logs", ""},
		{"GET", "/api/v1/audit-logs", ""},
		{"PUT", fmt.Sprintf("/api/v1/users/%d", targetUserID), body(map[string]any{"role_id": targetRoleID})},
		{"DELETE", fmt.Sprintf("/api/v1/users/%d", targetUserID), ""},
		{"PUT", "/api/v1/users/status", body(map[string]any{"ids": []int{targetUserID}, "status": 0})},
		{"DELETE", fmt.Sprintf("/api/v1/users/%d/mfa", targetUserID), ""},
		{"PUT", fmt.Sprintf("/api/v1/menus/%d", targetMenuID), body(map[string]any{"name": "Mutated"})},
		{"DELETE", fmt.Sprintf("/api/v1/menus/%d", targetMenuID), ""},
		{"DELETE", fmt.Sprintf("/api/v1/apis/%d", targetApiID), ""},
	} {
		if c, data := h.do(p.method, p.path, p.body, scopedToken); c != 403 {
			t.Fatalf("scoped %s %s=%d want=403 (%v)", p.method, p.path, c, data)
		}
	}

	// Confirm the target fixtures were untouched by all forbidden probes.
	var targetUser models.User
	if err := h.db.First(&targetUser, targetUserID).Error; err != nil || targetUser.Status != 1 {
		t.Fatalf("target user mutated by forbidden calls: err=%v user=%+v", err, targetUser)
	}
}
