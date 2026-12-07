import React from 'react'
import { Button } from './button'
import { Alert } from './alert'
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from './dialog'
import { useI18n } from '../../contexts/i18n-context'

export interface ConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void | Promise<void>
  title?: React.ReactNode
  description?: React.ReactNode
  confirmLabel?: React.ReactNode
  /** Red confirm button for deletes and other irreversible actions. */
  destructive?: boolean
  busy?: boolean
  error?: string
}

/** Yes/no prompt. Use this instead of window.confirm and hand-built delete dialogs. */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open, onOpenChange, onConfirm, title, description, confirmLabel, destructive, busy, error,
}) => {
  const { t } = useI18n()
  return (
    <Dialog open={open} onOpenChange={v => !busy && onOpenChange(v)}>
      <DialogContent size="sm">
        <DialogHeader><DialogTitle>{title ?? t('common.confirm_delete')}</DialogTitle></DialogHeader>
        <DialogBody className="space-y-3">
          {description && <p className="text-sm text-gray-500">{description}</p>}
          {error && <Alert>{error}</Alert>}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>{t('common.cancel')}</Button>
          <Button variant={destructive ? 'destructive' : 'default'} onClick={() => void onConfirm()} disabled={busy}>
            {confirmLabel ?? t('common.confirm_delete')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
