import React, { useEffect, useState } from 'react'
import type { ResourceProps } from '@refinedev/core'
import { Refine } from '@refinedev/core'
import routerBindings from '@refinedev/react-router-v6'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { configureSession, usesCookieSession, sessionFetch } from './lib/session'
import { Reauthenticate } from './components/reauthenticate'
import { authProvider } from './providers/auth-provider'
import { dataProvider } from './providers/data-provider'
import { TabsProvider } from './contexts/tabs-context'
import { LockScreenProvider } from './contexts/lock-screen-context'
import { I18nProvider, useI18n, configureI18n } from './contexts/i18n-context'
import type { I18nOptions } from './contexts/i18n-context'
import { Layout, RouteLabelsContext } from './components/layout'
import { TooltipProvider } from './components/ui/tooltip'
import { ToastProvider } from './components/ui/toast'
import { KeepAliveExcludeContext } from './components/layout/keep-alive'
import { NotifyProvider, type NotifyProviderOptions } from './contexts/notify-context'

export { useNotify, useNotifyChannel } from './contexts/notify-context'
export { createNotifySound, type SoundPlayerOptions, type NotifySoundPlayer } from './lib/notify-sound'
export { NotifyBell, type NotifyBellProps, type NotifyBellItem, type NotifyBellStatus } from './components/ui/notify-bell'
export { useDialogLayer, getDialogStackDepth, type DialogLayerInfo } from './lib/dialog-stack'
export type { NotifyMessage, NotifyStatus, NotifyTransport, NotifyFallbackPollOptions } from './lib/notify'
export { PageEmbeddedContext, usePageEmbedded } from './components/ui/page-header'
export { TabbedPage, type TabbedPageItem, type TabbedPageProps } from './components/ui/tabbed-page'
export { RowActions, type RowActionItem, type RowActionsProps } from './components/ui/row-actions'
export { DescriptionList, DescriptionItem, type DescriptionListProps, type DescriptionItemProps } from './components/ui/description-list'
export { formatDateTime, formatDate, type DateFormatOptions } from './lib/date-time'
export { resolveLocaleDir, type TextDirection, type Language, type I18nOptions } from './contexts/i18n-context'
export {
  useMyPermissions,
  useMyPermissionsState,
  usePermission,
  hasPermission,
  hasAnyPermission,
  resetPermissions,
  type Granted,
  type PermissionsState,
} from './dashboard/permissions'
import { LoginPage } from './pages/login'
import { MFAVerifyPage } from './pages/mfa-verify'
import { DashboardPage } from './dashboard/page'
import { DashboardOptionsContext, HomePathContext } from './dashboard/context'
import { DEFAULT_HOME_PATH, type DashboardOptions } from './dashboard/registry'
import { UsersPage } from './pages/users'
import { RolesPage } from './pages/roles'
import { MenusPage } from './pages/menus'
import { AuditLogsPage } from './pages/audit-logs'
import { ApisPage } from './pages/apis'
import { LoginLogsPage } from './pages/login-logs'
import { MediaPage } from './pages/media'
import { SystemConfigPage } from './pages/system-config'

const BUILTIN_RESOURCES: ResourceProps[] = [
  { name: 'dashboard', list: '/dashboard' },
  { name: 'users', list: '/users' },
  { name: 'roles', list: '/roles' },
  { name: 'menus', list: '/menus' },
  { name: 'audit-logs', list: '/audit-logs' },
  { name: 'apis', list: '/apis' },
  { name: 'login-logs', list: '/login-logs' },
  { name: 'media', list: '/media' },
  { name: 'system-config', list: '/system-config' },
]

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t } = useI18n()
  const location = useLocation()
  const [state, setState] = useState<'loading' | 'ready' | 'login'>('loading')
  useEffect(() => {
    if (!usesCookieSession()) return
    let active = true
    // Keep the mounted layout during route revalidation; initial state still gates entry.
    void sessionFetch('/api/v1/auth/me').then(response => {
      if (!response.ok) { if(active)setState('login'); return }
      if(active)setState('ready')
    }).catch(() => { if(active)setState('login') })
    return () => { active = false }
  }, [location.pathname])
  if (usesCookieSession()) {
    if(state==='loading')return <div role="status" aria-label={t('common.loading')} />
    if(state==='login')return <Navigate to="/login" replace />
    return <>{children}</>
  }
  const token = localStorage.getItem('auth_token')
  if (!token) return <Navigate to="/login" replace />
  return <>{children}</>
}

const HeaderSlot: React.FC<{ render?: () => React.ReactNode }> = ({ render }) => (render ? <>{render()}</> : null)

