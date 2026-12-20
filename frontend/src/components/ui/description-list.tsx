import React, { useEffect, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { useI18n } from '../../contexts/i18n-context'
import { cn } from '../../lib/utils'

export interface DescriptionListProps {
  columns?: 1 | 2 | 3
  children?: React.ReactNode
  className?: string
}

export interface DescriptionItemProps {
  label: React.ReactNode
  children?: React.ReactNode
  span?: 1 | 2 | 'full'
  emptyText?: React.ReactNode
  copyable?: boolean
  copyValue?: string
  className?: string
}

export const DescriptionList: React.FC<DescriptionListProps> = ({ columns = 2, children, className }) => (
  <dl
    className={cn(
      'grid grid-cols-1 gap-x-4 gap-y-3',
      columns === 2 && 'sm:grid-cols-2',
      columns === 3 && 'sm:grid-cols-2 lg:grid-cols-3',
      className,
    )}
  >
    {children}
  </dl>
)

export const DescriptionItem: React.FC<DescriptionItemProps> = ({
  label,
  children,
  span,
  emptyText = '—',
  copyable,
  copyValue,
  className,
}) => {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | null>(null)
  const mounted = useRef(true)

  useEffect(() => () => {
    mounted.current = false
    if (timer.current !== null) window.clearTimeout(timer.current)
  }, [])

  const isEmpty = children === null || children === undefined || children === ''
  const text = copyValue ?? (typeof children === 'string' || typeof children === 'number' ? String(children) : '')

  const handleCopy = async () => {
    if (!text || !navigator.clipboard) return
    try {
      await navigator.clipboard?.writeText(text)
      if (!mounted.current) return
      setCopied(true)
      if (timer.current !== null) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => {
        if (mounted.current) setCopied(false)
        timer.current = null
      }, 1500)
    } catch {
      // Clipboard access can be denied; keep the previous state.
    }
  }

  const spanClass = span === 'full' ? 'col-span-full' : span === 2 ? 'col-span-1 sm:col-span-2' : undefined

  return (
    <div className={cn('min-w-0', spanClass, className)}>
      <dt className="text-xs font-medium text-gray-500">{label}</dt>
      <dd className="mt-1 flex min-w-0 items-start gap-1.5">
        <div className="min-w-0 flex-1 break-words text-sm text-gray-800">
          {isEmpty ? <span className="text-gray-400">{emptyText}</span> : children}
        </div>
        {copyable && text && (
          <button
            type="button"
            onClick={handleCopy}
            aria-label={copied ? t('common.copied') : t('common.copy')}
            title={copied ? t('common.copied') : t('common.copy')}
            className="inline-flex shrink-0 items-center justify-center rounded p-1 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
          </button>
        )}
      </dd>
    </div>
  )
}
