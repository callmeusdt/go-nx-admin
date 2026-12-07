import React, { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Maximize2, Minimize2, X } from 'lucide-react'
import { cn } from '../../lib/utils'
import { useDialogLayer } from '../../lib/dialog-stack'
import { useI18n } from '../../contexts/i18n-context'
import type { DialogBodyPadding, DialogBodyScroll } from './dialog'

export const Drawer = DialogPrimitive.Root
export const DrawerTrigger = DialogPrimitive.Trigger
export const DrawerClose = DialogPrimitive.Close

export type DrawerSide = 'right' | 'left'
export type DrawerSize = 'sm' | 'md' | 'lg' | 'xl' | 'full'

type DrawerSlot = 'header' | 'body' | 'footer'

type DrawerSlotComponent<P> = React.FC<P> & {
  __nxDrawerSlot?: DrawerSlot
}

const DRAWER_SIZE_CLASS: Record<DrawerSize, string> = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-4xl',
  full: 'max-w-none',
}

const DRAWER_SIDE_CLASS: Record<DrawerSide, string> = {
  right: 'right-0 border-l',
  left: 'left-0 border-r',
}

const DRAWER_BODY_SCROLL_CLASS: Record<DialogBodyScroll, string> = {
  y: 'overflow-y-auto overflow-x-hidden overscroll-contain',
  both: 'overflow-auto overscroll-contain',
  none: 'overflow-hidden',
}

const DRAWER_BODY_PADDING_CLASS: Record<DialogBodyPadding, string> = {
  default: 'px-4 py-4 sm:px-6',
  compact: 'px-4 py-3 sm:px-5',
  none: 'p-0',
}

interface DrawerChromeContextValue {
  hideClose: boolean
  maximizable: boolean
  maximized: boolean
  toggleMaximized: () => void
  registerHeader: () => () => void
}

const defaultChromeContext: DrawerChromeContextValue = {
  hideClose: false,
  maximizable: false,
  maximized: false,
  toggleMaximized: () => {},
  registerHeader: () => () => {},
}

const DrawerChromeContext = createContext<DrawerChromeContextValue>(defaultChromeContext)

function getSlot(node: React.ReactNode): DrawerSlot | undefined {
  if (!React.isValidElement(node)) return undefined
  return (node.type as { __nxDrawerSlot?: DrawerSlot }).__nxDrawerSlot
}

function hasDescendantSlot(nodes: React.ReactNode, target: DrawerSlot): boolean {
  for (const child of React.Children.toArray(nodes)) {
    if (!React.isValidElement(child)) continue
    if (child.type === DialogPrimitive.Root || child.type === DrawerContent) continue
    if (getSlot(child) === target) return true
    const props = child.props as { children?: React.ReactNode } | null
    if (props && props.children !== undefined && hasDescendantSlot(props.children, target)) {
      return true
    }
  }
  return false
}

function flattenFragments(nodes: React.ReactNode): React.ReactNode[] {
  const result: React.ReactNode[] = []
  for (const child of React.Children.toArray(nodes)) {
    if (React.isValidElement(child) && child.type === React.Fragment) {
      const props = child.props as { children?: React.ReactNode }
      result.push(...flattenFragments(props.children))
    } else if (child !== null && child !== undefined && typeof child !== 'boolean') {
      result.push(child)
    }
  }
  return result
}

