import { useSyncExternalStore } from 'react'

export const LOOKS = [{ id: 'glass', label: 'Glass' }, { id: 'paper', label: 'Paper' }, { id: 'classic', label: 'Classic' }] as const
export type Look = (typeof LOOKS)[number]['id']

const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** The page itself remembers the theme. index.html sets it before the first paint, so it never flashes. */
export const useLook = () => useSyncExternalStore(subscribe, () => document.documentElement.dataset.look ?? 'glass')

export function saveLook(look: Look) {
  document.documentElement.dataset.look = look
  try { localStorage.setItem('coco-bongo:look', look) } catch { /* It lasts until the page closes. */ }
  listeners.forEach((listener) => listener())
}
