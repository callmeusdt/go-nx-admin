import { sessionFetch, usesCookieSession } from './session'

export type NotifyTransport = 'sse' | 'ws'
export type NotifyStatus = 'idle' | 'connecting' | 'open' | 'polling' | 'closed'

export interface NotifyMessage<T = unknown> {
  id?: string
  channel: string
  event?: string
  payload?: T
  created_at: string
}

export interface NotifyFallbackPollOptions {
  /** Disabled by default; only use under restrictive proxies where SSE/WS cannot work. */
  enabled?: boolean
  /** Poll interval in ms. Clamped to >= 30000. Defaults to 30000. */
  intervalMs?: number
  /** Consecutive stream failures before entering poll fallback. Defaults to 3. */
  failureThreshold?: number
  /** Probe interval to attempt recovering the long-lived stream. Defaults to 120000. */
  probeIntervalMs?: number
}

export interface NotifyClientOptions {
  transport?: NotifyTransport
  channels?: string[]
  fallbackPoll?: NotifyFallbackPollOptions
  onMessage: (msg: NotifyMessage) => void
  onStatusChange?: (status: NotifyStatus) => void
  onAuthError?: (status: 401 | 403) => void
}

export interface NotifyClient {
  start: () => void
  stop: () => void
  reconnect: () => void
  /** Dynamically subscribe a channel (ref-counted); returns unsubscribe cleanup. */
  subscribe: (channel: string) => () => void
  getStatus: () => NotifyStatus
}

export interface RawSSEEvent {
  id?: string
  event?: string
  data: string
}

const BACKOFF_BASE = [1000, 2000, 5000, 15000, 30000]

/**
 * Parses one SSE chunk. Splits frames on blank lines (accepting CRLF and LF),
 * skips comment lines and returns the trailing incomplete remainder.
 */
export function parseSSEChunk(buffer: string, onEvent: (ev: RawSSEEvent) => void): string {
  // Normalize CRLF without splitting a trailing '\r' that may precede '\n' in the next chunk.
  const trailingCR = buffer.endsWith('\r')
  const body = trailingCR ? buffer.slice(0, -1) : buffer
  const normalized = body.replace(/\r\n/g, '\n')
  const frames = normalized.split('\n\n')
  const remainder = (frames.pop() ?? '') + (trailingCR ? '\r' : '')

  for (const frame of frames) {
    let id: string | undefined
    let event: string | undefined
    const dataLines: string[] = []
    for (const line of frame.split('\n')) {
      if (line === '' || line.startsWith(':')) continue
      const colon = line.indexOf(':')
      const field = colon === -1 ? line : line.slice(0, colon)
      let value = colon === -1 ? '' : line.slice(colon + 1)
      if (value.startsWith(' ')) value = value.slice(1)
      if (field === 'id') id = value
      else if (field === 'event') event = value
      else if (field === 'data') dataLines.push(value)
    }
    if (id === undefined && event === undefined && dataLines.length === 0) continue
    const parsed: RawSSEEvent = { data: dataLines.join('\n') }
    if (id !== undefined) parsed.id = id
    if (event !== undefined) parsed.event = event
    onEvent(parsed)
  }

  return remainder
}

