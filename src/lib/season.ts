import type { Ticket, TicketResult, WeekRef } from '../types.ts'
import { ticketResult } from './tickets.ts'
import { DEFAULT_BUY_IN } from './validate.ts'

const HOUR = 3_600_000
const DAY = 24 * HOUR
export const REGULAR_SEASON_WEEKS = 18

/** NFL weeks run Tuesday to Monday, and week 1 follows Labor Day, the first Monday of September. */
export function weekStart(season: number, week: number): number {
  const september = new Date(Date.UTC(season, 8, 1))
  const laborDay = september.getTime() + ((8 - september.getUTCDay()) % 7) * DAY
  return laborDay + DAY + (week - 1) * 7 * DAY
}

/** Sunday at 1 PM Eastern, when the ticket has to be in. */
export const ticketDeadline = (season: number, week: number) => weekStart(season, week) + 5 * DAY + 18 * HOUR

export interface TicketWeek {
  season: number
  week: number
  /** The kickoff Sunday, to help find an old screenshot. */
  sunday: number
  status: TicketResult | 'missing' | 'due'
  tickets: Ticket[]
  hits: number
  /** Picks with a result. Refunds don't count. */
  settled: number
}

/** Every regular-season week so far, with the group's ticket or the lack of one. Personal $5 parlays don't count. */
export function ticketWeeks(tickets: Ticket[], current: WeekRef, now: number): TicketWeek[] {
  const { season, seasonType } = current
  if (seasonType !== 2 && seasonType !== 3) return []
  return Array.from({ length: seasonType === 3 ? REGULAR_SEASON_WEEKS : current.week }, (_, index) => {
    const week = index + 1
    const own = tickets.filter((ticket) => ticket.season === season && ticket.seasonType === 2 && ticket.week === week && ticket.stake > DEFAULT_BUY_IN)
    const results = own.flatMap(({ legs }) => legs.map(({ result }) => result))
    const hits = results.filter((result) => result === 'hit').length
    const deadline = ticketDeadline(season, week)
    return {
      season, week, sunday: deadline, tickets: own, hits, settled: hits + results.filter((result) => result === 'miss').length,
      status: own[0] ? ticketResult(own[0].legs) : now < deadline ? 'due' : 'missing',
    }
  })
}
