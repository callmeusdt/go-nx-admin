import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ChevronsUpDown, Columns3, Loader2 } from 'lucide-react'
import { useI18n } from '../../contexts/i18n-context'
import { Button } from './button'
import { Checkbox } from './checkbox'
import { Popover, PopoverContent, PopoverTrigger } from './popover'
import { Tooltip } from './tooltip'
import { Select } from './select'
import { cn } from '../../lib/utils'

export type SortOrder = 'asc' | 'desc'
export interface SortState { field: string; order: SortOrder }

export interface DataTableColumn<T> {
  key: string
  title: React.ReactNode
  /** Plain-text title used in the column picker when `title` is not a string. */
  label?: string
  render?: (row: T, index: number) => React.ReactNode
  sortable?: boolean
  /** Column is shown by default. Defaults to true. */
  defaultVisible?: boolean
  /** Column can not be hidden from the picker (e.g. the actions column). */
  required?: boolean
  className?: string
  headerClassName?: string
  /** Horizontal alignment shared by the column header and cell content. */
  align?: 'left' | 'center' | 'right'
  /**
   * Header-only grouping column. It renders `colspan` over its descendants and
   * never participates in data rendering, sorting, sticky counts or picker
   * storage (only leaf keys are persisted). Do not combine with
   * `render`/`sortable`/`required`/`defaultVisible`.
   */
  children?: DataTableColumn<T>[]
}

type GroupedColumn<T> = DataTableColumn<T> & { children: DataTableColumn<T>[] }

const isGroupColumn = <T,>(column: DataTableColumn<T>): column is GroupedColumn<T> =>
  Array.isArray(column.children) && column.children.length > 0

function flattenColumns<T>(columns: DataTableColumn<T>[]): DataTableColumn<T>[] {
  return columns.flatMap(column => isGroupColumn(column) ? flattenColumns(column.children ?? []) : [column])
}

const columnLabel = <T,>(column: DataTableColumn<T>): string =>
  column.label ?? (typeof column.title === 'string' ? column.title : column.key)

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[]
  rows: T[]
  rowKey: (row: T) => string | number
  loading?: boolean
  emptyText?: React.ReactNode
  minWidth?: number

  /** Server-side pagination. Omit `total` to hide the footer. */
  page?: number
  pageSize?: number
  total?: number
  onPageChange?: (page: number) => void
  /** Additional controls rendered in the pagination footer, beside the page navigation. */
  paginationToolbar?: React.ReactNode
  /** Page-size choices shown before the page navigation. Omit to keep the compact legacy footer. */
  pageSizeOptions?: number[]
  onPageSizeChange?: (pageSize: number) => void
  /** Optional custom page-jump input; page navigation remains controlled by onPageChange. */
  pageJump?: { value: string; onChange: (value: string) => void; onSubmit: () => void }
  /** Enables a viewport-sticky table header. Disabled by default. */
  stickyHeader?: boolean

  /** Controlled sort state. When omitted, the table manages sort state from `defaultSort`. */
  sort?: SortState | null
  /** Initial sort field and direction for uncontrolled sorting. */
  defaultSort?: SortState | null
  onSortChange?: (sort: SortState | null) => void

  /** Enables the checkbox column. */
  selectable?: boolean
  selectedKeys?: Array<string | number>
  onSelectionChange?: (keys: Array<string | number>) => void
  /** Rows that must not be selected (e.g. the current user). */
  isRowDisabled?: (row: T) => boolean
  /** Rendered in the toolbar while at least one row is selected. */
  batchActions?: (ctx: { selectedKeys: Array<string | number>; selectedRows: T[]; clear: () => void }) => React.ReactNode

  /**
   * Makes the first N visible data columns stick to the start (left) edge while the table
   * scrolls horizontally. The selection checkbox column, when present, sticks
   * together with them. Counts follow the column picker: a hidden
   * column no longer takes a sticky slot.
   */
  stickyStart?: number
  /** Makes the last N visible data columns stick to the end (right) edge (e.g. 1 for the actions column). */
  stickyEnd?: number

  /** Persists the column picker choice; pass a stable id per table. */
  storageKey?: string
  /** Stable id suffix used to make the page-jump input unique when several tables render. */
  paginationId?: string
  toolbar?: React.ReactNode
  /** Optional left-aligned controls/summary rendered on the same row as toolbar. */
  toolbarStart?: React.ReactNode
}

