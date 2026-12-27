import { useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { eventsToGrade, gradingQuery } from '../api/queries.ts'
import { livePick, type LivePick } from '../lib/tickets.ts'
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

/** Looks up results for legs whose games have started. */
export function useAutoGrade() {
  const { tickets } = useGroupTickets()
  const { tickets: bots } = useBotTickets()
  const { tickets: styles } = useBotStyleTickets()
  const { tickets: personal } = usePersonalTickets()
  const now = useClock()
  const { data, isFetching, error, refetch } = useQuery(gradingQuery(eventsToGrade([...tickets, ...bots, ...styles, ...personal], now)))
  return { waiting: eventsToGrade(tickets, now).length, isFetching, failed: data?.failed ?? 0, live: data?.live ?? [], error, refetch }
}

/** How a pick is doing while its game is being played. */
export function useLivePick(): (leg: Leg) => LivePick | null {
  const { live } = useAutoGrade()
  return (leg) => livePick(leg, live)
}
