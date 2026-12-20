import React from 'react'
import { MoreHorizontal } from 'lucide-react'
import { useI18n } from '../../contexts/i18n-context'
import { cn } from '../../lib/utils'
import { Button } from './button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './dropdown-menu'
import { IconButton, type IconButtonProps } from './icon-button'

export interface RowActionItem {
  key: string
  label: string
  icon?: React.ReactNode
  onClick: () => void
  disabled?: boolean
  destructive?: boolean
  tone?: IconButtonProps['tone']
  title?: string
  hidden?: boolean
}

export interface RowActionsProps {
  actions: RowActionItem[]
  maxInline?: number
  variant?: 'icon' | 'button'
  className?: string
}

export const RowActions: React.FC<RowActionsProps> = ({ actions, maxInline = 2, variant = 'icon', className }) => {
  const { t } = useI18n()
  const visible = actions.filter(action => !action.hidden)
  if (visible.length === 0) return null
  const limit = Math.max(0, maxInline)
  const inline = visible.slice(0, limit)
  const overflow = visible.slice(limit)

  return (
    <div className={cn('inline-flex items-center gap-1 whitespace-nowrap shrink-0', className)}>
      {inline.map(action => variant === 'icon' && action.icon ? (
        <IconButton
          key={action.key}
          label={action.title ?? action.label}
          tone={action.tone ?? (action.destructive ? 'danger' : 'default')}
          disabled={action.disabled}
          onClick={action.onClick}
        >
          {action.icon}
        </IconButton>
      ) : (
        <Button
          key={action.key}
          type="button"
          variant="ghost"
          size="sm"
          disabled={action.disabled}
          onClick={action.onClick}
          title={action.title ?? action.label}
          className={cn('h-7 gap-1 px-2 text-xs', action.destructive && 'text-red-600 hover:bg-red-50 hover:text-red-700')}
        >
          {action.icon}
          {action.label}
        </Button>
      ))}
      {overflow.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={t('table.more_actions')}
              title={t('table.more_actions')}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-gray-500 hover:bg-gray-100 hover:text-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {overflow.map(action => (
              <DropdownMenuItem
                key={action.key}
                disabled={action.disabled}
                onSelect={event => {
                  if (action.disabled) {
                    event.preventDefault()
                    return
                  }
                  action.onClick()
                }}
                className={cn('gap-2', action.destructive && 'text-red-600 focus:bg-red-50 focus:text-red-700')}
              >
                {action.icon}
                <span>{action.label}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
}
