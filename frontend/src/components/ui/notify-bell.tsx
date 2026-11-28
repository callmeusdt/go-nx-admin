import React, { useEffect, useState } from 'react'
import { Bell, Volume2, VolumeX } from 'lucide-react'
import { useI18n } from '../../contexts/i18n-context'
import { useOptionalLockScreen } from '../../contexts/lock-screen-context'
import { formatTimestamp } from '../../lib/date-time'
import { cn } from '../../lib/utils'
import { Badge } from './badge'
import { Button } from './button'
import { Popover, PopoverContent, PopoverTrigger } from './popover'

export type NotifyBellStatus = 'idle' | 'connecting' | 'open' | 'polling' | 'closed'

export interface NotifyBellItem {
  id: string
  channel: string
  event?: string
  payload?: unknown
  created_at: string
  read?: boolean
}

export interface NotifyBellProps {
  items: NotifyBellItem[]
  /** Unread counter shown on the bell badge; defaults to counting unread items. */
  unreadCount?: number
  status?: NotifyBellStatus
  muted?: boolean
  onToggleMute?: () => void
  onMarkAllRead?: () => void
  onClear?: () => void
  /** Custom renderer so downstream apps control message display and click navigation. */
  renderItem?: (item: NotifyBellItem, close: () => void) => React.ReactNode
  /** Explicit lock override (useful in standalone tests); defaults to LockScreenContext. */
  locked?: boolean
  className?: string
}

const statusMeta: Record<NotifyBellStatus, { key: string; variant: 'neutral' | 'info' | 'success' | 'warning' }> = {
  idle: { key: 'notify.status_disconnected', variant: 'neutral' },
  connecting: { key: 'notify.status_connecting', variant: 'info' },
  open: { key: 'notify.status_connected', variant: 'success' },
  polling: { key: 'notify.status_polling', variant: 'warning' },
  closed: { key: 'notify.status_disconnected', variant: 'neutral' },
}

/**
 * Compact 36x36px topbar notification bell + popover.
 *
 * Opt-in and decoupled from Layout: downstream apps place it inside `headerSlot`
 * or replace it with their own UI. Forces the popover closed while screen lock is active.
 */
export const NotifyBell: React.FC<NotifyBellProps> = ({
  items,
  unreadCount,
  status,
  muted = false,
  onToggleMute,
  onMarkAllRead,
  onClear,
  renderItem,
  locked,
  className,
}) => {
  const { t, locale } = useI18n()
  const lockCtx = useOptionalLockScreen()
  const isLocked = locked ?? lockCtx?.isLocked ?? false
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (isLocked && open) setOpen(false)
  }, [isLocked, open])

  const unread = unreadCount ?? items.filter(item => !item.read).length
  const badgeText = unread > 99 ? '99+' : String(unread)
  const triggerLabel = unread > 0
    ? `${t('notify.bell_label')} (${t('notify.unread_badge').replace('{count}', badgeText)})`
    : t('notify.bell_label')

  const statusInfo = status ? statusMeta[status] : null

  return (
    <Popover open={!isLocked && open} onOpenChange={next => { if (!isLocked) setOpen(next) }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={triggerLabel}
          title={t('notify.bell_label')}
          className={cn(
            'relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
            className,
          )}
        >
          <Bell aria-hidden className="h-4 w-4" />
          {unread > 0 && (
            <span
              aria-hidden
              className="absolute -top-0.5 -end-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-medium leading-none text-white"
            >
              {badgeText}
            </span>
          )}
        </button>
      </PopoverTrigger>
      {!isLocked && (
        <PopoverContent
          align="end"
          collisionPadding={8}
          className="z-50 w-80 max-w-[calc(100vw-16px)] p-0"
        >
          <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-sm font-medium text-gray-800">{t('notify.title')}</span>
              {statusInfo && (
                <Badge variant={statusInfo.variant} shape="pill" className="text-[11px]">
                  {t(statusInfo.key)}
                </Badge>
              )}
            </div>
            {onToggleMute && (
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={t(muted ? 'notify.unmute' : 'notify.mute')}
                title={t(muted ? 'notify.unmute' : 'notify.mute')}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-gray-500 hover:bg-gray-100 hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                {muted ? <VolumeX aria-hidden className="h-4 w-4" /> : <Volume2 aria-hidden className="h-4 w-4" />}
              </button>
            )}
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-gray-100">
            {items.length === 0 ? (
              <div className="px-3 py-8 text-center text-sm text-gray-400">{t('notify.empty')}</div>
            ) : (
              items.map(item => (
                <div
                  key={item.id}
                  className={cn('px-3 py-2.5 text-sm', !item.read && 'bg-blue-50/40')}
                >
                  {renderItem ? renderItem(item, () => setOpen(false)) : (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-gray-800">
                          {item.event ? `${item.channel} · ${item.event}` : item.channel}
                        </span>
                        <span className="shrink-0 text-[11px] text-gray-400">
                          {formatTimestamp(item.created_at, locale)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {(onMarkAllRead || onClear) && items.length > 0 && (
            <div className="flex items-center justify-between gap-2 border-t border-gray-100 px-3 py-2">
              {onMarkAllRead ? (
                <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={onMarkAllRead}>
                  {t('notify.mark_all_read')}
                </Button>
              ) : <span />}
              {onClear && (
                <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs text-gray-500" onClick={onClear}>
                  {t('notify.clear')}
                </Button>
              )}
            </div>
          )}
        </PopoverContent>
      )}
    </Popover>
  )
}
