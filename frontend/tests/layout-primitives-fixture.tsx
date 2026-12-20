import React, { useLayoutEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import '../src/index.css'
import { I18nProvider } from '../src/contexts/i18n-context'
import { TabsProvider, useTabs } from '../src/contexts/tabs-context'
import { KeepAliveOutlet } from '../src/components/layout/keep-alive'
import { TooltipProvider } from '../src/components/ui/tooltip'
import { Button } from '../src/components/ui/button'
import { Input } from '../src/components/ui/input'
import { FilterBar, FilterField } from '../src/components/ui/filter-bar'
import { Switch } from '../src/components/ui/switch'
import {
  SimpleTable,
  SimpleTableCell,
  SimpleTableHead,
  SimpleTableHeadCell,
  SimpleTableRow,
} from '../src/components/ui/table'
import { PageHeader } from '../src/components/ui/page-header'
import { DataTable } from '../src/components/ui/data-table'
import { TabbedPage } from '../src/components/ui/tabbed-page'
import { RowActions } from '../src/components/ui/row-actions'
import { DescriptionItem, DescriptionList } from '../src/components/ui/description-list'
import { formatDate, formatDateTime } from '../src/lib/date-time'

const TabRegistrar: React.FC = () => {
  const { pathname } = useLocation()
  const { addTab } = useTabs()
  useLayoutEffect(() => {
    addTab({ key: pathname, label: pathname, closable: true })
  }, [pathname, addTab])
  return null
}

const WorkspaceA: React.FC = () => (
  <TabbedPage
    title="Workspace A"
    tabs={[
      {
        key: 'a1',
        label: 'a1',
        render: () => (
          <div data-testid="a1-panel">
            <PageHeader
              title="Inner A"
              primaryActions={<Button size="sm" variant="outline">Inner Action</Button>}
            />
            <div>A1 panel content</div>
          </div>
        ),
      },
      {
        key: 'a2',
        label: 'a2',
        render: () => (
          <div data-testid="a2-panel">
            <PageHeader
              title="Inner A"
              primaryActions={<Button size="sm" variant="outline">Inner Action</Button>}
            />
            <div>A2 panel content</div>
          </div>
        ),
      },
    ]}
  />
)

const WorkspaceB: React.FC = () => (
  <TabbedPage
    title="Workspace B"
    tabs={[
      {
        key: 'b1',
        label: 'b1',
        render: () => (
          <div data-testid="b1-panel">
            <PageHeader
              title="Inner B"
              primaryActions={<Button size="sm" variant="outline">Inner B Action</Button>}
            />
            <div>B1 panel content</div>
          </div>
        ),
      },
      {
        key: 'b2',
        label: 'b2',
        render: () => (
          <div data-testid="b2-panel">
            <PageHeader
              title="Inner B"
              primaryActions={<Button size="sm" variant="outline">Inner B Action</Button>}
            />
            <div>B2 panel content</div>
          </div>
        ),
      },
    ]}
  />
)

const KeepAliveHost: React.FC = () => (
  <div data-testid="workspace-host" className="h-52 min-w-0 overflow-hidden rounded-md border border-gray-200 bg-white">
    <KeepAliveOutlet />
  </div>
)

const toolbarRows = [{ id: 1, name: 'Alpha' }]

const Shell: React.FC = () => {
  const navigate = useNavigate()
  const [rtl, setRtl] = useState(false)
  const [text, setText] = useState('')
  const [filterText, setFilterText] = useState('')
  const [enabled, setEnabled] = useState(true)
  const [lastAction, setLastAction] = useState('none')

  const rowActions = [
    { key: 'edit', label: 'Edit', onClick: () => setLastAction('edit') },
    { key: 'toggle', label: 'Toggle', onClick: () => setLastAction('toggle') },
    { key: 'archive', label: 'Archive', onClick: () => setLastAction('archive') },
    { key: 'delete', label: 'Delete', disabled: true, destructive: true, onClick: () => setLastAction('delete') },
  ]

  const dateTimeUtc = formatDateTime('2026-12-20T08:30:22Z', { timeZone: 'UTC' })
  const dateUtc = formatDate('2026-12-20T08:30:22Z', { timeZone: 'UTC' })
  const dateNull = formatDateTime(null)
  const dateInvalid = formatDateTime('invalid', { fallback: 'N/A' })

  return (
    <div data-testid="layout-root" dir={rtl ? 'rtl' : 'ltr'} className="w-full max-w-full min-w-0 space-y-4 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button data-testid="go-a" size="sm" variant="outline" onClick={() => navigate('/workspace-a')}>Go A</Button>
        <Button data-testid="go-b" size="sm" variant="outline" onClick={() => navigate('/workspace-b')}>Go B</Button>
        <Button data-testid="toggle-rtl" size="sm" variant="outline" onClick={() => setRtl(value => !value)}>Toggle RTL</Button>
      </div>

      <TabRegistrar />
      <Routes>
        <Route element={<KeepAliveHost />}>
          <Route path="/workspace-a" element={<WorkspaceA />} />
          <Route path="/workspace-b" element={<WorkspaceB />} />
        </Route>
      </Routes>

      <div data-testid="squeeze-row" className="flex w-[220px] items-center gap-2">
        <Input className="w-full" aria-label="Squeeze input" value={text} onChange={event => setText(event.target.value)} />
        <Button data-testid="squeeze-btn">Submit Action</Button>
      </div>

      <div data-testid="filter-section" className="min-w-0">
        <FilterBar
          onQuery={() => undefined}
          onReset={() => setFilterText('')}
          presets={<Button data-testid="preset-today" size="sm" variant="outline">Today</Button>}
        >
          <FilterField>
            <Input aria-label="Filter search" value={filterText} onChange={event => setFilterText(event.target.value)} />
          </FilterField>
        </FilterBar>
      </div>

      <div data-testid="switch-cell" className="w-[110px]">
        <Switch inline checked={enabled} onCheckedChange={setEnabled} label="Enabled" />
      </div>

      <div data-testid="simple-table-section" className="w-[180px]">
        <SimpleTable>
          <SimpleTableHead>
            <SimpleTableRow>
              <SimpleTableHeadCell data-testid="simple-head-cell">Header Column</SimpleTableHeadCell>
              <SimpleTableHeadCell>Second Column</SimpleTableHeadCell>
            </SimpleTableRow>
          </SimpleTableHead>
          <tbody>
            <SimpleTableRow>
              <SimpleTableCell>Value one</SimpleTableCell>
              <SimpleTableCell>Value two</SimpleTableCell>
            </SimpleTableRow>
          </tbody>
        </SimpleTable>
      </div>

      <div data-testid="row-actions-section" className="flex items-center gap-2">
        <RowActions maxInline={2} actions={rowActions} />
        <span data-testid="last-action">{lastAction}</span>
      </div>

      <div data-testid="desc-section" className="space-y-2">
        <DescriptionList>
          <DescriptionItem label="Name">Normal Value</DescriptionItem>
          <DescriptionItem label="Empty">{null}</DescriptionItem>
          <DescriptionItem label="Copyable" copyable>COPY-12345</DescriptionItem>
          <DescriptionItem label="Long" span="full">
            <span data-testid="desc-long" className="block w-[260px] break-words">
              VeryLongUnbrokenToken_0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ
            </span>
          </DescriptionItem>
        </DescriptionList>
      </div>

      <div data-testid="single-tab-section" className="min-w-0">
        <TabbedPage
          paramName={false}
          tabs={[
            {
              key: 'only',
              label: 'only',
              render: () => <div data-testid="single-tab-content">Only tab content</div>,
            },
          ]}
        />
      </div>

      <div data-testid="empty-tab-section" className="min-w-0">
        <TabbedPage paramName={false} tabs={[]} />
      </div>

      <div data-testid="toolbar-start-table" className="min-w-0">
        <DataTable
          storageKey="layout-primitives-toolbar"
          columns={[{ key: 'name', title: 'Name' }]}
          rows={toolbarRows}
          rowKey={row => row.id}
          toolbarStart={<span data-testid="dt-start">Summary</span>}
          toolbar={<Button data-testid="dt-end" size="sm">Export</Button>}
        />
      </div>

      <div data-testid="date-format-outputs" className="flex flex-wrap gap-2 text-xs">
        <span data-testid="date-dt">{dateTimeUtc}</span>
        <span data-testid="date-date">{dateUtc}</span>
        <span data-testid="date-null">{dateNull}</span>
        <span data-testid="date-invalid">{dateInvalid}</span>
      </div>
    </div>
  )
}

const Fixture: React.FC = () => (
  <I18nProvider options={{ defaultLocale: 'en-US' }}>
    <TooltipProvider>
      <MemoryRouter initialEntries={['/workspace-a']}>
        <TabsProvider>
          <Shell />
        </TabsProvider>
      </MemoryRouter>
    </TooltipProvider>
  </I18nProvider>
)

localStorage.clear()
createRoot(document.getElementById('root')!).render(<Fixture />)
