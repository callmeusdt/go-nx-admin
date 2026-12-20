/** Format an API timestamp in the browser timezone unless an IANA timezone is supplied. */
export function formatTimestamp(value: string, locale: string, timeZone?: string): string {
  return new Date(value).toLocaleString(locale, timeZone ? { timeZone } : undefined)
}

/** Format an API timestamp as a date, preserving the existing locale format. */
export function formatTimestampDate(value: string, locale: string, timeZone?: string): string {
  return new Date(value).toLocaleDateString(locale, timeZone ? { timeZone } : undefined)
}

export interface DateFormatOptions {
  timeZone?: string
  fallback?: string
}

function toValidDate(value: string | number | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function formatDateTimeParts(
  value: string | number | Date | null | undefined,
  withTime: boolean,
  options?: DateFormatOptions,
): string {
  const fallback = options?.fallback ?? '—'
  const date = toValidDate(value)
  if (!date) return fallback
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      ...(withTime ? { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' as const } : {}),
      ...(options?.timeZone ? { timeZone: options.timeZone } : {}),
    })
    const parts = formatter.formatToParts(date)
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value ?? ''
    const day = `${part('year')}/${part('month')}/${part('day')}`
    return withTime ? `${day} ${part('hour')}:${part('minute')}:${part('second')}` : day
  } catch {
    return fallback
  }
}

/** Stable YYYY/MM/DD HH:mm:ss formatter independent of locale; invalid values return the fallback. */
export function formatDateTime(value: string | number | Date | null | undefined, options?: DateFormatOptions): string {
  return formatDateTimeParts(value, true, options)
}

/** Stable YYYY/MM/DD formatter independent of locale; invalid values return the fallback. */
export function formatDate(value: string | number | Date | null | undefined, options?: DateFormatOptions): string {
  return formatDateTimeParts(value, false, options)
}
