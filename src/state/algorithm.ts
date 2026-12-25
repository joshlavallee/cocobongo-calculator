import { useSyncExternalStore } from 'react'
import { parseAlgorithm } from '../lib/validate.ts'
import type { Algorithm } from '../types.ts'

const KEY = 'coco-bongo:data'

function readSaved(): Record<string, unknown> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return typeof saved === 'object' && saved !== null ? { ...saved } : {}
  } catch {
    return {}
  }
}

let algorithm = parseAlgorithm(readSaved().algorithm)
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Each person's own slider settings, kept in their browser. */
export const useAlgorithm = (): Algorithm => useSyncExternalStore(subscribe, () => algorithm)

/** Returns false when the browser won't store it, in which case it lasts until the page closes. */
export function saveAlgorithm(next: Algorithm): boolean {
  algorithm = next
  listeners.forEach((listener) => listener())
  try {
    // Anything an earlier version stored beside it is left as it was.
    localStorage.setItem(KEY, JSON.stringify({ ...readSaved(), algorithm: next }))
    return true
  } catch {
    return false
  }
}
