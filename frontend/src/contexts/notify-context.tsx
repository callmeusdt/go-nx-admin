import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  createNotifyClient,
  type NotifyClient,
  type NotifyFallbackPollOptions,
  type NotifyMessage,
  type NotifyStatus,
  type NotifyTransport,
} from '../lib/notify'
import type { NotifyBellItem } from '../components/ui/notify-bell'

export interface NotifyProviderOptions {
  enabled?: boolean
  transport?: NotifyTransport
  channels?: string[]
  fallbackPoll?: NotifyFallbackPollOptions
  /** Max recent messages kept in client memory. Defaults to 50. */
  maxHistory?: number
}

interface NotifyContextValue {
  enabled: boolean
  status: NotifyStatus
  lastMessage: NotifyMessage | null
  messages: NotifyBellItem[]
  unreadCount: number
  markAllRead: () => void
  clear: () => void
  reconnect: () => void
  subscribeChannel: (channel: string, handler: (msg: NotifyMessage) => void) => () => void
}

const noop = () => {}

const defaultContext: NotifyContextValue = {
  enabled: false,
  status: 'idle',
  lastMessage: null,
  messages: [],
  unreadCount: 0,
  markAllRead: noop,
  clear: noop,
  reconnect: noop,
  subscribeChannel: () => noop,
}

const NotifyContext = createContext<NotifyContextValue>(defaultContext)

function matchChannel(pattern: string, channel: string): boolean {
  if (!pattern || pattern === '*') return true
  if (pattern === channel) return true
  if (pattern.endsWith('.*')) {
    const prefix = pattern.slice(0, -2)
    return channel === prefix || channel.startsWith(`${prefix}.`)
  }
  return false
}

export const NotifyProvider: React.FC<{ options?: NotifyProviderOptions; children: React.ReactNode }> = ({ options, children }) => {
  const enabled = options?.enabled === true
  const transport = options?.transport ?? 'sse'
  const channelsKey = (options?.channels ?? []).join(',')
  const pollEnabled = options?.fallbackPoll?.enabled === true
  const pollInterval = options?.fallbackPoll?.intervalMs
  const pollThreshold = options?.fallbackPoll?.failureThreshold
  const pollProbe = options?.fallbackPoll?.probeIntervalMs
  const maxHistory = Math.max(1, options?.maxHistory ?? 50)

  const [status, setStatus] = useState<NotifyStatus>('idle')
  const [lastMessage, setLastMessage] = useState<NotifyMessage | null>(null)
  const [messages, setMessages] = useState<NotifyBellItem[]>([])

  const clientRef = useRef<NotifyClient | null>(null)
  const listenersRef = useRef(new Map<string, Set<(msg: NotifyMessage) => void>>())
  const localSeqRef = useRef(0)

  useEffect(() => {
    if (!enabled) {
      setStatus('idle')
      return
    }
    const channels = channelsKey ? channelsKey.split(',').filter(Boolean) : undefined
    const client = createNotifyClient({
      transport,
      channels,
      fallbackPoll: pollEnabled
        ? {
            enabled: true,
            intervalMs: pollInterval,
            failureThreshold: pollThreshold,
            probeIntervalMs: pollProbe,
          }
        : undefined,
      onStatusChange: setStatus,
      onMessage: msg => {
        setLastMessage(msg)
        const id = msg.id || `local-${++localSeqRef.current}`
        const item: NotifyBellItem = {
          id,
          channel: msg.channel,
          event: msg.event,
          payload: msg.payload,
          created_at: msg.created_at || new Date().toISOString(),
          read: false,
        }
        setMessages(prev => [item, ...prev.filter(existing => existing.id !== id)].slice(0, maxHistory))
        for (const [pattern, handlers] of listenersRef.current.entries()) {
          if (!matchChannel(pattern, msg.channel)) continue
          for (const fn of handlers) {
            try {
              fn(msg)
            } catch {
              /* isolate subscriber errors */
            }
          }
        }
      },
    })
    clientRef.current = client
    // Replay channels already registered by mounted pages before client start.
    const pendingCleanups: Array<() => void> = []
    for (const channel of listenersRef.current.keys()) {
      pendingCleanups.push(client.subscribe(channel))
    }
    client.start()
    return () => {
      pendingCleanups.forEach(fn => fn())
      client.stop()
      if (clientRef.current === client) clientRef.current = null
    }
  }, [enabled, transport, channelsKey, pollEnabled, pollInterval, pollThreshold, pollProbe, maxHistory])

  const subscribeChannel = useCallback((channel: string, handler: (msg: NotifyMessage) => void) => {
    if (!channel) return noop
    let set = listenersRef.current.get(channel)
    if (!set) {
      set = new Set()
      listenersRef.current.set(channel, set)
    }
    set.add(handler)
    const releaseClient = clientRef.current?.subscribe(channel)
    let released = false
    return () => {
      if (released) return
      released = true
      releaseClient?.()
      const current = listenersRef.current.get(channel)
      if (!current) return
      current.delete(handler)
      if (current.size === 0) listenersRef.current.delete(channel)
    }
  }, [])

  const markAllRead = useCallback(() => {
    setMessages(prev => prev.map(item => (item.read ? item : { ...item, read: true })))
  }, [])

  const clear = useCallback(() => {
    setMessages([])
  }, [])

  const reconnect = useCallback(() => {
    clientRef.current?.reconnect()
  }, [])

  const unreadCount = useMemo(() => messages.reduce((acc, item) => acc + (item.read ? 0 : 1), 0), [messages])

  const value = useMemo<NotifyContextValue>(
    () => ({
      enabled,
      status,
      lastMessage,
      messages,
      unreadCount,
      markAllRead,
      clear,
      reconnect,
      subscribeChannel,
    }),
    [enabled, status, lastMessage, messages, unreadCount, markAllRead, clear, reconnect, subscribeChannel],
  )

  return <NotifyContext.Provider value={value}>{children}</NotifyContext.Provider>
}

export function useNotify() {
  const { enabled, status, lastMessage, messages, unreadCount, markAllRead, clear, reconnect } = useContext(NotifyContext)
  return { enabled, status, lastMessage, messages, unreadCount, markAllRead, clear, reconnect }
}

/**
 * Subscribe to a notification channel on the shared connection.
 * In WebSocket mode, mounting/unmounting dynamically sends subscribe/unsubscribe
 * frames (ref-counted); in SSE mode, messages are filtered locally.
 */
export function useNotifyChannel<T = unknown>(channel: string, handler: (msg: NotifyMessage<T>) => void) {
  const { enabled, subscribeChannel } = useContext(NotifyContext)
  const saved = useRef(handler)
  saved.current = handler

  useEffect(() => {
    if (!enabled || !channel) return
    return subscribeChannel(channel, msg => saved.current(msg as NotifyMessage<T>))
  }, [enabled, channel, subscribeChannel])
}
