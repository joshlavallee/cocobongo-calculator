import { useSyncExternalStore } from 'react'
import { ODDS_FORMATS, type OddsFormat } from '../lib/odds.ts'

const KEY = 'coco-bongo:odds'
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function saved(): OddsFormat {
  try { return ODDS_FORMATS.find((format) => format === localStorage.getItem(KEY)) ?? 'american' } catch { return 'american' }
}
let current = saved()

/** How to write odds everywhere on the site. Remembered on this device. */
export const useOddsFormat = () => useSyncExternalStore(subscribe, () => current)

export const nextFormat = (format: OddsFormat): OddsFormat => ODDS_FORMATS[(ODDS_FORMATS.indexOf(format) + 1) % ODDS_FORMATS.length]!

export function switchOddsFormat() {
  current = nextFormat(current)
  try { localStorage.setItem(KEY, current) } catch { /* It lasts until the page closes. */ }
  listeners.forEach((listener) => listener())
}
