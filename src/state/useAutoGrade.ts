import { useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { eventsToGrade, gradingQuery, inactivesQuery } from '../api/queries.ts'
import { eventsToConfirm, livePick, type LivePick } from '../lib/tickets.ts'
import type { Leg } from '../types.ts'
import { useBotStyleTickets, useBotTickets, useGroupTickets, usePersonalTickets } from './tickets.ts'

const currentMinute = () => Math.floor(Date.now() / 60_000) * 60_000

function subscribeToClock(listener: () => void) {
  const timer = setInterval(listener, 15_000)
  return () => clearInterval(timer)
}

/** The current time, to the minute. */
export function useClock(): number {
  return useSyncExternalStore(subscribeToClock, currentMinute)
}

function useGrading() {
  const { tickets } = useGroupTickets()
  const { tickets: bots } = useBotTickets()
  const { tickets: styles } = useBotStyleTickets()
  const { tickets: personal } = usePersonalTickets()
  const now = useClock()
  return { tickets, now, query: gradingQuery(eventsToGrade([...tickets, ...bots, ...styles, ...personal], now)) }
}

/** Looks up results for legs whose games have started. */
export function useAutoGrade() {
  const { tickets, now, query } = useGrading()
  const { data, isFetching, error, refetch } = useQuery(query)
  return { waiting: eventsToGrade(tickets, now).length, isFetching, failed: data?.failed ?? 0, live: data?.live ?? [], error, refetch }
}

/** Only reads what the app's own check found. Dozens of rows use this, and each would otherwise ask ESPN on its own timer. */
const useLiveGames = () => useQuery({ ...useGrading().query, refetchInterval: false, refetchOnMount: false, refetchOnWindowFocus: false, refetchOnReconnect: false }).data?.live ?? []

/** Whether a placed pick's player has been ruled out of a game that is about to start. */
export function useIsRuledOut(): (leg: Leg) => boolean {
  const { tickets: group } = useGroupTickets()
  const { tickets: personal } = usePersonalTickets()
  const events = eventsToConfirm([...group, ...personal], useClock())
  const { data } = useQuery(inactivesQuery(events))
  return ({ playerId, eventId, result }) => result === 'pending' && playerId !== null && events.includes(eventId ?? '') && data?.has(playerId) === true
}

/** How a pick is doing while its game is being played. */
export function useLivePick(): (leg: Leg) => LivePick | null {
  const live = useLiveGames()
  return (leg) => livePick(leg, live)
}
