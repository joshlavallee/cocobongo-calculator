import type { Ticket, TicketResult, WeekRef } from '../types.ts'
import { ticketResult } from './tickets.ts'

const HOUR = 3_600_000
const DAY = 24 * HOUR
export const REGULAR_SEASON_WEEKS = 18

/** NFL weeks run Tuesday to Monday, and week 1 follows Labor Day, the first Monday of September. */
export function weekStart(season: number, week: number): number {
  const september = new Date(Date.UTC(season, 8, 1))
  const laborDay = september.getTime() + ((8 - september.getUTCDay()) % 7) * DAY
  return laborDay + DAY + (week - 1) * 7 * DAY
}

const PLAYOFF_ROUNDS = ['Wild Card', 'Divisional Round', 'Conference Championships', 'Super Bowl']
export const LAST_WEEK = REGULAR_SEASON_WEEKS + PLAYOFF_ROUNDS.length

/** The stats count straight on into the playoffs: the Wild Card round is week 19. ESPN starts again from 1. */
export const weekNumber = ({ seasonType, week }: Pick<WeekRef, 'seasonType' | 'week'>) => (seasonType === 3 ? REGULAR_SEASON_WEEKS + week : week)
export const weekFromNumber = (season: number, number: number): WeekRef =>
  number > REGULAR_SEASON_WEEKS ? { season, seasonType: 3, week: number - REGULAR_SEASON_WEEKS } : { season, seasonType: 2, week: number }
export const isSameWeek = (first: WeekRef, second: WeekRef | undefined) => first.season === second?.season && weekNumber(first) === weekNumber(second)
export const weekLabel = ({ seasonType, week }: Pick<WeekRef, 'seasonType' | 'week'>) => (seasonType === 3 ? PLAYOFF_ROUNDS[week - 1] : undefined) ?? `Week ${week}`

/** The week number a date falls in. The Super Bowl comes after a week off, which counts as part of its week. */
export function weekNumberOf(time: number, season: number): number | null {
  const number = Math.floor((time - weekStart(season, 1)) / (7 * DAY)) + 1
  return number >= 1 && number <= LAST_WEEK + 1 ? Math.min(number, LAST_WEEK) : null
}

/** Sunday at 1 PM Eastern, when the ticket has to be in. Takes a week number. */
export const ticketDeadline = (season: number, number: number) => weekStart(season, number === LAST_WEEK ? number + 1 : number) + 5 * DAY + 18 * HOUR

export interface TicketWeek extends WeekRef {
  label: string
  /** The kickoff Sunday, to help find an old screenshot. */
  sunday: number
  status: TicketResult | 'missing' | 'due'
  tickets: Ticket[]
  hits: number
  /** Picks with a result. Refunds don't count. */
  settled: number
}

/** Every week so far, playoffs included, with the group's ticket or the lack of one. */
export function ticketWeeks(tickets: Ticket[], current: WeekRef, now: number): TicketWeek[] {
  const { season } = current
  if (current.seasonType !== 2 && current.seasonType !== 3) return []
  return Array.from({ length: Math.min(weekNumber(current), LAST_WEEK) }, (_, index) => {
    const number = index + 1
    const ref = weekFromNumber(season, number)
    const own = tickets.filter((ticket) => ticket.season === season && weekNumber(ticket) === number)
    const results = own.flatMap(({ legs }) => legs.map(({ result }) => result))
    const hits = results.filter((result) => result === 'hit').length
    const deadline = ticketDeadline(season, number)
    return {
      ...ref, label: weekLabel(ref), sunday: deadline, tickets: own, hits, settled: hits + results.filter((result) => result === 'miss').length,
      status: own[0] ? ticketResult(own[0].legs) : now < deadline ? 'due' : 'missing',
    }
  })
}
