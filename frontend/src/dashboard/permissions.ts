import { useEffect, useState } from 'react'
import { api } from '../lib/api'

/** 'all' for a super role, otherwise the set of permission keys. Empty until loaded. */
export type Granted = 'all' | Set<string>

export interface PermissionsState {
  granted: Granted
  loaded: boolean
}

let cached: Promise<Granted> | null = null
let resolved: Granted | null = null
let generation = 0

const load = (): Promise<Granted> => {
  if (cached) return cached
  const currentGen = generation
  const promise = api.get<{ all: boolean; granted: string[] }>('/auth/permissions')
    .then(res => {
      const value: Granted = res.all ? 'all' : new Set(res.granted)
      if (generation === currentGen) resolved = value
      return value
    })
    .catch(() => {
      if (generation === currentGen) {
        cached = null
        resolved = null
      }
      return new Set<string>()
    })
  cached = promise
  return promise
}

/** Forget the cached answer, e.g. after signing in as someone else. */
export const resetPermissions = () => {
  generation += 1
  cached = null
  resolved = null
}

/**
 * Returns both the granted permissions and whether `/auth/permissions` has settled.
 * Once resolved, subsequent mounts read the cached snapshot synchronously so
 * permission-gated pages never flash a false "forbidden" state.
 */
export function useMyPermissionsState(): PermissionsState {
  const [state, setState] = useState<PermissionsState>(() =>
    resolved !== null
      ? { granted: resolved, loaded: true }
      : { granted: new Set(), loaded: false },
  )
  useEffect(() => {
    if (resolved !== null) {
      const current = resolved
      setState(prev => (prev.loaded && prev.granted === current ? prev : { granted: current, loaded: true }))
      return
    }
    let active = true
    const gen = generation
    load().then(value => {
      if (active && generation === gen) {
        setState(prev => (prev.loaded && prev.granted === value ? prev : { granted: value, loaded: true }))
      }
    })
    return () => { active = false }
  }, [])
  return state
}

export function useMyPermissions(): Granted {
  return useMyPermissionsState().granted
}
