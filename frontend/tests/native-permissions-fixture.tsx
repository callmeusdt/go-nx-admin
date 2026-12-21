import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { I18nProvider } from '../src/contexts/i18n-context'
import { TabsProvider } from '../src/contexts/tabs-context'
import { TooltipProvider } from '../src/components/ui/tooltip'
import { ToastProvider } from '../src/components/ui/toast'
import { KeepAliveOutlet } from '../src/components/layout/keep-alive'
import { resetPermissions } from '../src/dashboard/permissions'
import { UsersPage } from '../src/pages/users'
import { RolesPage } from '../src/pages/roles'
import { MenusPage } from '../src/pages/menus'
import { ApisPage } from '../src/pages/apis'
import { LoginLogsPage } from '../src/pages/login-logs'
import { AuditLogsPage } from '../src/pages/audit-logs'
import '../src/index.css'

type PrincipalConfig = {
  fail?: boolean
  all?: boolean
  granted?: string[]
}

declare global {
  interface Window {
    __apiCalls: string[]
    __principal: PrincipalConfig
  }
}

window.__apiCalls = []
window.__principal = { all: false, granted: [] }

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

const sampleUsers = [
  {
    id: 1,
    username: 'alice',
    role_id: 2,
    role: { id: 2, name: 'Operator', slug: 'operator' },
    status: 1,
    mfa_enabled: true,
    is_online: true,
    online_session_count: 1,
    online_ip: '203.0.113.10',
    online_user_agent: 'Mozilla/5.0',
    online_sessions: [{ id: 101, ip: '203.0.113.10', user_agent: 'Mozilla/5.0', login_at: '2026-12-20T08:00:00Z', is_current: false, can_kick: true }],
    created_at: '2026-12-01T08:00:00Z',
    version: 1,
  },
]

const sampleRoles = [
  { id: 1, name: 'Admin', slug: 'admin', is_system: true, version: 1 },
  { id: 2, name: 'Operator', slug: 'operator', is_system: false, version: 1 },
]

const sampleMenus = [
  {
    id: 1,
    parent_id: null,
    name: 'System',
    path: '',
    icon: 'Settings',
    permission: 'system:view',
    sort: 1,
    version: 1,
    children: [
      { id: 2, parent_id: 1, name: 'Users', path: '/users', icon: 'Users', permission: 'users:list', sort: 1, version: 1 },
    ],
  },
]

const sampleApis = [
  { id: 1, group: '默认', name: 'List Users', path: '/api/v1/users', method: 'GET', description: 'Users', version: 1 },
]

const sampleLoginLogs = [
  { id: 1, username: 'alice', status: 'success', ip: '203.0.113.10', geo: 'Local', message: '', created_at: '2026-12-20T08:00:00Z' },
]

const sampleAuditLogs = [
  { id: 1, operator: 'alice', path: '/api/v1/users', method: 'GET', ip: '203.0.113.10', duration: 1200, created_at: '2026-12-20T08:00:00Z' },
]

const origFetch = window.fetch.bind(window)
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
  const parsed = new URL(url, window.location.origin)
  if (!parsed.pathname.startsWith('/api/v1/')) return origFetch(input, init)

  const path = parsed.pathname.slice('/api/v1'.length)
  window.__apiCalls.push(path)
  const p = window.__principal
  const allowed = (key: string) => Boolean(p.all || p.granted?.includes(key))

  if (path === '/auth/permissions') {
    if (p.fail) return jsonResponse({ message: 'internal error' }, 500)
    return jsonResponse({ all: Boolean(p.all), granted: p.granted ?? [] })
  }
  if (path === '/auth/me') return jsonResponse({ id: 99, username: 'viewer' })
  if (path === '/users') return allowed('users:list') ? jsonResponse({ data: sampleUsers }) : jsonResponse({ message: 'forbidden' }, 403)
  if (path === '/roles') return allowed('roles:list') ? jsonResponse({ data: sampleRoles }) : jsonResponse({ message: 'forbidden' }, 403)
  if (path === '/menus') return allowed('menus:list') ? jsonResponse({ data: sampleMenus }) : jsonResponse({ message: 'forbidden' }, 403)
  if (path === '/apis') return allowed('apis:list') ? jsonResponse({ data: sampleApis }) : jsonResponse({ message: 'forbidden' }, 403)
  if (path === '/login-logs') return allowed('logins:view') ? jsonResponse({ data: sampleLoginLogs, total: 1 }) : jsonResponse({ message: 'forbidden' }, 403)
  if (path === '/audit-logs') return allowed('audit:view') ? jsonResponse({ data: sampleAuditLogs, total: 1 }) : jsonResponse({ message: 'forbidden' }, 403)
  return jsonResponse({ message: 'not found' }, 404)
}