interface PinInfo { side: 'start' | 'end'; offset: number; edge: boolean }

interface HeaderNode<T> {
  column: DataTableColumn<T>
  group: boolean
  depth: number
  leafStart: number
  leafCount: number
  children: HeaderNode<T>[]
}

const clampCount = (n: number | undefined, max: number) => Math.max(0, Math.min(Math.floor(n ?? 0) || 0, max))

const alignClasses = (align: DataTableColumn<unknown>['align'] = 'left') => ({
  header: { left: 'text-start', center: 'text-center', right: 'text-end' }[align],
  cell: { left: 'justify-start', center: 'justify-center', right: 'justify-end' }[align],
})

// Sticky cells need an opaque background or the cells scrolling underneath show
// through. These match the row states: default, hover, and selected.
const PIN_BG = 'bg-white group-hover:bg-gray-50'
const PIN_BG_SELECTED = 'bg-[#f9fbff] group-hover:bg-gray-50'
const DEFAULT_PAGE_SIZE_OPTIONS = [20, 50, 100, 200]

function findVerticalScrollRoot(node: HTMLElement | null): HTMLElement | null {
  let parent = node?.parentElement ?? null
  while (parent) {
    const style = window.getComputedStyle(parent)
    if (/(auto|scroll)/.test(style.overflowY)) return parent
    parent = parent.parentElement
  }
  return null
}

function readHidden(storageKey?: string): string[] | null {
  if (!storageKey) return null
  try {
    const raw = localStorage.getItem(`nx-table-cols:${storageKey}`)
    const parsed = raw ? JSON.parse(raw) : null
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : null
  } catch {
    return null
  }
}