const DrawerChromeActions: React.FC<{
  actions?: React.ReactNode
  hideClose: boolean
  maximizable: boolean
  maximized: boolean
  toggleMaximized: () => void
  className?: string
}> = ({ actions, hideClose, maximizable, maximized, toggleMaximized, className }) => {
  const { t } = useI18n()
  if (!actions && !maximizable && hideClose) return null

  return (
    <div className={cn('flex shrink-0 items-center gap-1', className)}>
      {actions}
      {maximizable && (
        <button
          type="button"
          onClick={toggleMaximized}
          aria-label={maximized ? t('ui.restore') : t('ui.maximize')}
          title={maximized ? t('ui.restore') : t('ui.maximize')}
          data-drawer-maximize=""
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          {maximized ? <Minimize2 className="h-4 w-4" aria-hidden="true" /> : <Maximize2 className="h-4 w-4" aria-hidden="true" />}
        </button>
      )}
      {!hideClose && (
        <DialogPrimitive.Close
          aria-label={t('ui.close')}
          title={t('ui.close')}
          data-drawer-close=""
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

export type DrawerContentProps = React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
  hideClose?: boolean
  /** Edge the drawer slides out from. Defaults to 'right'. */
  side?: DrawerSide
  /** Width preset on viewports >= 640px; narrow viewports always fill 100% width. Defaults to 'md'. */
  size?: DrawerSize
  /** Adds a maximize/restore toggle button to expand the drawer to full viewport width. */
  maximizable?: boolean
  defaultMaximized?: boolean
  maximized?: boolean
  onMaximizedChange?: (maximized: boolean) => void
}

const DrawerLayerBody = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  DrawerContentProps
>(({
  className,
  style,
  children,
  hideClose = false,
  side = 'right',
  size = 'md',
  maximizable = false,
  defaultMaximized = false,
  maximized: controlledMaximized,
  onMaximizedChange,
  onEscapeKeyDown,
  onPointerDownOutside,
  onInteractOutside,
  ...props
}, ref) => {
  const layer = useDialogLayer()
  const [internalMaximized, setInternalMaximized] = useState(defaultMaximized)
  const [mountedHeaders, setMountedHeaders] = useState(0)

  const maximized = controlledMaximized ?? internalMaximized
  const toggleMaximized = useCallback(() => {
    const next = !maximized
    if (controlledMaximized === undefined) setInternalMaximized(next)
    onMaximizedChange?.(next)
  }, [controlledMaximized, maximized, onMaximizedChange])

  const registerHeader = useCallback(() => {
    setMountedHeaders(count => count + 1)
    return () => setMountedHeaders(count => Math.max(0, count - 1))
  }, [])

  const chromeValue = useMemo<DrawerChromeContextValue>(() => ({
    hideClose,
    maximizable,
    maximized,
    toggleMaximized,
    registerHeader,
  }), [hideClose, maximizable, maximized, toggleMaximized, registerHeader])

  const hasExplicitBody = hasDescendantSlot(children, 'body')
  const hasDirectHeader = hasDescendantSlot(children, 'header')
  const showFallbackChrome = !hasDirectHeader && mountedHeaders === 0 && (maximizable || !hideClose)

  let renderedChildren: React.ReactNode = children
  if (!hasExplicitBody) {
    const nodes = flattenFragments(children)
    const headers: React.ReactNode[] = []
    const footers: React.ReactNode[] = []
    const bodyNodes: React.ReactNode[] = []
    for (const node of nodes) {
      const slot = getSlot(node)
      if (slot === 'header') headers.push(node)
      else if (slot === 'footer') footers.push(node)
      else bodyNodes.push(node)
    }
    renderedChildren = (
      <>
        {headers}
        {bodyNodes.length > 0 && (
          <DrawerBody data-drawer-auto-body="true" className="space-y-4">
            {bodyNodes}
          </DrawerBody>
        )}
        {footers}
      </>
    )
  }

  return (
    <>
      <DialogPrimitive.Overlay
        data-dialog-overlay-depth={layer.depth}
        style={{ zIndex: layer.overlayZ }}
        className={cn(
          'fixed inset-0 data-[state=open]:animate-in data-[state=closed]:animate-out',
          layer.depth > 1 ? 'bg-black/30' : 'bg-black/50',
        )}
      />
      <DialogPrimitive.Content
        ref={ref}
        data-dialog-depth={layer.depth}
        data-dialog-topmost={layer.isTopmost ? 'true' : 'false'}
        data-drawer-side={side}
        data-drawer-size={size}
        data-drawer-maximized={maximized ? 'true' : 'false'}
        style={{ zIndex: layer.contentZ, ...style }}
        onEscapeKeyDown={event => {
          if (!layer.isTopmost) {
            event.preventDefault()
            return
          }
          onEscapeKeyDown?.(event)
        }}
        onPointerDownOutside={event => {
          if (!layer.isTopmost) {
            event.preventDefault()
            return
          }
          onPointerDownOutside?.(event)
        }}
        onInteractOutside={event => {
          if (!layer.isTopmost) {
            event.preventDefault()
            return
          }
          onInteractOutside?.(event)
        }}
        className={cn(
          'fixed inset-y-0 flex min-w-0 w-full flex-col border-gray-200 bg-white shadow-xl',
          !maximized && DRAWER_SIDE_CLASS[side],
          !maximized && DRAWER_SIZE_CLASS[size],
          className,
          'overflow-hidden p-0',
          maximized && 'inset-0 left-0 right-0 w-full sm:w-full max-w-none sm:max-w-none border-0',
        )}
        {...props}
      >
        <DrawerChromeContext.Provider value={chromeValue}>
          {renderedChildren}
          {showFallbackChrome && (
            <DrawerChromeActions
              hideClose={hideClose}
              maximizable={maximizable}
              maximized={maximized}
              toggleMaximized={toggleMaximized}
              className="absolute end-3 top-3 z-10 rounded-md bg-white/85 p-0.5 backdrop-blur-sm"
            />
          )}
        </DrawerChromeContext.Provider>
      </DialogPrimitive.Content>
    </>
  )
})
DrawerLayerBody.displayName = 'DrawerLayerBody'

export const DrawerContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  DrawerContentProps
>((props, ref) => (
  <DialogPrimitive.Portal>
    <DrawerLayerBody {...props} ref={ref} />
  </DialogPrimitive.Portal>
))
DrawerContent.displayName = 'DrawerContent'

export interface DrawerHeaderProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Extra controls placed next to the maximize/close buttons in the fixed header bar. */
  actions?: React.ReactNode
}

export const DrawerHeader: DrawerSlotComponent<DrawerHeaderProps> = ({
  className,
  actions,
  children,
  ...props
}) => {
  const chrome = useContext(DrawerChromeContext)
  useLayoutEffect(() => chrome.registerHeader(), [chrome])

  return (
    <div
      data-drawer-header=""
      className={cn(
        'flex shrink-0 items-start justify-between gap-3 border-b border-gray-100 bg-white px-4 py-3.5 sm:px-6 sm:py-4',
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 flex-1 flex-col space-y-1 text-start">
        {children}
      </div>
      <DrawerChromeActions
        actions={actions}
        hideClose={chrome.hideClose}
        maximizable={chrome.maximizable}
        maximized={chrome.maximized}
        toggleMaximized={chrome.toggleMaximized}
        className="-me-1 -mt-0.5"
      />
    </div>
  )
}
DrawerHeader.__nxDrawerSlot = 'header'
DrawerHeader.displayName = 'DrawerHeader'

export interface DrawerBodyProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Scroll behavior for the body pane. Defaults to 'y'. */
  scroll?: DialogBodyScroll
  /** Padding preset. Use 'none' for split views, edge-to-edge tables, or media previews. */
  padding?: DialogBodyPadding
}

export const DrawerBody: DrawerSlotComponent<DrawerBodyProps> = ({
  className,
  scroll = 'y',
  padding = 'default',
  ...props
}) => (
  <div
    data-drawer-body=""
    className={cn(
      'flex-1 min-h-0 min-w-0 break-words',
      DRAWER_BODY_SCROLL_CLASS[scroll],
      DRAWER_BODY_PADDING_CLASS[padding],
      className,
    )}
    {...props}
  />
)
DrawerBody.__nxDrawerSlot = 'body'
DrawerBody.displayName = 'DrawerBody'

export interface DrawerFooterProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Optional status or helper content aligned to the start of the fixed footer bar. */
  start?: React.ReactNode
}

export const DrawerFooter: DrawerSlotComponent<DrawerFooterProps> = ({
  className,
  start,
  children,
  ...props
}) => (
  <div
    data-drawer-footer=""
    className={cn(
      'flex shrink-0 flex-wrap items-center gap-2 border-t border-gray-100 bg-gray-50/60 px-4 py-3 sm:px-6',
      start ? 'justify-between' : 'justify-end',
      className,
    )}
    {...props}
  >
    {start && <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-gray-500">{start}</div>}
    <div className="ms-auto flex flex-wrap items-center justify-end gap-2">
      {children}
    </div>
  </div>
)
DrawerFooter.__nxDrawerSlot = 'footer'
DrawerFooter.displayName = 'DrawerFooter'

export const DrawerTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn('text-lg font-semibold leading-snug text-gray-900 break-words', className)}
    {...props}
  />
))
DrawerTitle.displayName = 'DrawerTitle'

export const DrawerDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn('text-sm text-gray-500 break-words', className)}
    {...props}
  />
))
DrawerDescription.displayName = 'DrawerDescription'
