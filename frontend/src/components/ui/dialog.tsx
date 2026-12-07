import React, { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Maximize2, Minimize2, X } from 'lucide-react'
import { cn } from '../../lib/utils'
import { useDialogLayer } from '../../lib/dialog-stack'
import { useI18n } from '../../contexts/i18n-context'

export const Dialog = DialogPrimitive.Root
export const DialogTrigger = DialogPrimitive.Trigger
export const DialogClose = DialogPrimitive.Close

export type DialogSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full'
export type DialogBodyScroll = 'y' | 'both' | 'none'
export type DialogBodyPadding = 'default' | 'compact' | 'none'

type DialogSlot = 'header' | 'body' | 'footer'

type DialogSlotComponent<P> = React.FC<P> & {
  __nxDialogSlot?: DialogSlot
}

const DIALOG_SIZE_CLASS: Record<DialogSize, string> = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  '2xl': 'max-w-6xl',
  full: 'max-w-[calc(100vw-1.5rem)] sm:max-w-[calc(100vw-2rem)] h-[calc(100dvh-1.5rem)] sm:h-[calc(100dvh-2rem)]',
}

const DIALOG_BODY_SCROLL_CLASS: Record<DialogBodyScroll, string> = {
  y: 'overflow-y-auto overflow-x-hidden overscroll-contain',
  both: 'overflow-auto overscroll-contain',
  none: 'overflow-hidden',
}

const DIALOG_BODY_PADDING_CLASS: Record<DialogBodyPadding, string> = {
  default: 'px-4 py-4 sm:px-6',
  compact: 'px-4 py-3 sm:px-5',
  none: 'p-0',
}

interface DialogChromeContextValue {
  hideClose: boolean
  maximizable: boolean
  maximized: boolean
  toggleMaximized: () => void
  registerHeader: () => () => void
}

const defaultChromeContext: DialogChromeContextValue = {
  hideClose: false,
  maximizable: false,
  maximized: false,
  toggleMaximized: () => {},
  registerHeader: () => () => {},
}

const DialogChromeContext = createContext<DialogChromeContextValue>(defaultChromeContext)

function getSlot(node: React.ReactNode): DialogSlot | undefined {
  if (!React.isValidElement(node)) return undefined
  return (node.type as { __nxDialogSlot?: DialogSlot }).__nxDialogSlot
}