export function DataTable<T>(props: DataTableProps<T>) {
  const {
    columns, rows, rowKey, loading, emptyText, minWidth = 720,
    page = 1, pageSize = 20, total, onPageChange, paginationToolbar, pageSizeOptions, onPageSizeChange, pageJump,
    stickyHeader = false,
    sort, defaultSort, onSortChange,
    selectable, selectedKeys = [], onSelectionChange, isRowDisabled, batchActions,
    stickyStart, stickyEnd,
    storageKey, paginationId, toolbar, toolbarStart,
  } = props
  const { t, dir } = useI18n()
  const [internalSort, setInternalSort] = useState<SortState | null>(defaultSort ?? null)
  const currentSort = sort === undefined ? internalSort : sort

  const leaves = useMemo(() => flattenColumns(columns), [columns])
  const [hidden, setHidden] = useState<string[]>(() =>
    readHidden(storageKey) ?? leaves.filter(c => c.defaultVisible === false).map(c => c.key))

  useEffect(() => {
    if (storageKey) localStorage.setItem(`nx-table-cols:${storageKey}`, JSON.stringify(hidden))
  }, [hidden, storageKey])

  const visible = useMemo(
    () => leaves.filter(c => c.required || !hidden.includes(c.key)),
    [leaves, hidden],
  )
  const pickable = leaves.filter(c => !c.required)
  const leafIndex = useMemo(() => new Map(visible.map((column, index) => [column.key, index])), [visible])

  // Header nodes are built from visible leaves only, so hiding a whole group
  // collapses its header cell instead of leaving an empty column band.
  const visibleTree = useMemo(() => {
    let cursor = 0
    const walk = (columns: DataTableColumn<T>[], depth: number): HeaderNode<T>[] => {
      const nodes: HeaderNode<T>[] = []
      for (const column of columns) {
        if (isGroupColumn(column)) {
          const children = walk(column.children, depth + 1)
          if (children.length === 0) continue
          nodes.push({
            column,
            group: true,
            depth,
            leafStart: children[0].leafStart,
            leafCount: children.reduce((total, child) => total + child.leafCount, 0),
            children,
          })
          continue
        }
        if (!leafIndex.has(column.key)) continue
        nodes.push({ column, group: false, depth, leafStart: cursor, leafCount: 1, children: [] })
        cursor += 1
      }
      return nodes
    }
    return walk(columns, 0)
  }, [columns, leafIndex])

  const headerRows = useMemo(() => {
    let maxDepth = 0
    const walk = (nodes: HeaderNode<T>[]) => nodes.forEach(node => {
      maxDepth = Math.max(maxDepth, node.depth + 1)
      if (node.group) walk(node.children)
    })
    walk(visibleTree)
    return maxDepth
  }, [visibleTree])

  const selectableRows = useMemo(() => rows.filter(r => !isRowDisabled?.(r)), [rows, isRowDisabled])
  const selected = useMemo(() => new Set(selectedKeys), [selectedKeys])
  const selectedRows = useMemo(() => rows.filter(r => selected.has(rowKey(r))), [rows, selected, rowKey])
  const allOnPage = selectableRows.length > 0 && selectableRows.every(r => selected.has(rowKey(r)))
  const someOnPage = selectableRows.some(r => selected.has(rowKey(r)))

  const toggleAll = () => {
    if (!onSelectionChange) return
    const pageKeys = new Set(selectableRows.map(rowKey))
    onSelectionChange(allOnPage
      ? selectedKeys.filter(k => !pageKeys.has(k))
      : [...selectedKeys, ...selectableRows.map(rowKey).filter(k => !selected.has(k))])
  }
  const toggleRow = (key: string | number) => {
    if (!onSelectionChange) return
    onSelectionChange(selected.has(key) ? selectedKeys.filter(k => k !== key) : [...selectedKeys, key])
  }
  const clear = () => onSelectionChange?.([])

  const nextSort = (field: string) => {
    if (!onSortChange) return
    const next = currentSort?.field !== field
      ? { field, order: 'asc' as const }
      : currentSort.order === 'asc'
        ? { field, order: 'desc' as const }
        : null
    if (sort === undefined) setInternalSort(next)
    onSortChange(next)
  }

  const nStart = clampCount(stickyStart, visible.length)
  const nEnd = clampCount(stickyEnd, visible.length - nStart)
  const pinned = nStart + nEnd > 0

  // Sticky offsets depend on the rendered width of every column before (left)
  // or after (right) the cell, so the header cells are measured.
  const scrollRef = useRef<HTMLDivElement>(null)
  const headerScrollRef = useRef<HTMLDivElement>(null)
  const tableRef = useRef<HTMLTableElement>(null)
  const headerSentinelRef = useRef<HTMLTableSectionElement>(null)
  const [widths, setWidths] = useState<number[]>([])
  const [scrolled, setScrolled] = useState({ start: false, end: false })
  const [rtl, setRtl] = useState(false)
  const [headerPinned, setHeaderPinned] = useState(false)
  const measureFrame = useRef<number | null>(null)

  const measure = useCallback(() => {
    const table = tableRef.current
    const box = scrollRef.current
    if (!table || !box) return
    // Group headers span several columns, so widths come from the leaf header
    // cells (marked with data-leaf-index) instead of the first header row.
    const selectCell = table.tHead?.querySelector<HTMLTableCellElement>('th[data-select-col]')
    const leafCells = Array.from(table.tHead?.querySelectorAll<HTMLTableCellElement>('th[data-leaf-index]') ?? [])
      .sort((a, b) => Number(a.dataset.leafIndex) - Number(b.dataset.leafIndex))
    const cells = selectCell ? [selectCell, ...leafCells] : leafCells
    const next = cells.map(c => c.getBoundingClientRect().width)
    setWidths(prev => prev.length === next.length && prev.every((w, i) => Math.abs(w - next[i]) < 0.5) ? prev : next)
    const isRtl = window.getComputedStyle(box).direction === 'rtl'
    setRtl(prev => (prev === isRtl ? prev : isRtl))
    const maxScroll = Math.max(0, box.scrollWidth - box.clientWidth)
    const offset = Math.abs(box.scrollLeft)
    const start = maxScroll > 1 && offset > 1
    const end = maxScroll > 1 && offset < maxScroll - 1
    setScrolled(prev => prev.start === start && prev.end === end ? prev : { start, end })
  }, [])

  useLayoutEffect(() => {
    if (!pinned && !stickyHeader) return
    measure()
    const table = tableRef.current
    if (!table || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(table)
    if (scrollRef.current) observer.observe(scrollRef.current)
    let cancelled = false
    if (typeof document !== 'undefined' && 'fonts' in document) {
      document.fonts.ready.then(() => { if (!cancelled) measure() }).catch(() => {})
    }
    return () => {
      cancelled = true
      observer.disconnect()
      if (measureFrame.current !== null) cancelAnimationFrame(measureFrame.current)
    }
  }, [pinned, stickyHeader, measure, visible, selectable, rows, dir])

  useEffect(() => {
    if (!stickyHeader) {
      setHeaderPinned(false)
      return
    }
    const header = headerSentinelRef.current
    if (!header || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setHeaderPinned(!entry.isIntersecting), {
      root: findVerticalScrollRoot(header),
      threshold: 0,
    })
    observer.observe(header)
    return () => observer.disconnect()
  }, [stickyHeader])

  useLayoutEffect(() => {
    if (!stickyHeader || !headerPinned || !headerScrollRef.current || !scrollRef.current) return
    headerScrollRef.current.scrollLeft = scrollRef.current.scrollLeft
  }, [stickyHeader, headerPinned, widths, visible])

  useEffect(() => () => {
    if (measureFrame.current !== null) cancelAnimationFrame(measureFrame.current)
  }, [])

  // ci is the cell's position in the row, counting the selection column.
  const cellCount = visible.length + (selectable ? 1 : 0)
  const pinInfo = (ci: number): PinInfo | null => {
    if (!pinned || widths.length !== cellCount) return null
    const startCells = nStart > 0 ? nStart + (selectable ? 1 : 0) : 0
    if (ci < startCells) {
      return { side: 'start', offset: widths.slice(0, ci).reduce((a, b) => a + b, 0), edge: ci === startCells - 1 }
    }
    if (nEnd > 0 && ci >= cellCount - nEnd) {
      return { side: 'end', offset: widths.slice(ci + 1).reduce((a, b) => a + b, 0), edge: ci === cellCount - nEnd }
    }
    return null
  }
  const pinStyle = (pin: PinInfo | null): React.CSSProperties | undefined => {
    if (!pin) return undefined
    const style: React.CSSProperties = {
      position: 'sticky',
      ...(pin.side === 'start' ? { insetInlineStart: pin.offset } : { insetInlineEnd: pin.offset }),
    }
    if (pin.edge && pin.side === 'start' && scrolled.start) {
      style.boxShadow = rtl ? 'inset 8px 0 6px -6px rgba(0,0,0,0.15)' : 'inset -8px 0 6px -6px rgba(0,0,0,0.15)'
    }
    if (pin.edge && pin.side === 'end' && scrolled.end) {
      style.boxShadow = rtl ? 'inset -8px 0 6px -6px rgba(0,0,0,0.15)' : 'inset 8px 0 6px -6px rgba(0,0,0,0.15)'
    }
    return style
  }
  const selOffset = selectable ? 1 : 0

  // A group header may only stick when every leaf it spans belongs to the same
  // pinned edge; spanning fixed and scrolling columns would desync the header.
  const groupPinInfo = (node: HeaderNode<T>): PinInfo | null => {
    if (!pinned || widths.length !== cellCount || node.leafCount === 0) return null
    const start = node.leafStart + selOffset
    const end = start + node.leafCount - 1
    const startCells = nStart > 0 ? nStart + selOffset : 0
    if (nStart > 0 && end < startCells) {
      return { side: 'start', offset: widths.slice(0, start).reduce((a, b) => a + b, 0), edge: end === startCells - 1 }
    }
    if (nEnd > 0 && start >= cellCount - nEnd) {
      return { side: 'end', offset: widths.slice(end + 1).reduce((a, b) => a + b, 0), edge: start === cellCount - nEnd }
    }
    return null
  }

  const nodesByLevel = useMemo(() => {
    const levels: HeaderNode<T>[][] = []
    const walk = (nodes: HeaderNode<T>[]) => nodes.forEach(node => {
      ;(levels[node.depth] ??= []).push(node)
      if (node.group) walk(node.children)
    })
    walk(visibleTree)
    return levels
  }, [visibleTree])

  const totalPages = total === undefined ? 1 : Math.max(1, Math.ceil(total / pageSize))
  const colSpan = visible.length + (selectable ? 1 : 0)
  const hasSelection = selectable && selectedKeys.length > 0
  const pageSizes = [...new Set([
    ...(pageSizeOptions ?? DEFAULT_PAGE_SIZE_OPTIONS),
    ...(Number.isInteger(pageSize) && pageSize >= 20 ? [pageSize] : []),
  ].filter(size => Number.isInteger(size) && size >= 20))].sort((a, b) => a - b)
  const tableWidth = Math.max(minWidth, widths.reduce((sum, width) => sum + width, 0))

  const renderHeader = (sentinel = false, visuallyHidden = false, a11yHidden = false) => {
    const disableInteractions = visuallyHidden || a11yHidden
    return (
      <thead ref={sentinel ? headerSentinelRef : undefined} aria-hidden={a11yHidden || undefined} className={cn('bg-gray-50 border-b border-gray-200', visuallyHidden ? 'invisible pointer-events-none' : '')}>
        {nodesByLevel.map((nodes, level) => (
          <tr key={level}>
            {level === 0 && selectable && (
              <th data-select-col rowSpan={headerRows} className={`w-10 px-4 py-3 ${pinInfo(0) ? 'z-20 bg-gray-50' : ''}`} style={pinStyle(pinInfo(0))}>
                <Checkbox aria-label={t('table.select_all')} checked={someOnPage && !allOnPage ? 'indeterminate' : allOnPage} disabled={disableInteractions || selectableRows.length === 0} onCheckedChange={toggleAll} />
              </th>
            )}
            {nodes.map(node => {
              const divider = level < headerRows - 1 ? 'border-b border-gray-100' : ''
              if (node.group) {
                const pin = groupPinInfo(node)
                return (
                  <th
                    key={node.column.key}
                    scope="colgroup"
                    colSpan={node.leafCount}
                    className={cn('px-4 py-2 text-xs font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap', alignClasses(node.column.align).header, divider, pin ? 'z-20 bg-gray-50' : '', node.column.headerClassName)}
                    style={pinStyle(pin)}
                  >
                    {node.column.title}
                  </th>
                )
              }
              const col = node.column
              const active = currentSort?.field === col.key
              const sortable = col.sortable && !!onSortChange
              const pin = pinInfo(node.leafStart + selOffset)
              const lastLeaf = node.leafStart === visible.length - 1
              return (
                <th
                  key={col.key}
                  data-leaf-index={node.leafStart}
                  scope="col"
                  rowSpan={headerRows - level}
                  aria-sort={active ? (currentSort!.order === 'asc' ? 'ascending' : 'descending') : undefined}
                  className={cn('px-4 py-3 font-medium text-gray-600 whitespace-nowrap', alignClasses(col.align).header, divider, pin ? 'z-20 bg-gray-50' : '', col.headerClassName)}
                  style={pinStyle(pin)}
                >
                  {sortable ? (
                    <button type="button" tabIndex={disableInteractions ? -1 : undefined} onClick={() => nextSort(col.key)} className="inline-flex items-center gap-1 hover:text-gray-900" title={active ? t(currentSort!.order === 'asc' ? 'table.sort_asc' : 'table.sort_desc') : t('table.sort')}>
                      {col.title}
                      {active ? (currentSort!.order === 'asc' ? <ArrowUp aria-label={t('table.sort_asc')} className="w-3 h-3" /> : <ArrowDown aria-label={t('table.sort_desc')} className="w-3 h-3" />) : <ChevronsUpDown className="w-3 h-3 text-gray-300" />}
                    </button>
                  ) : col.title}
                  {lastLeaf && pickable.length > 0 && (
                    <span className={cn('ms-2 inline-flex align-middle', visuallyHidden ? 'invisible pointer-events-none' : '')}>
                      {renderColumnPicker(disableInteractions)}
                    </span>
                  )}
                </th>
              )
            })}
          </tr>
        ))}
      </thead>
    )
  }

  const hideLeaves = (keys: string[], hide: boolean) => setHidden(current =>
    hide ? [...new Set([...current, ...keys])] : current.filter(key => !keys.includes(key)))

  const renderPickerLevel = (nodes: DataTableColumn<T>[], depth = 0): React.ReactNode[] =>
    nodes.flatMap(column => {
      const indent = { paddingInlineStart: 8 + depth * 16 }
      if (!isGroupColumn(column)) {
        if (column.required) return []
        const visibleLeaf = !hidden.includes(column.key)
        return [
          <label key={column.key} className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-gray-100" style={indent}>
            <Checkbox
              checked={visibleLeaf}
              onCheckedChange={() => hideLeaves([column.key], visibleLeaf)}
              aria-label={columnLabel(column)}
            />
            {columnLabel(column)}
          </label>,
        ]
      }
      const groupLeaves = flattenColumns(column.children).filter(leaf => !leaf.required)
      const shown = groupLeaves.filter(leaf => !hidden.includes(leaf.key)).length
      const checked: boolean | 'indeterminate' = groupLeaves.length === 0 || shown === groupLeaves.length
        ? true
        : shown === 0 ? false : 'indeterminate'
      return [
        <label
          key={column.key}
          className={cn('flex items-center gap-2 rounded-sm px-2 py-1.5 text-sm', groupLeaves.length > 0 ? 'cursor-pointer hover:bg-gray-100' : 'opacity-70')}
          style={indent}
        >
          <Checkbox
            checked={checked}
            disabled={groupLeaves.length === 0}
            onCheckedChange={() => hideLeaves(groupLeaves.map(leaf => leaf.key), checked === true)}
            aria-label={columnLabel(column)}
          />
          <span className="font-medium">{columnLabel(column)}</span>
        </label>,
        ...renderPickerLevel(column.children, depth + 1),
      ]
    })

  const renderColumnPicker = (disabled = false) => pickable.length > 0 && (
    <Popover>
      <Tooltip content={t('table.columns')} side="top">
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={t('table.columns')}
            tabIndex={disabled ? -1 : undefined}
            className="-my-1 rounded p-1 text-gray-400 hover:bg-gray-200 hover:text-gray-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Columns3 className="h-4 w-4" />
          </button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent>
        <div className="max-h-80 overflow-y-auto">{renderPickerLevel(columns)}</div>
      </PopoverContent>
    </Popover>
  )

  return (
    <div className="space-y-3">
      {(toolbarStart || toolbar) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">{toolbarStart}</div>
          {toolbar && <div className="ms-auto flex flex-wrap items-center justify-end gap-2">{toolbar}</div>}
        </div>
      )}

      <div className="relative bg-white rounded-lg border border-gray-200 overflow-visible">
        {hasSelection && (
          <div className="flex flex-wrap items-center gap-2 border-b border-blue-100 bg-blue-50/60 px-4 py-2 text-sm">
            <span className="text-gray-700">{t('table.selected').replace('{count}', String(selectedKeys.length))}</span>
            {batchActions?.({ selectedKeys, selectedRows, clear })}
            <Button variant="ghost" size="sm" onClick={clear}>{t('table.clear_selection')}</Button>
          </div>
        )}
        {stickyHeader && headerPinned && (
          <div ref={headerScrollRef} className="sticky top-0 z-30 overflow-hidden border-b border-gray-200 bg-gray-50 shadow-[0_2px_4px_rgba(0,0,0,0.12)]" aria-label={t('table.sticky_header')}>
            <table className="w-full text-sm" style={{ minWidth: tableWidth, width: tableWidth }}>
              {widths.length === cellCount && <colgroup>{widths.map((width, index) => <col key={index} style={{ width }} />)}</colgroup>}
              {renderHeader(false, false, true)}
            </table>
          </div>
        )}
        <div ref={scrollRef} className="overflow-x-auto overflow-y-clip" onScroll={event => {
          if (pinned && measureFrame.current === null) {
            measureFrame.current = requestAnimationFrame(() => {
              measureFrame.current = null
              measure()
            })
          }
          if (stickyHeader && headerScrollRef.current) headerScrollRef.current.scrollLeft = event.currentTarget.scrollLeft
        }}>
        <table ref={tableRef} className="w-full text-sm" style={{ minWidth }}>
          {renderHeader(true, headerPinned)}
          <tbody>
            {rows.map((row, i) => {
              const key = rowKey(row)
              const disabled = isRowDisabled?.(row) ?? false
              const checked = selected.has(key)
              return (
                <tr key={key} className={`group border-b border-gray-100 hover:bg-gray-50 ${checked ? 'bg-blue-50/40' : ''}`}>
                  {selectable && (
                    <td
                      className={`w-10 px-4 py-2.5 ${pinInfo(0) ? `z-10 ${checked ? PIN_BG_SELECTED : PIN_BG}` : ''}`}
                      style={pinStyle(pinInfo(0))}
                    >
                      <Checkbox
                        aria-label={t('table.select_row')}
                        checked={checked}
                        disabled={disabled}
                        onCheckedChange={() => toggleRow(key)}
                      />
                    </td>
                  )}
                  {visible.map((col, colIndex) => {
                    const pin = pinInfo(colIndex + selOffset)
                    return (
                      <td
                        key={col.key}
                        className={cn(
                          'px-4 py-2.5',
                          alignClasses(col.align).header,
                          pin ? `z-10 ${checked ? PIN_BG_SELECTED : PIN_BG}` : '',
                          col.className,
                        )}
                        style={pinStyle(pin)}
                      >
                        <div className={cn('flex items-center', alignClasses(col.align).cell)}>
                          {col.render ? col.render(row, i) : String((row as Record<string, unknown>)[col.key] ?? '')}
                        </div>
                      </td>
                    )
                  })}
                </tr>
              )
            })}
            {rows.length === 0 && !loading && (
              <tr><td colSpan={colSpan} className="px-4 py-8 text-start text-gray-400">{emptyText ?? t('table.empty')}</td></tr>
            )}
          </tbody>
        </table>
        </div>
        {loading && (
          <div role="status" aria-label={t('table.loading')} className="absolute inset-0 z-30 flex items-center justify-center bg-white/60">
            <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
          </div>
        )}
      </div>

      {total !== undefined && onPageChange && (
        <div className="flex min-w-0 gap-2 items-center justify-between text-sm text-gray-500">
          <span>{t('logs.total').replace('{total}', String(total))}</span>
          <div className="min-w-0 max-w-full overflow-x-auto">
          <div className="flex w-max shrink-0 items-center gap-2 whitespace-nowrap">
            {pageSizes.length > 0 && onPageSizeChange && (
              <label className="relative flex shrink-0 items-center gap-1.5">
                <span className="sr-only">{t('table.page_size')}</span>
                <Select
                  value={String(pageSize)}
                  onValueChange={value => onPageSizeChange?.(Number(value))}
                  options={pageSizes.map(size => ({ value: String(size), label: `${size} ${t('table.per_page')}` }))}
                  aria-label={t('table.page_size')}
                  className="h-9 w-auto min-w-[92px]"
                />
              </label>
            )}
            <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => onPageChange(page - 1)}>{t('logs.previous')}</Button>
            <span>{t('logs.page').replace('{page}', String(page)).replace('{pages}', String(totalPages))}</span>
            <Button variant="outline" size="sm" disabled={page >= totalPages || loading} onClick={() => onPageChange(page + 1)}>{t('logs.next')}</Button>
            {pageJump && (
              <form className="relative flex shrink-0 items-center gap-1.5" onSubmit={event => { event.preventDefault(); pageJump.onSubmit() }}>
                  <label className="sr-only" htmlFor={`table-page-jump-${paginationId ?? storageKey ?? 'default'}`}>{t('table.page_jump')}</label>
                <input
                  id={`table-page-jump-${paginationId ?? storageKey ?? 'default'}`}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={pageJump.value}
                  onChange={event => pageJump.onChange(event.target.value)}
                  aria-label={t('table.page_jump')}
                  className="h-9 w-16 rounded-md border border-gray-300 px-2 text-center text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <Button type="submit" variant="outline" size="sm" disabled={loading}>{t('table.go')}</Button>
              </form>
            )}
            {paginationToolbar}
          </div>
          </div>
        </div>
      )}
    </div>
  )
}
