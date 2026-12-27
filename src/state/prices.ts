import { useSyncExternalStore } from 'react'
import type { Prop } from '../lib/model/candidates.ts'

const KEY = 'coco-bongo:prices'
/** Games are over long before this, so their prices are dropped. */
const KEPT_FOR = 10 * 86_400_000

/** Decimal odds, and when they were typed. */
export interface SavedPrice { price: number; at: number }
export type Prices = Record<string, SavedPrice>

export const priceKey = (prop: Pick<Prop, 'key'>, line: number) => `${prop.key}|${line}`

const isPrice = (entry: unknown): entry is SavedPrice => {
  const { price, at } = (entry ?? {}) as Partial<SavedPrice>
  return typeof price === 'number' && price > 1 && typeof at === 'number' && Date.now() - at < KEPT_FOR
}
function saved(): Prices {
  try { return Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Prices).filter(([, entry]) => isPrice(entry))) } catch { return {} }
}
let current = saved()

const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Bet365 prices typed into the price checker. They stay on this device. */
export const usePrices = () => useSyncExternalStore(subscribe, () => current)

/** Null forgets the price. */
export function savePrice(key: string, price: number | null) {
  const next = { ...current }
  delete next[key]
  if (price !== null) next[key] = { price, at: Date.now() }
  current = next
  try { localStorage.setItem(KEY, JSON.stringify(current)) } catch { /* It lasts until the page closes. */ }
  listeners.forEach((listener) => listener())
}
