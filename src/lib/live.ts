import type { Leg } from '../types.ts'
import { FIT } from './model/candidates.ts'
import { allHappen, shareBelow, type Part } from './model/links.ts'
import { expectedChance } from './model/groupRecord.ts'
import { isModelled } from './model/markets.ts'
import { chanceOfReaching, meanForLine } from './model/projection.ts'
import type { LivePick } from './tickets.ts'

const QUARTER = 15
/** How much of the game is left, from ESPN's "8:22 - 3rd". Overtime is short, and adds little. */
export function shareLeft(statusText: string): number {
  if (/half/i.test(statusText)) return 0.5
  if (/\bOT\b/i.test(statusText)) return 0.04
  const quarter = Number(/([1-4])(?:st|nd|rd|th)/i.exec(statusText)?.[1])
  if (!quarter) return 1
  const [, minutes, seconds] = /(\d+):(\d{2})/.exec(statusText) ?? []
  const left = /end/i.test(statusText) ? 0 : minutes === undefined ? QUARTER : Number(minutes) + Number(seconds) / 60
  return Math.min(1, ((4 - quarter) * QUARTER + left) / (4 * QUARTER))
}

/** Both teams' points land about this far from the line. */
const POINTS_SPREAD = 13.5
const ALMOST = 0.985

/** The chance a pick still gets there. Tested on 2026 halftimes: when it said 68%, it happened 71% of the time. */
export function pickChance(leg: Leg, live: LivePick | null): number {
  if (leg.result === 'hit') return 1
  if (leg.result === 'miss') return 0
  const before = expectedChance(leg) ?? 0.5
  if (!live) return before
  if (live.isLost) return 0
  // Yards can still be lost.
  if (live.reached) return ALMOST
  const left = shareLeft(live.statusText)
  const needed = leg.line - live.actual
  const start = leg.isUnder ? 1 - before : before
  const over = (() => {
    if (needed <= 0) return 1
    if (left <= 0) return 0
    if (leg.market === 'total') return 1 - shareBelow((needed - 0.5 - (leg.line - 0.5) * left) / (POINTS_SPREAD * Math.sqrt(left)))
    const fit = isModelled(leg.market) && leg.position ? FIT[`${leg.market}:${leg.position}`] : undefined
    // One play decides a longest catch or run, so only the number of chances left matters.
    if (!fit || leg.market === 'longRec' || leg.market === 'longRush') return 1 - (1 - start) ** left
    return chanceOfReaching(fit, meanForLine(fit, leg.line, start) * left, needed)
  })()
  return leg.isUnder ? 1 - over : over
}

/** The chance the whole ticket had before any of it started, whatever happened since. */
export const startingChance = (legs: Leg[]) => ticketChance(legs.map((leg) => (leg.result === 'void' ? leg : { ...leg, result: 'pending' })), () => null)

/** The chance the whole ticket wins. Picks in one game are linked, and refunded ones drop out. */
export function ticketChance(legs: Leg[], liveOf: (leg: Leg) => LivePick | null): number {
  const counted = legs.filter(({ result }) => result !== 'void')
  if (counted.length === 0) return 0
  const parts = counted.map((leg) => ({ eventId: leg.eventId ?? leg.id, part: { chance: pickChance(leg, liveOf(leg)), market: leg.market, position: leg.position, playerId: leg.playerId, team: leg.teamAbbreviation, isUnder: leg.isUnder } satisfies Part }))
  return [...Map.groupBy(parts, ({ eventId }) => eventId).values()].reduce((product, game) => product * allHappen(game.map(({ part }) => part)), 1)
}