function hasDescendantSlot(nodes: React.ReactNode, target: DialogSlot): boolean {
  for (const child of React.Children.toArray(nodes)) {
    if (!React.isValidElement(child)) continue
    if (child.type === DialogPrimitive.Root || child.type === DialogContent) continue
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

const DialogChromeActions: React.FC<{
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
          data-dialog-maximize=""
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          {maximized ? <Minimize2 className="h-4 w-4" aria-hidden="true" /> : <Maximize2 className="h-4 w-4" aria-hidden="true" />}
        </button>
      )}
      {!hideClose && (
        <DialogPrimitive.Close
          aria-label={t('ui.close')}
          title={t('ui.close')}
          data-dialog-close=""
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

export type DialogContentProps = React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
  hideClose?: boolean
  /** Semantic width preset; defaults to 'md' (max-w-lg). */
  size?: DialogSize
  /** Adds a maximize/restore toggle button to the header bar for large views. */
  maximizable?: boolean
  /** Initial maximized state when uncontrolled. */
  defaultMaximized?: boolean
  /** Controlled maximized state. */
  maximized?: boolean
  /** Called when maximized state toggles. */
  onMaximizedChange?: (maximized: boolean) => void
}

// Mounted inside DialogPrimitive.Portal so closed dialogs never enter the layer
// stack; works identically for controlled and uncontrolled Radix Dialogs.
const DialogLayerBody = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  DialogContentProps
>(({
  className,
  style,
  children,
  hideClose = false,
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

  const chromeValue = useMemo<DialogChromeContextValue>(() => ({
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
          <DialogBody data-dialog-auto-body="true" className="space-y-4">
            {bodyNodes}
          </DialogBody>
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
        data-dialog-size={size}
        data-dialog-maximized={maximized ? 'true' : 'false'}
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
          'fixed flex min-w-0 flex-col bg-white shadow-xl',
          !maximized && 'left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-xl border border-gray-200 w-[calc(100vw-1.5rem)] sm:w-[calc(100vw-2rem)] max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2rem)]',
          !maximized && DIALOG_SIZE_CLASS[size],
          className,
          // Keep the outer shell non-scrollable and edge-flush even if legacy callers pass overflow-y-auto or padding.
          'overflow-hidden p-0',
          maximized && 'inset-0 left-0 top-0 translate-x-0 translate-y-0 w-full sm:w-full h-full sm:h-full max-w-none sm:max-w-none max-h-none sm:max-h-none rounded-none border-0',
        )}
        {...props}
      >
        <DialogChromeContext.Provider value={chromeValue}>
          {renderedChildren}
          {showFallbackChrome && (
            <DialogChromeActions
              hideClose={hideClose}
              maximizable={maximizable}
              maximized={maximized}
              toggleMaximized={toggleMaximized}
              className="absolute end-3 top-3 z-10 rounded-md bg-white/85 p-0.5 backdrop-blur-sm"
            />
          )}
        </DialogChromeContext.Provider>
      </DialogPrimitive.Content>
    </>
  )
})
DialogLayerBody.displayName = 'DialogLayerBody'

export const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  DialogContentProps
>((props, ref) => (
  <DialogPrimitive.Portal>
    <DialogLayerBody {...props} ref={ref} />
  </DialogPrimitive.Portal>
))
DialogContent.displayName = 'DialogContent'

export interface DialogHeaderProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Extra controls placed next to the maximize/close buttons in the fixed header bar. */
  actions?: React.ReactNode
}

export const DialogHeader: DialogSlotComponent<DialogHeaderProps> = ({
  className,
  actions,
  children,
  ...props
}) => {
  const chrome = useContext(DialogChromeContext)
  useLayoutEffect(() => chrome.registerHeader(), [chrome])

  return (
    <div
      data-dialog-header=""
      className={cn(
        'flex shrink-0 items-start justify-between gap-3 border-b border-gray-100 bg-white px-4 py-3.5 sm:px-6 sm:py-4',
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 flex-1 flex-col space-y-1 text-start">
        {children}
      </div>
      <DialogChromeActions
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
DialogHeader.__nxDialogSlot = 'header'
DialogHeader.displayName = 'DialogHeader'

export interface DialogBodyProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Scroll behavior for the body pane. Defaults to 'y' (vertical scroll only; keep horizontal scroll on local wide blocks). */
  scroll?: DialogBodyScroll
  /** Padding preset. Use 'none' for split views, edge-to-edge tables, or media previews. */
  padding?: DialogBodyPadding
}

export const DialogBody: DialogSlotComponent<DialogBodyProps> = ({
  className,
  scroll = 'y',
  padding = 'default',
  ...props
}) => (
  <div
    data-dialog-body=""
    className={cn(
      'flex-1 min-h-0 min-w-0 break-words',
      DIALOG_BODY_SCROLL_CLASS[scroll],
      DIALOG_BODY_PADDING_CLASS[padding],
      className,
    )}
    {...props}
  />
)
DialogBody.__nxDialogSlot = 'body'
DialogBody.displayName = 'DialogBody'

export interface DialogFooterProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Optional status or helper content aligned to the start of the fixed footer bar. */
  start?: React.ReactNode
}

export const DialogFooter: DialogSlotComponent<DialogFooterProps> = ({
  className,
  start,
  children,
  ...props
}) => (
  <div
    data-dialog-footer=""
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
DialogFooter.__nxDialogSlot = 'footer'
DialogFooter.displayName = 'DialogFooter'

export const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn('text-lg font-semibold leading-snug text-gray-900 break-words', className)}
    {...props}
  />
))
DialogTitle.displayName = 'DialogTitle'

export const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn('text-sm text-gray-500 break-words', className)}
    {...props}
  />
))
DialogDescription.displayName = 'DialogDescription'
