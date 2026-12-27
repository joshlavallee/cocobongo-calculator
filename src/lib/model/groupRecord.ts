import type { Leg, Position, Ticket } from '../../types.ts'
import { impliedProbability } from '../odds.ts'
import type { MarketId } from './markets.ts'

interface Tally { hits: number; expected: number; picks: number }
export type GroupRecord = Map<string, Tally>

/** What we thought the chance was, or failing that what the price said. */
export const expectedChance = (leg: Pick<Leg, 'modelProbability' | 'odds'>) => leg.modelProbability ?? (leg.odds === null ? null : impliedProbability(leg.odds) * 0.95)

export function recordFrom(tickets: Ticket[]): GroupRecord {
  const record: GroupRecord = new Map()
  for (const leg of tickets.flatMap((ticket) => ticket.legs)) {
    const expected = expectedChance(leg)
    // An under that hit is a line that wasn't reached, and suggestions are only ever about reaching one.
    if (leg.isUnder || (leg.result !== 'hit' && leg.result !== 'miss') || expected === null) continue
    for (const key of [`market:${leg.market}`, leg.position && `position:${leg.position}`, leg.playerId && `player:${leg.playerId}`]) {
      if (!key) continue
      const tally = record.get(key) ?? { hits: 0, expected: 0, picks: 0 }
      tally.hits += Number(leg.result === 'hit')
      tally.expected += expected
      tally.picks += 1
      record.set(key, tally)
    }
  }
  return record
}

/** Picks needed before a pattern counts for half of what it shows. Most early streaks are luck. */
const PATIENCE = { market: 25, position: 25, player: 10 }
const LARGEST_TILT = 0.12

export function groupTilt(record: GroupRecord, pick: { market: MarketId; position: Position; playerId: string }): number {
  const lean = (key: string, patience: number) => {
    const tally = record.get(key)
    return tally ? (tally.hits - tally.expected) / (tally.picks + patience) : 0
  }
  const total = lean(`market:${pick.market}`, PATIENCE.market) + lean(`position:${pick.position}`, PATIENCE.position) + lean(`player:${pick.playerId}`, PATIENCE.player)
  return Math.max(-LARGEST_TILT, Math.min(LARGEST_TILT, total))
}
