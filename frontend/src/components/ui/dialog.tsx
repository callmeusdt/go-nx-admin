import React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { cn } from '../../lib/utils'
import { useDialogLayer } from '../../lib/dialog-stack'
import { useI18n } from '../../contexts/i18n-context'

export const Dialog = DialogPrimitive.Root
export const DialogTrigger = DialogPrimitive.Trigger
export const DialogClose = DialogPrimitive.Close

type DialogContentProps = React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
  hideClose?: boolean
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
  hideClose,
  onEscapeKeyDown,
  onPointerDownOutside,
  onInteractOutside,
  ...props
}, ref) => {
  const { t } = useI18n()
  const layer = useDialogLayer()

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
          'fixed left-[50%] top-[50%] translate-x-[-50%] translate-y-[-50%] flex w-full max-w-lg flex-col gap-4 bg-white rounded-xl p-6 shadow-xl border',
          className,
        )}
        {...props}
      >
        {children}
        {!hideClose && (
          <DialogPrimitive.Close aria-label={t('ui.close')} className="absolute right-4 top-4 rounded-sm opacity-70 hover:opacity-100">
            <X className="h-4 w-4" />
          </DialogPrimitive.Close>
        )}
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

export const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('-mx-6 -mt-6 flex flex-col space-y-1.5 border-b border-gray-100 px-6 py-4 pr-12 text-center sm:text-left', className)} {...props} />
)

export const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title ref={ref} className={cn('text-lg font-semibold', className)} {...props} />
))
DialogTitle.displayName = 'DialogTitle'

export const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn('text-sm text-gray-500', className)} {...props} />
))
DialogDescription.displayName = 'DialogDescription'
