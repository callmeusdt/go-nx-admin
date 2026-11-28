import React, { useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nProvider } from '../src/contexts/i18n-context'
import { TooltipProvider } from '../src/components/ui/tooltip'
import { GlobalTools } from '../src/components/layout/global-tools'
import { NotifyBell, type NotifyBellItem } from '../src/components/ui/notify-bell'
import { createNotifySound } from '../src/lib/notify-sound'
import '../src/index.css'

const initialItems: NotifyBellItem[] = [
  { id: '1', channel: 'orders.pending', event: 'created', payload: { count: 3 }, created_at: '2026-11-29T00:00:00Z', read: false },
  { id: '2', channel: 'risk.alert', event: 'high', payload: { level: 'high' }, created_at: '2026-11-29T00:01:00Z', read: false },
]

const Fixture: React.FC = () => {
  const sound = useMemo(() => createNotifySound({ storageKey: 'nx-notify-qa-muted', cooldownMs: 0 }), [])
  const [items, setItems] = useState<NotifyBellItem[]>(initialItems)
  const [muted, setMuted] = useState(() => sound.isMuted())
  const [locked, setLocked] = useState(false)
  const [rtl, setRtl] = useState(false)
  const [playResult, setPlayResult] = useState('idle')

  const toggleMute = () => setMuted(sound.toggleMuted())
  const triggerSound = async () => {
    const ok = await sound.play()
    setPlayResult(ok ? 'played' : 'suppressed')
  }

  return (
    <I18nProvider options={{ defaultLocale: 'en-US' }}>
      <TooltipProvider>
        <div dir={rtl ? 'rtl' : 'ltr'} className="flex h-screen bg-gray-100">
          <aside className="w-16 md:w-56 bg-slate-900 text-white shrink-0" aria-label="Sidebar" />
          <div className="flex-1 flex flex-col min-w-0">
            <header className="h-14 bg-white border-b border-gray-200 flex items-center gap-2 px-3 shrink-0">
              <button type="button" className="shrink-0 p-1.5 rounded text-gray-500" aria-label="Toggle">≡</button>
              <div data-testid="tab-bar" className="flex-1 min-w-0 overflow-x-auto whitespace-nowrap text-sm text-blue-600">
                Dashboard
              </div>
              <div className="ml-auto shrink-0 flex items-center gap-2">
                <NotifyBell
                  items={items}
                  status="open"
                  muted={muted}
                  locked={locked}
                  onToggleMute={toggleMute}
                  onMarkAllRead={() => setItems(prev => prev.map(item => ({ ...item, read: true })))}
                  onClear={() => setItems([])}
                />
                <GlobalTools />
                <button type="button" className="flex shrink-0 items-center gap-2 px-2 sm:px-3 py-1.5 rounded-lg" aria-label="admin">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-blue-500 text-white text-sm">A</span>
                  <span className="hidden sm:block max-w-40 truncate text-sm text-gray-700">admin</span>
                </button>
              </div>
            </header>
            <main className="p-4 space-x-2">
              <button type="button" data-testid="toggle-lock" onClick={() => setLocked(v => !v)}>Toggle Lock</button>
              <button type="button" data-testid="toggle-rtl" onClick={() => setRtl(v => !v)}>Toggle RTL</button>
              <button type="button" data-testid="play-sound" onClick={() => void triggerSound()}>Play Sound</button>
              <span data-testid="play-result">{playResult}</span>
            </main>
          </div>
        </div>
      </TooltipProvider>
    </I18nProvider>
  )
}

localStorage.clear()
createRoot(document.getElementById('root')!).render(<Fixture />)