const Shell: React.FC = () => {
  const navigate = useNavigate()
  const [principalName, setPrincipalName] = useState('none')

  const switchPrincipal = (name: string, cfg: PrincipalConfig) => {
    window.__apiCalls = []
    window.__principal = cfg
    setPrincipalName(name)
    resetPermissions()
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-gray-100">
      <div className="flex flex-wrap items-center gap-1 border-b border-gray-200 bg-white p-2 text-xs">
        <span data-testid="principal-name" className="font-mono font-semibold">{principalName}</span>
        <button data-testid="p-none" onClick={() => switchPrincipal('none', { all: false, granted: [] })}>none</button>
        <button data-testid="p-fail" onClick={() => switchPrincipal('fail', { fail: true })}>fail</button>
        <button data-testid="p-users-ro" onClick={() => switchPrincipal('users-ro', { all: false, granted: ['users:list'] })}>users-ro</button>
        <button data-testid="p-users-create" onClick={() => switchPrincipal('users-create', { all: false, granted: ['users:list', 'users:create'] })}>users-create</button>
        <button data-testid="p-roles-ro" onClick={() => switchPrincipal('roles-ro', { all: false, granted: ['roles:list'] })}>roles-ro</button>
        <button data-testid="p-menus-ro" onClick={() => switchPrincipal('menus-ro', { all: false, granted: ['menus:list'] })}>menus-ro</button>
        <button data-testid="p-apis-ro" onClick={() => switchPrincipal('apis-ro', { all: false, granted: ['apis:list'] })}>apis-ro</button>
        <button data-testid="p-logs-ro" onClick={() => switchPrincipal('logs-ro', { all: false, granted: ['logins:view', 'audit:view'] })}>logs-ro</button>
        <button data-testid="p-admin" onClick={() => switchPrincipal('admin', { all: true, granted: [] })}>admin</button>
        <span>|</span>
        <button data-testid="nav-users" onClick={() => navigate('/users')}>/users</button>
        <button data-testid="nav-roles" onClick={() => navigate('/roles')}>/roles</button>
        <button data-testid="nav-menus" onClick={() => navigate('/menus')}>/menus</button>
        <button data-testid="nav-apis" onClick={() => navigate('/apis')}>/apis</button>
        <button data-testid="nav-login-logs" onClick={() => navigate('/login-logs')}>/login-logs</button>
        <button data-testid="nav-audit-logs" onClick={() => navigate('/audit-logs')}>/audit-logs</button>
      </div>
      <main className="relative flex-1 min-h-0 overflow-hidden">
        <Routes>
          <Route element={<KeepAliveOutlet />}>
            <Route path="/users" element={<UsersPage />} />
            <Route path="/roles" element={<RolesPage />} />
            <Route path="/menus" element={<MenusPage />} />
            <Route path="/apis" element={<ApisPage />} />
            <Route path="/login-logs" element={<LoginLogsPage />} />
            <Route path="/audit-logs" element={<AuditLogsPage />} />
          </Route>
        </Routes>
      </main>
    </div>
  )
}

localStorage.clear()
localStorage.setItem('auth_token', 'test-token')
createRoot(document.getElementById('root')!).render(
  <MemoryRouter initialEntries={['/users']}>
    <I18nProvider options={{ defaultLocale: 'en-US' }}>
      <TooltipProvider>
        <ToastProvider>
          <TabsProvider>
            <Shell />
          </TabsProvider>
        </ToastProvider>
      </TooltipProvider>
    </I18nProvider>
  </MemoryRouter>,
)
