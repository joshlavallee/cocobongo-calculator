import { useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { eventsToGrade, gradingQuery } from '../api/queries.ts'
import { useGroupTickets } from './tickets.ts'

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
  const eventIds = eventsToGrade(tickets, useClock())
  const { isFetching, error, refetch } = useQuery(gradingQuery(eventIds))
  return { waiting: eventIds.length, isFetching, error, refetch }
}
