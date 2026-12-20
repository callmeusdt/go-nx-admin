import React, { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useI18n } from '../../contexts/i18n-context'
import { useMyPermissionsState } from '../../dashboard/permissions'
import { useTabActive } from '../layout/keep-alive'
import { Alert } from './alert'
import { PageEmbeddedContext, PageHeader } from './page-header'
import { Spinner } from './spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from './tabs'
import { cn } from '../../lib/utils'

export interface TabbedPageItem {
  key: string
  label: React.ReactNode
  permission?: string
  render: () => React.ReactNode
  keepMounted?: boolean
}

export interface TabbedPageProps {
  title?: React.ReactNode
  actions?: React.ReactNode
  primaryActions?: React.ReactNode
  secondaryActions?: React.ReactNode
  tabs: TabbedPageItem[]
  /** URL query param key synced while KeepAlive tab is active; pass false to disable URL sync. Defaults to 'tab'. */
  paramName?: string | false
  defaultTab?: string
  value?: string
  onValueChange?: (key: string) => void
  /** Wrap tab content in PageEmbeddedContext so nested PageHeader hides duplicate h2. Defaults to true. */
  embedChildren?: boolean
  /** Hide the single-button tab bar when only one tab is visible. Defaults to true. */
  hideSingleTabBar?: boolean
  emptyPermissionMessage?: React.ReactNode
  className?: string
}

interface TabbedPageContentProps extends TabbedPageProps {
  visibleTabs: TabbedPageItem[]
}

const TabbedPageContent: React.FC<TabbedPageContentProps> = ({
  title,
  actions,
  primaryActions,
  secondaryActions,
  paramName = 'tab',
  defaultTab,
  value,
  onValueChange,
  embedChildren = true,
  hideSingleTabBar = true,
  emptyPermissionMessage,
  className,
  visibleTabs,
}) => {
  const { t } = useI18n()
  const pageActive = useTabActive()
  const [searchParams, setSearchParams] = useSearchParams()
  const visibleKeys = useMemo(() => new Set(visibleTabs.map(tab => tab.key)), [visibleTabs])
  const fallbackKey = visibleTabs[0]?.key ?? ''
  const [selectedKey, setSelectedKey] = useState<string>(() => {
    if (pageActive && paramName !== false) {
      const urlTab = searchParams.get(paramName)
      if (urlTab && visibleKeys.has(urlTab)) return urlTab
    }
    if (defaultTab && visibleKeys.has(defaultTab)) return defaultTab
    return visibleTabs[0]?.key ?? ''
  })

  useEffect(() => {
    if (!visibleKeys.has(selectedKey)) setSelectedKey(visibleTabs[0]?.key ?? '')
  }, [visibleKeys, selectedKey, visibleTabs])

  useEffect(() => {
    if (!pageActive || paramName === false) return
    const urlTab = searchParams.get(paramName)
    if (urlTab !== null && visibleKeys.has(urlTab)) {
      if (value === undefined && selectedKey !== urlTab) setSelectedKey(urlTab)
      return
    }
    if (urlTab !== null && fallbackKey) {
      const next = new URLSearchParams(searchParams)
      next.set(paramName, fallbackKey)
      setSearchParams(next, { replace: true })
    }
  }, [pageActive, paramName, searchParams, setSearchParams, visibleKeys, selectedKey, value, fallbackKey])

  const currentKey = value ?? selectedKey

  const handleValueChange = (nextKey: string) => {
    if (!visibleKeys.has(nextKey)) return
    if (value === undefined) setSelectedKey(nextKey)
    onValueChange?.(nextKey)
    if (pageActive && paramName !== false) {
      const next = new URLSearchParams(searchParams)
      next.set(paramName, nextKey)
      setSearchParams(next, { replace: true })
    }
  }

  const renderTabContent = (tab: TabbedPageItem) => {
    const content = tab.render()
    return embedChildren
      ? <PageEmbeddedContext.Provider value={true}>{content}</PageEmbeddedContext.Provider>
      : content
  }

  const hasHeader = Boolean(title || actions || primaryActions || secondaryActions)

  return (
    <div className={cn('space-y-3', className)}>
      {hasHeader && (
        <PageHeader
          title={title ?? ''}
          actions={actions}
          primaryActions={primaryActions}
          secondaryActions={secondaryActions}
        />
      )}
      {visibleTabs.length === 0 && (
        <Alert>{emptyPermissionMessage ?? t('ui.no_permission')}</Alert>
      )}
      {visibleTabs.length === 1 && hideSingleTabBar && renderTabContent(visibleTabs[0])}
      {visibleTabs.length > 1 || (visibleTabs.length === 1 && !hideSingleTabBar) ? (
        <Tabs value={currentKey} onValueChange={handleValueChange}>
          <TabsList>
            {visibleTabs.map(tab => (
              <TabsTrigger key={tab.key} value={tab.key}>{tab.label}</TabsTrigger>
            ))}
          </TabsList>
          {visibleTabs.map(tab => {
            const active = currentKey === tab.key
            return (
              <TabsContent
                key={tab.key}
                value={tab.key}
                forceMount={tab.keepMounted ? true : undefined}
                hidden={!active}
                className="mt-3 focus-visible:outline-none"
              >
                {active || tab.keepMounted ? renderTabContent(tab) : null}
              </TabsContent>
            )
          })}
        </Tabs>
      ) : null}
    </div>
  )
}

const PermissionGatedTabbedPage: React.FC<TabbedPageProps> = (props) => {
  const { granted, loaded } = useMyPermissionsState()
  const { t } = useI18n()
  if (!loaded) {
    return (
      <div className="flex justify-center py-8">
        <Spinner label={t('common.loading')} className="py-0" />
      </div>
    )
  }
  const visibleTabs = props.tabs.filter(tab => !tab.permission || granted === 'all' || granted.has(tab.permission))
  return <TabbedPageContent {...props} visibleTabs={visibleTabs} />
}

export const TabbedPage: React.FC<TabbedPageProps> = (props) => {
  const needsPermissions = props.tabs.some(tab => Boolean(tab.permission))
  if (!needsPermissions) return <TabbedPageContent {...props} visibleTabs={props.tabs} />
  return <PermissionGatedTabbedPage {...props} />
}
