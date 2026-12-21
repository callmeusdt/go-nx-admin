import React from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { I18nProvider, useI18n } from '../src/contexts/i18n-context'
import { TabsProvider } from '../src/contexts/tabs-context'
import { TooltipProvider } from '../src/components/ui/tooltip'
import { ToastProvider } from '../src/components/ui/toast'
import { KeepAliveOutlet } from '../src/components/layout/keep-alive'
import { UsersPage } from '../src/pages/users'
import { RolesPage } from '../src/pages/roles'
import { MenusPage } from '../src/pages/menus'
import { ApisPage } from '../src/pages/apis'
import '../src/index.css'

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

const sampleUsers = [
  {
    id: 1,
    username: 'admin_ur',
    role_id: 2,
    role: { id: 2, name: 'آپریٹر', slug: 'operator' },
    status: 1,
    mfa_enabled: true,
    is_online: true,
    online_session_count: 2,
    online_ip: '198.51.100.42',
    online_user_agent: 'Mozilla/5.0 (X11; Linux x86_64) Gecko/20100101 Firefox/132.0',
    online_sessions: [
      { id: 11, ip: '198.51.100.42', user_agent: 'Mozilla/5.0 Firefox/132.0', login_at: '2026-12-20T08:00:00Z', is_current: true, can_kick: false },
      { id: 12, ip: '203.0.113.77', user_agent: 'Mozilla/5.0 Chrome/131.0', login_at: '2026-12-20T07:30:00Z', is_current: false, can_kick: true },
    ],
    created_at: '2026-12-01T08:00:00Z',
    version: 1,
  },
]

const sampleRoles = [
  { id: 1, name: 'ایڈمن', slug: 'admin', is_system: true, version: 1 },
  { id: 2, name: 'آپریٹر', slug: 'operator', is_system: false, version: 1 },
]

const sampleMenus = [
  {
    id: 1,
    parent_id: null,
    name: 'سسٹم انتظام',
    path: '',
    icon: 'Settings',
    permission: 'system:view',
    sort: 1,
    version: 1,
    children: [
      { id: 2, parent_id: 1, name: 'صارفین', path: '/users', icon: 'Users', permission: 'users:list', sort: 1, version: 1 },
      { id: 3, parent_id: 1, name: 'کردار', path: '/roles', icon: 'Shield', permission: 'roles:list', sort: 2, version: 1 },
    ],
  },
]

const sampleApis = [
  { id: 1, group: '默认', name: 'صارفین کی فہرست', path: '/api/v1/users', method: 'GET', description: 'List', version: 1 },
  { id: 2, group: '认证', name: 'لاگ آؤٹ', path: '/api/v1/auth/logout', method: 'POST', description: 'Logout', version: 1 },
]

const samplePermissions = {
  permissions: [
    { key: 'users:list', name: 'صارفین دیکھیں', group: 'صارف انتظام' },
    { key: 'users:edit', name: 'صارف ترمیم', group: 'صارف انتظام' },
    { key: 'roles:list', name: 'کردار دیکھیں', group: 'کردار انتظام' },
  ],
  granted: ['users:list', 'roles:list'],
}

const sampleWhitelists = [
  { id: 1, ip: '198.51.100.0/24', remark: 'دفتر نیٹ ورک', enabled: true },
]

const origFetch = window.fetch.bind(window)
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
  const parsed = new URL(url, window.location.origin)
  if (!parsed.pathname.startsWith('/api/v1/')) return origFetch(input, init)
  const path = parsed.pathname.slice('/api/v1'.length)
  if (path === '/auth/permissions') return jsonResponse({ all: true, granted: [] })
  if (path === '/auth/me') return jsonResponse({ id: 99, username: 'super' })
  if (path === '/auth/my-ip') return jsonResponse({ ip: '198.51.100.99' })
  if (path === '/users') return jsonResponse({ data: sampleUsers })
  if (path === '/roles') return jsonResponse({ data: sampleRoles })
  if (path === '/menus') return jsonResponse({ data: sampleMenus })
  if (path === '/apis') return jsonResponse({ data: sampleApis })
  if (path.endsWith('/ip-whitelists')) return jsonResponse({ data: sampleWhitelists })
  if (path.endsWith('/menus')) return jsonResponse({ data: [1, 2] })
  if (path.endsWith('/permissions')) return jsonResponse(samplePermissions)
  return jsonResponse({ ok: true })
}

