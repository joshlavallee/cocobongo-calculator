import { fetchGameResult } from '../../src/api/espn.ts'
import { simplify } from '../../src/lib/readSlip.ts'
import { weekNumber } from '../../src/lib/season.ts'
import { settleBySnaps } from '../../src/lib/slipTicket.ts'
import { eventsToGrade, gradeTicket } from '../../src/lib/tickets.ts'
import type { GameResult, Leg, Ticket } from '../../src/types.ts'
import { loadSnaps } from './source.ts'

const NFLVERSE_TEAMS: Record<string, string> = { WSH: 'WAS', LAR: 'LA' }
/** Many tickets share a game, so each is only asked for once. */
const results = new Map<string, Promise<GameResult>>()
function resultOf(eventId: string): Promise<GameResult> {
  const known = results.get(eventId) ?? fetchGameResult(eventId)
  results.set(eventId, known)
  return known
}
const snapCounts = new Map<number, Awaited<ReturnType<typeof loadSnaps>>>()

/** Null until the week's snap counts are published. */
function snapsFor(ticket: Ticket, leg: Leg): number | null {
  const team = NFLVERSE_TEAMS[leg.teamAbbreviation ?? ''] ?? leg.teamAbbreviation
  const teamRows = (snapCounts.get(ticket.season) ?? []).filter((row) => row.team === team && row.week === String(weekNumber(ticket)))
  if (teamRows.length === 0) return null
  return Number(teamRows.find((row) => simplify(row.player!) === simplify(leg.playerName))?.offense_snaps ?? 0)
}

/** Settles finished games from their box scores, then players without stats from their snaps. */
export async function settleTicket<Kind extends Ticket>(ticket: Kind, currentSeason: number): Promise<{ ticket: Kind; warnings: string[] }> {
  const checks = await Promise.allSettled(eventsToGrade([ticket], Date.now()).map(resultOf))
  const failed = checks.some(({ status }) => status === 'rejected') ? ["some results couldn't be loaded. Run this again."] : []
  const graded = gradeTicket(ticket, checks.flatMap((result) => (result.status === 'fulfilled' ? result.value : [])))
  if (graded.legs.some((leg) => leg.needsReview) && !snapCounts.has(ticket.season)) {
    snapCounts.set(ticket.season, await loadSnaps(ticket.season, ticket.season === currentSeason).catch(() => []))
  }
  const settled = settleBySnaps(graded, (leg) => snapsFor(graded, leg))
  return { ticket: settled.ticket, warnings: [...failed, ...settled.warnings] }
}