export function createNotifyClient(opts: NotifyClientOptions): NotifyClient {
  const transport = opts.transport ?? 'sse'
  const baseChannels = new Set((opts.channels ?? []).filter(Boolean))
  const dynCounts = new Map<string, number>()

  let status: NotifyStatus = 'idle'
  let running = false
  let failures = 0
  let lastEventId: string | undefined
  // Bumped on every teardown so stale async continuations bail out.
  let generation = 0

  let aborter: AbortController | null = null
  let socket: WebSocket | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  let pollTimer: ReturnType<typeof setTimeout> | null = null
  let probeTimer: ReturnType<typeof setTimeout> | null = null
  let visibilityBound = false

  const setStatus = (next: NotifyStatus) => {
    if (status === next) return
    status = next
    opts.onStatusChange?.(next)
  }

  const activeChannels = (): string[] => {
    const channels = new Set(baseChannels)
    for (const channel of dynCounts.keys()) channels.add(channel)
    return [...channels]
  }

  const clearReconnect = () => {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
  }
  const clearPoll = () => {
    if (pollTimer !== null) {
      clearTimeout(pollTimer)
      pollTimer = null
    }
  }
  const clearProbe = () => {
    if (probeTimer !== null) {
      clearTimeout(probeTimer)
      probeTimer = null
    }
  }

  const abortStream = () => {
    if (!aborter) return
    aborter.abort()
    aborter = null
  }

  const closeSocket = () => {
    const current = socket
    socket = null
    if (!current) return
    current.onopen = null
    current.onmessage = null
    current.onclose = null
    current.onerror = null
    try {
      current.close()
    } catch {
      /* already closing */
    }
  }

  const onVisibilityChange = () => {
    if (typeof document === 'undefined') return
    if (document.hidden) return
    if (!running || status !== 'polling') return
    clearPoll()
    void pollOnce()
    schedulePoll()
  }

  const bindVisibility = () => {
    if (visibilityBound || typeof document === 'undefined') return
    document.addEventListener('visibilitychange', onVisibilityChange)
    visibilityBound = true
  }

  const unbindVisibility = () => {
    if (!visibilityBound || typeof document === 'undefined') return
    document.removeEventListener('visibilitychange', onVisibilityChange)
    visibilityBound = false
  }

  const stopPolling = () => {
    clearPoll()
    clearProbe()
    unbindVisibility()
  }

  const teardown = () => {
    generation += 1
    clearReconnect()
    stopPolling()
    abortStream()
    closeSocket()
  }

  const stopWithAuthError = (code: 401 | 403) => {
    running = false
    teardown()
    setStatus('closed')
    opts.onAuthError?.(code)
  }

  const pollOnce = async (): Promise<void> => {
    if (!running || status !== 'polling') return
    if (typeof document !== 'undefined' && document.hidden) return
    const gen = generation
    const params = new URLSearchParams()
    if (lastEventId) params.set('since', lastEventId)
    const channels = activeChannels()
    if (channels.length) params.set('channels', channels.join(','))
    const query = params.toString()
    const path = `/api/v1/notifications/poll${query ? `?${query}` : ''}`
    try {
      const res = await sessionFetch(path, { method: 'GET', headers: { Accept: 'application/json' } })
      if (!running || gen !== generation) return
      if (res.status === 401 || res.status === 403) {
        stopWithAuthError(res.status)
        return
      }
      if (!res.ok) return
      const body = (await res.json()) as { data?: NotifyMessage[]; last_id?: string }
      if (!running || gen !== generation) return
      for (const msg of body.data ?? []) {
        if (msg.id) lastEventId = msg.id
        opts.onMessage(msg)
      }
      if (body.last_id) lastEventId = body.last_id
    } catch {
      /* transient; the next scheduled poll retries */
    }
  }

  const schedulePoll = () => {
    clearPoll()
    const interval = Math.max(30000, opts.fallbackPoll?.intervalMs ?? 30000)
    pollTimer = setTimeout(() => {
      pollTimer = null
      if (!running || status !== 'polling') return
      void pollOnce().then(() => {
        if (running && status === 'polling') schedulePoll()
      })
    }, interval)
  }

  const scheduleProbe = () => {
    clearProbe()
    const probeInterval = Math.max(60000, opts.fallbackPoll?.probeIntervalMs ?? 120000)
    probeTimer = setTimeout(() => {
      probeTimer = null
      if (!running || status !== 'polling') return
      clearPoll()
      setStatus('connecting')
      connect()
    }, probeInterval)
  }

  const enterPolling = () => {
    if (!running) return
    clearReconnect()
    clearPoll()
    clearProbe()
    setStatus('polling')
    bindVisibility()
    void pollOnce()
    schedulePoll()
    scheduleProbe()
  }

  const scheduleReconnect = () => {
    clearReconnect()
    if (!running) return
    const index = Math.min(Math.max(failures - 1, 0), BACKOFF_BASE.length - 1)
    const delay = BACKOFF_BASE[index] * (0.8 + Math.random() * 0.4)
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      connect()
    }, delay)
  }

  const onStreamFailure = (gen: number) => {
    if (!running || gen !== generation) return
    abortStream()
    failures += 1
    const fallback = opts.fallbackPoll
    if (fallback?.enabled === true && failures >= (fallback.failureThreshold ?? 3)) {
      enterPolling()
      return
    }
    setStatus('connecting')
    scheduleReconnect()
  }

  const connectSSE = async () => {
    const gen = ++generation
    setStatus('connecting')
    const controller = new AbortController()
    aborter = controller
    const channels = activeChannels()
    const params = new URLSearchParams()
    if (channels.length) params.set('channels', channels.join(','))
    const query = params.toString()
    const path = `/api/v1/notifications/stream${query ? `?${query}` : ''}`
    const headers: Record<string, string> = { Accept: 'text/event-stream' }
    if (lastEventId) headers['Last-Event-ID'] = lastEventId
    try {
      const res = await sessionFetch(path, { method: 'GET', headers, signal: controller.signal })
      if (!running || gen !== generation) return
      if (res.status === 401 || res.status === 403) {
        stopWithAuthError(res.status)
        return
      }
      if (!res.ok || !res.body) {
        onStreamFailure(gen)
        return
      }
      setStatus('open')
      failures = 0
      stopPolling()
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      while (running && gen === generation) {
        const { done, value } = await reader.read()
        if (done) break
        if (!running || gen !== generation) return
        buffer += decoder.decode(value, { stream: true })
        buffer = parseSSEChunk(buffer, ev => {
          if (!running || gen !== generation) return
          if (ev.id) lastEventId = ev.id
          if (!ev.data) return
          let msg: NotifyMessage
          try {
            msg = JSON.parse(ev.data) as NotifyMessage
          } catch {
            return
          }
          if (!msg || typeof msg !== 'object') return
          lastEventId = ev.id || msg.id || lastEventId
          opts.onMessage(msg)
        })
      }
      if (running && gen === generation) onStreamFailure(gen)
    } catch {
      if (!running || gen !== generation) return
      onStreamFailure(gen)
    }
  }

  const connectWS = async () => {
    const gen = ++generation
    setStatus('connecting')
    try {
      let ticket = ''
      if (!usesCookieSession()) {
        const res = await sessionFetch('/api/v1/notifications/ticket', { method: 'POST' })
        if (!running || gen !== generation) return
        if (res.status === 401 || res.status === 403) {
          stopWithAuthError(res.status)
          return
        }
        if (!res.ok) {
          onStreamFailure(gen)
          return
        }
        const data = (await res.json().catch(() => ({}))) as { ticket?: string }
        if (!running || gen !== generation) return
        ticket = data.ticket ?? ''
        if (!ticket) {
          onStreamFailure(gen)
          return
        }
      }
      const wsProto = location.protocol === 'https:' ? 'wss:' : 'ws:'
      const params = new URLSearchParams()
      if (ticket) params.set('ticket', ticket)
      const channels = activeChannels()
      if (channels.length) params.set('channels', channels.join(','))
      if (lastEventId) params.set('last_event_id', lastEventId)
      const query = params.toString()
      const url = `${wsProto}//${location.host}/api/v1/notifications/ws${query ? `?${query}` : ''}`
      const current = new WebSocket(url)
      socket = current

      current.onopen = () => {
        if (!running || gen !== generation) {
          try {
            current.close()
          } catch {
            /* noop */
          }
          return
        }
        failures = 0
        setStatus('open')
        stopPolling()
        const dynamic = [...dynCounts.keys()]
        if (dynamic.length) current.send(JSON.stringify({ op: 'subscribe', channels: dynamic }))
      }

      current.onmessage = ev => {
        if (!running || gen !== generation) return
        let data: unknown
        try {
          data = JSON.parse(typeof ev.data === 'string' ? ev.data : '')
        } catch {
          return
        }
        if (!data || typeof data !== 'object') return
        const control = data as { type?: string; status?: number }
        if (control.type === 'auth_error') {
          if (control.status === 401 || control.status === 403) stopWithAuthError(control.status)
          return
        }
        const msg = data as NotifyMessage
        if (typeof msg.channel !== 'string') return
        if (msg.id) lastEventId = msg.id
        opts.onMessage(msg)
      }

      current.onclose = ev => {
        if (socket === current) socket = null
        if (!running || gen !== generation) return
        if (ev.code === 4401 || ev.code === 4403) {
          stopWithAuthError(ev.code === 4401 ? 401 : 403)
          return
        }
        onStreamFailure(gen)
      }

      current.onerror = () => {
        /* onclose drives reconnect */
      }
    } catch {
      if (!running || gen !== generation) return
      onStreamFailure(gen)
    }
  }

  const connect = () => {
    if (!running) return
    clearReconnect()
    if (transport === 'ws') void connectWS()
    else void connectSSE()
  }

  const start = () => {
    if (running) return
    running = true
    failures = 0
    connect()
  }

  const stop = () => {
    running = false
    teardown()
    setStatus('closed')
  }

  const reconnect = () => {
    if (!running) return
    failures = 0
    teardown()
    setStatus('connecting')
    connect()
  }

  const subscribe = (channel: string): (() => void) => {
    if (!channel) return () => {}
    const count = dynCounts.get(channel) ?? 0
    dynCounts.set(channel, count + 1)
    if (count === 0 && transport === 'ws' && socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ op: 'subscribe', channels: [channel] }))
    }
    let released = false
    return () => {
      if (released) return
      released = true
      const current = dynCounts.get(channel) ?? 0
      if (current <= 1) {
        dynCounts.delete(channel)
        if (!baseChannels.has(channel) && transport === 'ws' && socket && socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ op: 'unsubscribe', channels: [channel] }))
        }
        return
      }
      dynCounts.set(channel, current - 1)
    }
  }

  const getStatus = (): NotifyStatus => status

  return { start, stop, reconnect, subscribe, getStatus }
}