const urMessages: Record<string, string> = {
  'common.actions': 'اعمال',
  'common.create': 'نیا بنائیں',
  'common.edit': 'ترمیم',
  'common.delete': 'حذف کریں',
  'common.save': 'محفوظ کریں',
  'common.cancel': 'منسوخ',
  'common.loading': 'لوڈ ہو رہا ہے...',
  'common.no_data': 'کوئی ڈیٹا نہیں',
  'logs.query': 'تلاش',
  'logs.reset': 'ری سیٹ',
  'table.columns': 'کالمز',
  'users.title': 'صارفین کا انتظام',
  'users.create': 'نیا صارف',
  'users.edit': 'صارف میں ترمیم',
  'users.username': 'صارف نام',
  'users.role': 'کردار',
  'users.all_roles': 'تمام کردار',
  'users.account_status': 'اکاؤنٹ حالت',
  'users.enabled': 'فعال',
  'users.disabled': 'غیر فعال',
  'users.online_status': 'آن لائن حالت',
  'users.online_count': 'آن لائن ({count})',
  'users.offline': 'آف لائن',
  'users.recent_ip': 'حالیہ IP',
  'users.created_at': 'تخلیق کی تاریخ',
  'users.ip_whitelist': 'IP وائٹ لسٹ',
  'users.whitelist_title': '{username} — IP وائٹ لسٹ',
  'users.ip_hint': 'IP یا CIDR درج کریں',
  'users.use_current_ip': 'موجودہ IP استعمال کریں',
  'users.remark': 'نوٹ',
  'users.status': 'حالت',
  'users.clear_mfa': 'MFA صاف کریں',
  'users.sessions_title': '{username} — فعال سیشنز',
  'users.login_at': 'لاگ ان وقت',
  'users.current_session': 'موجودہ سیشن',
  'users.kick': 'لاگ آؤٹ کروائیں',
  'roles.title': 'کرداروں کا انتظام',
  'roles.create': 'نیا کردار',
  'roles.edit': 'کردار میں ترمیم',
  'roles.name': 'کردار کا نام',
  'roles.slug': 'سلگ',
  'roles.type': 'قسم',
  'roles.system': 'سسٹم',
  'roles.custom': 'کسٹم',
  'roles.menu_grants': 'مینو اختیارات',
  'roles.menu_grants_title': '{name} — مینو اختیارات',
  'roles.permissions': 'اجازت نامے',
  'roles.permissions_title': '{name} — اجازت نامے',
  'roles.save_grants': 'اختیارات محفوظ کریں',
  'roles.selected_count': 'منتخب: {count}',
  'roles.clear_selection': 'انتخاب صاف کریں',
  'roles.item_count': '{count} آئٹمز',
  'menus.title': 'مینو انتظام',
  'menus.create': 'نیا مینو',
  'menus.edit': 'مینو ترمیم',
  'menus.name': 'نام',
  'menus.path': 'راستہ',
  'menus.permission': 'اجازت',
  'menus.icon': 'آئیکن',
  'menus.sort': 'ترتیب',
  'menus.add_child': 'ذیلی مینو شامل کریں',
  'apis.title': 'API انتظام',
  'apis.group': 'گروپ',
  'apis.name': 'نام',
  'apis.path': 'راستہ',
  'apis.path_pattern': 'راستہ پیٹرن',
  'apis.method': 'طریقہ',
  'apis.description': 'تفصیل',
  'apis.default_group': 'ڈیفالٹ',
  'apis.auth_group': 'توثیق',
}

const Shell: React.FC = () => {
  const navigate = useNavigate()
  const { locale, dir, setLocale } = useI18n()

  return (
    <div className="relative flex h-screen flex-col overflow-hidden bg-gray-100">
      <header className="flex flex-wrap items-center gap-2 border-b border-gray-200 bg-white px-3 py-2 text-xs shrink-0">
        <span data-testid="dir-state" className="font-mono">{locale}:{dir}</span>
        <button data-testid="lang-ur" onClick={() => setLocale('ur-PK')}>اردو</button>
        <button data-testid="lang-en" onClick={() => setLocale('en-US')}>English</button>
        <button data-testid="nav-users" onClick={() => navigate('/users')}>/users</button>
        <button data-testid="nav-roles" onClick={() => navigate('/roles')}>/roles</button>
        <button data-testid="nav-menus" onClick={() => navigate('/menus')}>/menus</button>
        <button data-testid="nav-apis" onClick={() => navigate('/apis')}>/apis</button>
      </header>
      <main className="relative flex-1 min-h-0 min-w-0 overflow-hidden">
        <Routes>
          <Route element={<KeepAliveOutlet />}>
            <Route path="/users" element={<UsersPage />} />
            <Route path="/roles" element={<RolesPage />} />
            <Route path="/menus" element={<MenusPage />} />
            <Route path="/apis" element={<ApisPage />} />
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
    <I18nProvider
      options={{
        languages: [
          { locale: 'en-US', label: 'English' },
          { locale: 'ur-PK', label: 'اردو' },
        ],
        messages: { 'ur-PK': urMessages },
        defaultLocale: 'ur-PK',
      }}
    >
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
