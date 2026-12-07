import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nProvider } from '../src/contexts/i18n-context'
import { TooltipProvider } from '../src/components/ui/tooltip'
import { Button } from '../src/components/ui/button'
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../src/components/ui/dialog'
import {
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from '../src/components/ui/drawer'
import {
  SimpleTable,
  SimpleTableCell,
  SimpleTableHead,
  SimpleTableHeadCell,
  SimpleTableRow,
} from '../src/components/ui/table'
import { Select } from '../src/components/ui/select'
import '../src/index.css'

const rows = Array.from({ length: 60 }, (_, idx) => idx + 1)
const cols = Array.from({ length: 12 }, (_, idx) => `Column_${idx + 1}`)

const Fixture: React.FC = () => {
  const [largeOpen, setLargeOpen] = useState(false)
  const [legacyOpen, setLegacyOpen] = useState(false)
  const [bothOpen, setBothOpen] = useState(false)
  const [splitOpen, setSplitOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [nestedDialogOpen, setNestedDialogOpen] = useState(false)
  const [choice, setChoice] = useState('opt-a')
  const [rtl, setRtl] = useState(false)

  return (
    <I18nProvider options={{ defaultLocale: 'en-US' }}>
      <TooltipProvider>
        <main dir={rtl ? 'rtl' : 'ltr'} className="p-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button data-testid="open-large" onClick={() => setLargeOpen(true)}>Open Large Dialog</Button>
            <Button data-testid="open-legacy" variant="outline" onClick={() => setLegacyOpen(true)}>Open Legacy Dialog</Button>
            <Button data-testid="open-both" variant="outline" onClick={() => setBothOpen(true)}>Open Both-Axis Dialog</Button>
            <Button data-testid="open-split" variant="outline" onClick={() => setSplitOpen(true)}>Open Split View Dialog</Button>
            <Button data-testid="open-drawer" variant="outline" onClick={() => setDrawerOpen(true)}>Open Large Drawer</Button>
            <Button data-testid="toggle-rtl" variant="outline" onClick={() => setRtl(v => !v)}>Toggle RTL</Button>
          </div>

          {/* 1. Large tall + wide table dialog with maximize */}
          <Dialog open={largeOpen} onOpenChange={setLargeOpen}>
            <DialogContent data-testid="large-dialog" size="xl" maximizable>
              <DialogHeader>
                <DialogTitle>VeryLongUnbrokenTitleToken_0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_LargeContentView</DialogTitle>
                <DialogDescription>Header and footer must remain pinned while body scrolls vertically and wide tables scroll locally.</DialogDescription>
              </DialogHeader>
              <DialogBody data-testid="large-body" className="space-y-4">
                <SimpleTable wrapperClassName="large-wide-table" data-testid="wide-table">
                  <SimpleTableHead>
                    <SimpleTableRow>
                      {cols.map(col => (
                        <SimpleTableHeadCell key={col} className="whitespace-nowrap" style={{ minWidth: 130 }}>{col}</SimpleTableHeadCell>
                      ))}
                    </SimpleTableRow>
                  </SimpleTableHead>
                  <tbody>
                    {rows.slice(0, 10).map(r => (
                      <SimpleTableRow key={r}>
                        {cols.map(col => (
                          <SimpleTableCell key={col} className="whitespace-nowrap font-mono text-xs">{`${col}-row-${r}`}</SimpleTableCell>
                        ))}
                      </SimpleTableRow>
                    ))}
                  </tbody>
                </SimpleTable>
                <div className="space-y-2">
                  {rows.map(r => (
                    <div key={r} className="rounded border border-gray-200 px-3 py-2 text-sm">
                      Long content row #{r} — SuperLongUnbrokenPayloadToken_{r}_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789
                    </div>
                  ))}
                </div>
              </DialogBody>
              <DialogFooter start={<span>60 rows loaded</span>}>
                <Button variant="outline" onClick={() => setLargeOpen(false)}>Cancel</Button>
                <Button data-testid="large-save" onClick={() => setLargeOpen(false)}>Save</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* 2. Legacy caller style: max-h-[90vh] overflow-y-auto directly on DialogContent without DialogBody */}
          <Dialog open={legacyOpen} onOpenChange={setLegacyOpen}>
            <DialogContent data-testid="legacy-dialog" className="max-h-[90vh] overflow-y-auto break-words">
              <DialogHeader>
                <DialogTitle>Legacy Dialog Without DialogBody</DialogTitle>
              </DialogHeader>
              <div className="space-y-2">
                {rows.map(r => (
                  <div key={r} className="rounded border border-gray-200 px-3 py-2 text-sm">Legacy row #{r}</div>
                ))}
              </div>
            </DialogContent>
          </Dialog>

          {/* 3. Explicit dual-axis scrollable body */}
          <Dialog open={bothOpen} onOpenChange={setBothOpen}>
            <DialogContent data-testid="both-dialog" size="lg">
              <DialogHeader>
                <DialogTitle>Dual-Axis Canvas Dialog</DialogTitle>
              </DialogHeader>
              <DialogBody data-testid="both-body" scroll="both">
                <div style={{ width: 1800, height: 1800 }} className="rounded border border-dashed border-gray-300 bg-gray-50 p-4">
                  Large 1800x1800 canvas area
                </div>
              </DialogBody>
              <DialogFooter>
                <Button onClick={() => setBothOpen(false)}>Close</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* 4. Split-pane view using scroll="none" padding="none" */}
          <Dialog open={splitOpen} onOpenChange={setSplitOpen}>
            <DialogContent data-testid="split-dialog" size="2xl" maximizable style={{ height: '75dvh' }}>
              <DialogHeader>
                <DialogTitle>Split-Pane Large View</DialogTitle>
              </DialogHeader>
              <DialogBody data-testid="split-body" scroll="none" padding="none" className="flex min-h-0">
                <aside data-testid="split-left" style={{ width: 224 }} className="shrink-0 overflow-y-auto border-r border-gray-100 p-3 space-y-1">
                  {rows.slice(0, 40).map(r => (
                    <div key={r} className="rounded px-2 py-1.5 text-xs hover:bg-gray-100">Nav item {r}</div>
                  ))}
                </aside>
                <section data-testid="split-right" className="min-w-0 flex-1 overflow-y-auto p-4 space-y-2">
                  {rows.map(r => (
                    <div key={r} className="rounded border border-gray-200 px-3 py-2 text-sm">Detail section #{r}</div>
                  ))}
                </section>
              </DialogBody>
              <DialogFooter>
                <Button onClick={() => setSplitOpen(false)}>Done</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* 5. Drawer with nested Dialog + Select */}
          <Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
            <DrawerContent data-testid="large-drawer" size="lg" maximizable>
              <DrawerHeader>
                <DrawerTitle>Large Detail Drawer</DrawerTitle>
                <DrawerDescription>Full height side sheet reusing global dialog stack.</DrawerDescription>
              </DrawerHeader>
              <DrawerBody data-testid="drawer-body" className="space-y-4">
                <Button data-testid="drawer-open-dialog" onClick={() => setNestedDialogOpen(true)}>Open Nested Dialog</Button>
                <SimpleTable wrapperClassName="drawer-wide-table">
                  <SimpleTableHead>
                    <SimpleTableRow>
                      {cols.map(col => (
                        <SimpleTableHeadCell key={col} className="whitespace-nowrap" style={{ minWidth: 120 }}>{col}</SimpleTableHeadCell>
                      ))}
                    </SimpleTableRow>
                  </SimpleTableHead>
                  <tbody>
                    {rows.slice(0, 5).map(r => (
                      <SimpleTableRow key={r}>
                        {cols.map(col => (
                          <SimpleTableCell key={col} className="whitespace-nowrap text-xs">{`${col}-${r}`}</SimpleTableCell>
                        ))}
                      </SimpleTableRow>
                    ))}
                  </tbody>
                </SimpleTable>
                {rows.map(r => (
                  <div key={r} className="rounded border border-gray-200 px-3 py-2 text-sm">Drawer content row #{r}</div>
                ))}
              </DrawerBody>
              <DrawerFooter start={<span>Drawer footer pinned</span>}>
                <Button variant="outline" onClick={() => setDrawerOpen(false)}>Cancel</Button>
                <Button onClick={() => setDrawerOpen(false)}>Apply</Button>
              </DrawerFooter>
            </DrawerContent>
          </Drawer>

          <Dialog open={nestedDialogOpen} onOpenChange={setNestedDialogOpen}>
            <DialogContent data-testid="nested-from-drawer" size="sm">
              <DialogHeader>
                <DialogTitle>Dialog Above Drawer</DialogTitle>
              </DialogHeader>
              <DialogBody className="space-y-3">
                <Select
                  aria-label="Nested select"
                  value={choice}
                  onValueChange={setChoice}
                  options={[
                    { value: 'opt-a', label: 'Option A' },
                    { value: 'opt-b', label: 'Option B' },
                  ]}
                />
                <div data-testid="nested-choice">{choice}</div>
              </DialogBody>
              <DialogFooter>
                <Button onClick={() => setNestedDialogOpen(false)}>OK</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </main>
      </TooltipProvider>
    </I18nProvider>
  )
}

localStorage.clear()
createRoot(document.getElementById('root')!).render(<Fixture />)
