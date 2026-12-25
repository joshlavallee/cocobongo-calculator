import type { Leg, Ticket } from '../types.ts'
import { expectedChance } from './model/groupRecord.ts'
import { LEG_MARKETS, MARKET_IDS, MARKETS } from './model/markets.ts'
import { typicalChance } from './model/candidates.ts'
import type { NflData, PlayerLog } from './model/nflFile.ts'

/** A settled leg with the facts of the game it was played in, when we have them. */
export interface SettledLeg { leg: Leg; ticket: Ticket; hit: boolean; log: PlayerLog | null }

export function settledLegs(tickets: Ticket[], data: NflData | undefined): SettledLeg[] {
  return tickets.flatMap((ticket) =>
    ticket.legs
      .filter((leg) => leg.result === 'hit' || leg.result === 'miss')
      .map((leg) => ({
        leg, ticket, hit: leg.result === 'hit',
        log: (leg.playerId && ticket.seasonType === 2 && data?.byId.get(leg.playerId)?.logs.find((log) => log.season === ticket.season && log.week === ticket.week)) || null,
      })),
  )
}

function conditionLabel({ log }: SettledLeg): string {
  if (!log) return 'Not known'
  if (log.roof) return 'Indoors'
  if (!log.weather) return 'Not known'
  if (log.weather.snow) return 'Snow'
  if (log.weather.precipitationMm >= 0.1) return 'Rain'
  return log.weather.windMph >= 12 ? 'Windy and dry' : 'Calm and dry'
}

const ODDS_RANGES = [
  { label: '-300 and shorter', upTo: -300 },
  { label: '-299 to -150', upTo: -150 },
  { label: '-149 to +149', upTo: 149 },
  { label: '+150 to +299', upTo: 299 },
  { label: '+300 to +599', upTo: 599 },
]
const oddsRangeLabel = (odds: number) => ODDS_RANGES.find(({ upTo }) => odds <= upTo)?.label ?? '+600 and longer'

export const DIMENSIONS = {
  market: { label: 'Prop', of: ({ leg }: SettledLeg) => LEG_MARKETS[leg.market].label },
  position: { label: 'Position', of: ({ leg }: SettledLeg) => leg.position ?? 'Unknown' },
  player: { label: 'Player', of: ({ leg }: SettledLeg) => (leg.market === 'total' ? 'Not a player' : leg.playerName) },
  team: { label: 'Team', of: ({ leg }: SettledLeg) => leg.teamAbbreviation ?? 'Unknown' },
  opponent: { label: 'Against', of: ({ leg }: SettledLeg) => leg.opponentAbbreviation ?? 'Unknown' },
  odds: { label: 'Odds', of: ({ leg }: SettledLeg) => (leg.odds === null ? 'Not recorded' : oddsRangeLabel(leg.odds)) },
  conditions: { label: 'Weather', of: conditionLabel },
  venue: { label: 'Home or away', of: ({ log }: SettledLeg) => (log ? (log.home ? 'Home' : 'Away') : 'Not known') },
} as const
export type DimensionId = keyof typeof DIMENSIONS

export interface RecordRow {
  label: string
  picks: number
  hits: number
  hitRate: number
  /** What the odds or our estimates said to expect. */
  expected: number | null
  /** Where the true hit rate probably lies, given how few picks there are (80% interval). */
  low: number
  high: number
}

export function likelyRange(hits: number, picks: number): { low: number; high: number } {
  const z = 1.28
  const rate = hits / picks
  const centre = (rate + z ** 2 / (2 * picks)) / (1 + z ** 2 / picks)
  const reach = (z * Math.sqrt((rate * (1 - rate)) / picks + z ** 2 / (4 * picks ** 2))) / (1 + z ** 2 / picks)
  return { low: Math.max(0, centre - reach), high: Math.min(1, centre + reach) }
}

