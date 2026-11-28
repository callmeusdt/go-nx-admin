import { useLayoutEffect, useState, useSyncExternalStore } from 'react'

export const DIALOG_BASE_Z = 50
export const DIALOG_Z_STEP = 10
export const FLOATING_DEFAULT_Z = 60

export interface DialogLayerInfo {
  /** 1-based position in the open dialog stack. */
  depth: number
  overlayZ: number
  contentZ: number
  isTopmost: boolean
  count: number
}

let nextId = 1
let stack: number[] = []
const listeners = new Set<() => void>()

function computeFloatingZ(count: number): number {
  if (count <= 0) return FLOATING_DEFAULT_Z
  const topContentZ = DIALOG_BASE_Z + (count - 1) * DIALOG_Z_STEP + 1
  return Math.max(FLOATING_DEFAULT_Z, topContentZ + 5)
}

function syncFloatingVar(): void {
  if (typeof document === 'undefined') return
  document.documentElement.style.setProperty('--nx-floating-z', String(computeFloatingZ(stack.length)))
}

function emit(): void {
  syncFloatingVar()
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function getSnapshot(): number[] {
  return stack
}

function pushDialog(id: number): void {
  if (stack.includes(id)) return
  stack = [...stack, id]
  emit()
}

function removeDialog(id: number): void {
  if (!stack.includes(id)) return
  stack = stack.filter(item => item !== id)
  emit()
}

export function getDialogStackDepth(): number {
  return stack.length
}

/**
 * Registers an open DialogContent in the global LIFO layer stack.
 *
 * Works for both nested JSX dialogs and sibling dialogs regardless of DOM order:
 * each newly opened dialog receives a higher overlay/content z-index, and
 * floating controls (Select, Popover, DropdownMenu, Tooltip, flatpickr) are
 * automatically lifted above the topmost dialog via `--nx-floating-z`.
 */
export function useDialogLayer(): DialogLayerInfo {
  const [id] = useState(() => nextId++)
  const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

  useLayoutEffect(() => {
    pushDialog(id)
    return () => removeDialog(id)
  }, [id])

  const idx = current.indexOf(id)
  const depth = idx >= 0 ? idx + 1 : current.length + 1
  const overlayZ = DIALOG_BASE_Z + (depth - 1) * DIALOG_Z_STEP
  const contentZ = overlayZ + 1
  const isTopmost = idx >= 0 ? idx === current.length - 1 : true

  return {
    depth,
    overlayZ,
    contentZ,
    isTopmost,
    count: idx >= 0 ? current.length : current.length + 1,
  }
}
