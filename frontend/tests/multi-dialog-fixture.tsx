import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nProvider } from '../src/contexts/i18n-context'
import { TooltipProvider } from '../src/components/ui/tooltip'
import { Button } from '../src/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../src/components/ui/dialog'
import { ConfirmDialog } from '../src/components/ui/confirm-dialog'
import { Select } from '../src/components/ui/select'
import '../src/index.css'

const Fixture: React.FC = () => {
  const [open1, setOpen1] = useState(false)
  const [open2, setOpen2] = useState(false)
  const [open3, setOpen3] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [draft, setDraft] = useState('initial')
  const [choice, setChoice] = useState('alpha')
  const [confirmed, setConfirmed] = useState(0)
  const [rtl, setRtl] = useState(false)

  return (
    <I18nProvider options={{ defaultLocale: 'en-US' }}>
      <TooltipProvider>
        <main dir={rtl ? 'rtl' : 'ltr'} className="p-4 space-y-3">
          <div className="flex gap-2">
            <Button data-testid="open-1" onClick={() => setOpen1(true)}>Open Dialog 1</Button>
            <Button data-testid="toggle-rtl" variant="outline" onClick={() => setRtl(v => !v)}>Toggle RTL</Button>
            <span data-testid="confirmed-count">{confirmed}</span>
          </div>

          {/* Intentionally declared BEFORE Dialog 1 in JSX to prove z-index follows open order, not DOM order. */}
          <Dialog open={open3} onOpenChange={setOpen3}>
            <DialogContent data-testid="dialog-3" className="max-w-sm">
              <DialogHeader><DialogTitle>Dialog Layer 3</DialogTitle></DialogHeader>
              <div className="space-y-3">
                <Select
                  aria-label="Layer 3 select"
                  value={choice}
                  onValueChange={setChoice}
                  options={[
                    { value: 'alpha', label: 'Alpha Option' },
                    { value: 'beta', label: 'Beta Option' },
                  ]}
                />
                <div data-testid="layer3-choice">{choice}</div>
                <Button data-testid="open-confirm" onClick={() => setConfirmOpen(true)}>Open Confirm</Button>
              </div>
            </DialogContent>
          </Dialog>

          <Dialog open={open1} onOpenChange={setOpen1}>
            <DialogContent data-testid="dialog-1" className="max-w-lg">
              <DialogHeader><DialogTitle>Dialog Layer 1</DialogTitle></DialogHeader>
              <div className="space-y-3">
                <input
                  data-testid="layer1-input"
                  value={draft}
                  onChange={e => setDraft(e.target.value)}
                  className="w-full rounded border px-3 py-2 text-sm"
                />
                <Button data-testid="open-2" onClick={() => setOpen2(true)}>Open Dialog 2</Button>
              </div>

              {/* Nested JSX dialog inside Dialog 1 */}
              <Dialog open={open2} onOpenChange={setOpen2}>
                <DialogContent data-testid="dialog-2" className="max-w-md">
                  <DialogHeader><DialogTitle>Dialog Layer 2</DialogTitle></DialogHeader>
                  <div className="space-y-3">
                    <p className="text-sm text-gray-600">Nested layer 2 content</p>
                    <Button data-testid="open-3" onClick={() => setOpen3(true)}>Open Dialog 3</Button>
                  </div>
                </DialogContent>
              </Dialog>
            </DialogContent>
          </Dialog>

          <ConfirmDialog
            open={confirmOpen}
            onOpenChange={setConfirmOpen}
            title="Layer 4 Confirm"
            description="Confirm action on top of layer 3"
            confirmLabel="Yes Confirm"
            onConfirm={() => { setConfirmed(c => c + 1); setConfirmOpen(false) }}
          />
        </main>
      </TooltipProvider>
    </I18nProvider>
  )
}

localStorage.clear()
createRoot(document.getElementById('root')!).render(<Fixture />)
