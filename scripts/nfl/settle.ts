import { readFile } from 'node:fs/promises'
import { fetchGameResult, fetchWhoPlayed } from '../../src/api/espn.ts'
import { exitKey, unpackExits, type Exit } from '../../src/lib/exits.ts'
import type { BumFile } from '../../src/lib/bums.ts'
import { simplify } from '../../src/lib/readSlip.ts'
import { weekNumber } from '../../src/lib/season.ts'
import { settleBySnaps } from '../../src/lib/slipTicket.ts'
import { eventsToGrade, eventsToReview, gradeTicket, refundEarlyExits, settleByRoster } from '../../src/lib/tickets.ts'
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
  const row = teamRows.find(({ player }) => simplify(player!) === simplify(leg.playerName))
  return Number(row?.offense_snaps ?? 0) + Number(row?.defense_snaps ?? 0) + Number(row?.st_snaps ?? 0)
}

const rosters = new Map<string, Promise<Map<string, boolean>>>()
function whoPlayed(eventId: string): Promise<Map<string, boolean>> {
  const known = rosters.get(eventId) ?? fetchWhoPlayed(eventId).catch(() => new Map<string, boolean>())
  rosters.set(eventId, known)
  return known
}

/** Who left which game hurt, from the last `npm run bums`. */
let exits: Promise<Map<string, Exit>> | null = null
const loadExits = () => (exits ??= readFile(new URL('../../public/data/bums.json', import.meta.url), 'utf8').then((text) => unpackExits((JSON.parse(text) as BumFile).exits), () => new Map<string, Exit>()))

/** Settles finished games from their box scores, then players without stats from the rosters or snaps, then early injuries. */
export async function settleTicket<Kind extends Ticket>(ticket: Kind, currentSeason: number): Promise<{ ticket: Kind; warnings: string[] }> {
  const checks = await Promise.allSettled(eventsToGrade([ticket], Date.now()).map(resultOf))
  const failed = checks.some(({ status }) => status === 'rejected') ? ["some results couldn't be loaded. Run this again."] : []
  const graded = gradeTicket(ticket, checks.flatMap((result) => (result.status === 'fulfilled' ? result.value : [])))
  const reviewed = settleByRoster(graded, new Map(await Promise.all(eventsToReview([graded]).map(async (eventId) => [eventId, await whoPlayed(eventId)] as const))))
  if (reviewed.legs.some((leg) => leg.needsReview) && !snapCounts.has(ticket.season)) {
    snapCounts.set(ticket.season, await loadSnaps(ticket.season, ticket.season === currentSeason).catch(() => []))
  }
  const settled = settleBySnaps(reviewed, (leg) => snapsFor(reviewed, leg))
  const known = await loadExits()
  return { ticket: refundEarlyExits(settled.ticket, (playerId) => known.get(exitKey(playerId, ticket.season, weekNumber(ticket)))), warnings: [...failed, ...settled.warnings] }
}
