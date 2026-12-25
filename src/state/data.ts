import { use, useMemo, useSyncExternalStore } from 'react'
import { withGroupTickets } from '../lib/slipTicket.ts'
import type { AppData } from '../types.ts'
import { createDataStore } from './dataStore.ts'
import { groupTickets } from './groupTickets.ts'
import { browserStorage } from './storage.ts'

export const dataStore = createDataStore(browserStorage('coco-bongo:data'))

/** Only what this browser has saved. Suspends until it has loaded. */
export function useSavedData(): AppData {
  use(dataStore.ready)
  return useSyncExternalStore(dataStore.subscribe, dataStore.getSnapshot)
}

export function useGroupTickets() {
  use(groupTickets.ready)
  return useSyncExternalStore(groupTickets.subscribe, groupTickets.getSnapshot)
}

/** Saved data plus the group tickets that ship with the site. */
export function useAppData(): AppData {
  const saved = useSavedData()
  const { tickets } = useGroupTickets()
  return useMemo(() => ({ ...saved, tickets: withGroupTickets(saved.tickets, tickets) }), [saved, tickets])
}
