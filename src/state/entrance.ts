import { useSyncExternalStore } from 'react'

const KEY = 'coco-bongo:entrance'
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

const wasOff = () => { try { return localStorage.getItem(KEY) === 'off' } catch { return false } }
let isOn = !wasOff()

/** Whether the opening animation plays when the site is opened. On until someone turns it off, and remembered on this device. */
export const isEntranceOn = () => isOn
export const useEntranceOn = () => useSyncExternalStore(subscribe, isEntranceOn)

export function toggleEntrance() {
  isOn = !isOn
  try { localStorage.setItem(KEY, isOn ? 'on' : 'off') } catch { /* It lasts until the page closes. */ }
  listeners.forEach((listener) => listener())
}