const buildRoutes = (
  extraRoutes?: React.ReactElement[],
  extraLabels?: Record<string, string>,
  disabled: string[] = [],
  keepAliveExclude: string[] = [],
  home: string = DEFAULT_HOME_PATH,
  layout?: LayoutOptions,
  notifications?: NotifyAppOptions,
): React.ReactElement[] => {
  const labels = extraLabels ?? {}
  const headerSlot = notifications?.renderHeaderSlot ? <HeaderSlot render={notifications.renderHeaderSlot} /> : undefined
  const builtin = [
    <Route key="/login" path="/login" element={<LoginPage />} />,
    <Route key="/mfa-verify" path="/mfa-verify" element={<MFAVerifyPage />} />,
    <Route
      key="protected"
      element={
        <ProtectedRoute>
          <NotifyProvider options={notifications}>
            <RouteLabelsContext.Provider value={labels}>
              <KeepAliveExcludeContext.Provider value={keepAliveExclude}>
                <Layout options={layout} headerSlot={headerSlot} />
              </KeepAliveExcludeContext.Provider>
            </RouteLabelsContext.Provider>
          </NotifyProvider>
        </ProtectedRoute>
      }
    >
      <Route path="/dashboard" element={<DashboardPage />} />
      <Route path="/users" element={<UsersPage />} />
      <Route path="/roles" element={<RolesPage />} />
      <Route path="/menus" element={<MenusPage />} />
      <Route path="/audit-logs" element={<AuditLogsPage />} />
      <Route path="/apis" element={<ApisPage />} />
      <Route path="/login-logs" element={<LoginLogsPage />} />
      {!disabled.includes('media') && <Route path="/media" element={<MediaPage />} />}
      <Route path="/system-config" element={<SystemConfigPage />} />
      {extraRoutes}
    </Route>,
    <Route key="/" path="/" element={<Navigate to={home} replace />} />,
    <Route key="*" path="*" element={<Navigate to={home} replace />} />,
  ]
  return builtin
}

export interface CreateAppOptions {
  extraResources?: ResourceProps[]
  extraRoutes?: React.ReactElement[]
  extraRouteLabels?: Record<string, string>
  sessionMode?: 'bearer' | 'cookie'
  disabledResources?: string[]
  i18n?: I18nOptions
  /** Exact paths whose page unmounts when its tab is left (realtime/polling pages). Other tabs stay mounted. */
  keepAliveExclude?: string[]
  /** Dashboard customisation: extra/hidden widgets, or a whole replacement page. */
  dashboard?: DashboardOptions
  /** Where sign-in lands and which tab stays pinned. Defaults to /dashboard. */
  homePath?: string
  /** Optional minimum width for the main content shell; unset preserves current responsive behavior. */
  layout?: LayoutOptions
  /** Opt-in real-time notification channel (SSE/WS/optional fallback poll) and topbar slot. */
  notifications?: NotifyAppOptions
}

export interface NotifyAppOptions extends NotifyProviderOptions {
  /** Optional node rendered beside GlobalTools in the topbar (<=44px on 390px viewports). */
  renderHeaderSlot?: () => React.ReactNode
}

export interface LayoutOptions {
  /** CSS width or pixel number applied only to the main content shell. */
  contentMinWidth?: number | string
}

export function createApp(opts?: CreateAppOptions): React.FC {
  configureSession(opts?.sessionMode)
  configureI18n(opts?.i18n)
  return function App() {
    const resources = [...BUILTIN_RESOURCES.filter(item => !opts?.disabledResources?.includes(item.name)), ...(opts?.extraResources ?? [])]
    return (
      <BrowserRouter>
        <I18nProvider options={opts?.i18n}>
          <TooltipProvider>
          <ToastProvider>
          <Reauthenticate />
          <LockScreenProvider>
            <HomePathContext.Provider value={opts?.homePath ?? DEFAULT_HOME_PATH}>
            <TabsProvider>
              <DashboardOptionsContext.Provider value={opts?.dashboard}>
              <Refine
                authProvider={authProvider}
                dataProvider={dataProvider}
                routerProvider={routerBindings}
                resources={resources}
                options={{
                  syncWithLocation: false,
                  warnWhenUnsavedChanges: true,
                  disableTelemetry: true,
                }}
              >
                <Routes>
                  {buildRoutes(opts?.extraRoutes, opts?.extraRouteLabels, opts?.disabledResources, opts?.keepAliveExclude, opts?.homePath, opts?.layout, opts?.notifications)}
                </Routes>
              </Refine>
              </DashboardOptionsContext.Provider>
            </TabsProvider>
            </HomePathContext.Provider>
          </LockScreenProvider>
          </ToastProvider>
          </TooltipProvider>
        </I18nProvider>
      </BrowserRouter>
    )
  }
}
