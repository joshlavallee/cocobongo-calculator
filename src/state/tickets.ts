import { use, useSyncExternalStore } from 'react'
import { botTickets, groupTickets, type GroupTickets } from './groupTickets.ts'

/** The group's tickets, which ship with the site. Suspends until they have loaded. */
export function useGroupTickets(): GroupTickets {
  use(groupTickets.ready)
  return useSyncExternalStore(groupTickets.subscribe, groupTickets.getSnapshot)
}

export function useBotTickets(): GroupTickets {
  use(botTickets.ready)
  return useSyncExternalStore(botTickets.subscribe, botTickets.getSnapshot)
}