export function breakdown(legs: SettledLeg[], dimension: DimensionId): RecordRow[] {
  return [...Map.groupBy(legs, DIMENSIONS[dimension].of)]
    .map(([label, group]) => {
      const hits = group.filter(({ hit }) => hit).length
      const expected = group.flatMap(({ leg }) => expectedChance(leg) ?? [])
      return {
        label, hits, picks: group.length, hitRate: hits / group.length,
        expected: expected.length === 0 ? null : expected.reduce((sum, chance) => sum + chance, 0) / expected.length,
        ...likelyRange(hits, group.length),
      }
    })
    .sort((first, second) => second.picks - first.picks || second.hitRate - first.hitRate)
}

const MINIMUM_PICKS = 5

/** Patterns strong enough that chance alone is an unlikely explanation, clearest first. */
export function standouts(legs: SettledLeg[]) {
  const dimensions: DimensionId[] = ['market', 'position', 'player', 'conditions', 'venue', 'odds']
  return dimensions
    .flatMap((dimension) => breakdown(legs, dimension).flatMap(({ expected, ...row }) => (expected === null ? [] : [{ dimension, ...row, expected }])))
    .filter((row) => row.picks >= MINIMUM_PICKS && !['Not known', 'Unknown', 'Not recorded'].includes(row.label) && (row.low > row.expected || row.high < row.expected))
    .sort((first, second) => Math.abs(second.hitRate - second.expected) * Math.sqrt(second.picks) - Math.abs(first.hitRate - first.expected) * Math.sqrt(first.picks))
    .slice(0, 6)
}

/** How close each miss came, as a share of the line. Touchdowns and sacks are left out: they are all or nothing. */
export function nearMisses(legs: SettledLeg[]) {
  return legs
    .flatMap(({ leg, ticket, hit }) => (hit || leg.actual === null || leg.market === 'td' || leg.market === 'sacks' ? [] : [{ leg, ticket, share: Math.max(0, leg.actual) / leg.line }]))
    .sort((first, second) => second.share - first.share)
}

/** Lost tickets by how many legs let them down. */
export function missesPerTicket(tickets: Ticket[]) {
  const counts = [1, 2, 3, 4].map((misses) => ({ misses, tickets: 0 }))
  for (const ticket of tickets) {
    if (ticket.legs.some((leg) => leg.result === 'pending')) continue
    const misses = ticket.legs.filter((leg) => leg.result === 'miss').length
    if (misses > 0) counts[Math.min(misses, 4) - 1]!.tickets += 1
  }
  return counts
}

/** The chance a safer line should have, from the player's form going into that week. */
export const SAFE_CHANCE = 0.6

/**
 * What the touchdown scorers we picked did in other props: for each one, the highest line we'd have
 * rated at SAFE_CHANCE or better using only earlier games, and whether they reached it.
 */
export function saferProps(legs: SettledLeg[], data: NflData): RecordRow[] {
  const picks = legs.flatMap(({ leg, log, ticket }) => {
    const player = leg.market === 'td' && leg.playerId ? data.byId.get(leg.playerId) : undefined
    // Settled without stats means they played and did nothing.
    return player && ticket.seasonType === 2 ? [{ player, log, ticket }] : []
  })
  return MARKET_IDS.flatMap((id) => {
    const market = MARKETS[id]
    if (id === 'td') return []
    const tries = picks.flatMap(({ player, log, ticket }) => {
      const lines = market.columns.filter((line) => line >= market.lowest).flatMap((line) => {
        const chance = typicalChance(player, id, line, ticket.season, ticket.week)
        return chance !== null && chance >= SAFE_CHANCE ? [{ line, chance }] : []
      })
      const safest = lines.at(-1)
      return safest ? [{ chance: safest.chance, hit: log !== null && market.value(log.line) >= safest.line }] : []
    })
    if (tries.length < MINIMUM_PICKS) return []
    const hits = tries.filter(({ hit }) => hit).length
    return [{
      label: market.label, picks: tries.length, hits, hitRate: hits / tries.length,
      expected: tries.reduce((sum, { chance }) => sum + chance, 0) / tries.length, ...likelyRange(hits, tries.length),
    }]
  }).sort((first, second) => second.hitRate - first.hitRate)
}
