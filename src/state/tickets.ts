import { use, useMemo, useSyncExternalStore } from 'react'
import { legsByStyle, type StyleLegs } from '../lib/botHistory.ts'
import type { WeekRef } from '../types.ts'
import { botStyleTickets, botTickets, groupTickets, personalTickets, type GroupTickets, type PersonalTickets } from './groupTickets.ts'

/** The group's tickets, which ship with the site. Suspends until they have loaded. */
export function useGroupTickets(): GroupTickets {
  use(groupTickets.ready)
  return useSyncExternalStore(groupTickets.subscribe, groupTickets.getSnapshot)
}

export function useBotTickets(): GroupTickets {
  use(botTickets.ready)
  return useSyncExternalStore(botTickets.subscribe, botTickets.getSnapshot)
}

export function useBotStyleTickets(): GroupTickets {
  use(botStyleTickets.ready)
  return useSyncExternalStore(botStyleTickets.subscribe, botStyleTickets.getSnapshot)
}

/** Every style's saved picks for one week. */
export function useBotWeek(ref: WeekRef): StyleLegs {
  const { tickets: best } = useBotTickets()
  const { tickets: others } = useBotStyleTickets()
  return useMemo(() => legsByStyle([...best, ...others], ref), [best, others, ref])
}

export function usePersonalTickets(): PersonalTickets {
  use(personalTickets.ready)
  return useSyncExternalStore(personalTickets.subscribe, personalTickets.getSnapshot)
}
