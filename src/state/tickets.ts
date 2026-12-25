import { use, useSyncExternalStore } from 'react'
import { groupTickets, type GroupTickets } from './groupTickets.ts'

/** The group's tickets, which ship with the site. Suspends until they have loaded. */
export function useGroupTickets(): GroupTickets {
  use(groupTickets.ready)
  return useSyncExternalStore(groupTickets.subscribe, groupTickets.getSnapshot)
}
