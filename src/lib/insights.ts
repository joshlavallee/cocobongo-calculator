import type { Leg, Ticket } from '../types.ts'
import { expectedChance } from './model/groupRecord.ts'
import { LEG_MARKETS, MARKET_IDS, MARKETS, type MarketId } from './model/markets.ts'
import { typicalChance } from './model/candidates.ts'
import type { LabelTally, NflData, PlayerHistory, PlayerLog } from './model/nflFile.ts'
import { weekNumber } from './season.ts'
import { ticketResult } from './tickets.ts'

/** A settled leg with the facts of the game it was played in, when we have them. */
export interface SettledLeg {
  leg: Leg; ticket: Ticket; hit: boolean; log: PlayerLog | null
  /** Where the game was. Comes from a teammate when the player has no stats that week. */
  place: Pick<PlayerLog, 'home' | 'roof' | 'weather'> | null
}

const logOf = (player: PlayerHistory | undefined, ticket: Ticket) =>
  player?.logs.find((log) => log.season === ticket.season && log.week === weekNumber(ticket)) ?? null

const teamGame = (season: number, week: number, team: string | null) => `${season}|${week}|${team}`

export function settledLegs(tickets: Ticket[], data: NflData | undefined): SettledLeg[] {
  const places = new Map(data?.players?.flatMap(({ logs }) => logs.map((log) => [teamGame(log.season, log.week, log.team), log] as const)))
  return tickets.flatMap((ticket) =>
    ticket.legs
      .filter((leg) => leg.result === 'hit' || leg.result === 'miss')
      .map((leg) => {
        const log = (leg.playerId && logOf(data?.byId.get(leg.playerId), ticket)) || null
        return { leg, ticket, hit: leg.result === 'hit', log, place: log ?? places.get(teamGame(ticket.season, weekNumber(ticket), leg.teamAbbreviation)) ?? null }
      }),
  )
}

const NO_WEATHER = 'No weather recorded'
const NO_SIDE = 'Game total or defender'
/** Groups that only say something is missing, so they never count as a pattern. */
const GAPS: ReadonlySet<string> = new Set([NO_WEATHER, NO_SIDE, 'Unknown', 'Not recorded'])

function conditionLabel({ place }: SettledLeg): string {
  if (place?.roof) return 'Indoors'
  if (!place?.weather) return NO_WEATHER
  if (place.weather.snow) return 'Snow'
  if (place.weather.precipitationMm >= 0.1) return 'Rain'
  return place.weather.windMph >= 12 ? 'Windy and dry' : 'Calm and dry'
}

const ODDS_RANGES = [
  { label: '-300 and shorter', upTo: -300 },
  { label: '-299 to -150', upTo: -150 },
  { label: '-149 to +149', upTo: 149 },
  { label: '+150 to +299', upTo: 299 },
  { label: '+300 to +599', upTo: 599 },
]
const oddsRangeLabel = (odds: number) => ODDS_RANGES.find(({ upTo }) => odds <= upTo)?.label ?? '+600 and longer'

/** Overs and unders on the same prop are opposite bets. */
export const propLabel = ({ market, isUnder }: Leg) => `${LEG_MARKETS[market].label}${isUnder ? ' (under)' : ''}`

export const DIMENSIONS = {
  market: { label: 'Prop', of: ({ leg }: SettledLeg) => propLabel(leg) },
  position: { label: 'Position', of: ({ leg }: SettledLeg) => leg.position ?? 'Unknown' },
  player: { label: 'Player', of: ({ leg }: SettledLeg) => (leg.market === 'total' ? 'Not a player' : leg.playerName) },
  team: { label: 'Team', of: ({ leg }: SettledLeg) => leg.teamAbbreviation ?? 'Unknown' },
  opponent: { label: 'Against', of: ({ leg }: SettledLeg) => leg.opponentAbbreviation ?? 'Unknown' },
  odds: { label: 'Odds', of: ({ leg }: SettledLeg) => (leg.odds === null ? 'Not recorded' : oddsRangeLabel(leg.odds)) },
  conditions: { label: 'Weather', of: conditionLabel },
  venue: { label: 'Home or away', of: ({ place }: SettledLeg) => (place ? (place.home ? 'Home' : 'Away') : NO_SIDE) },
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
    .filter((row) => row.picks >= MINIMUM_PICKS && !GAPS.has(row.label) && (row.low > row.expected || row.high < row.expected))
    .sort((first, second) => Math.abs(second.hitRate - second.expected) * Math.sqrt(second.picks) - Math.abs(first.hitRate - first.expected) * Math.sqrt(first.picks))
    .slice(0, 6)
}

/** How near a missed pick came, up to 1: the share of the line reached, or for an under, how little it was passed by. */
export const closeness = ({ line, isUnder }: Leg, actual: number) => (isUnder ? (line - 0.5) / Math.max(actual, 0.5) : Math.max(0, actual) / line)

/** How close each miss came, as a share of the line. Touchdowns and sacks are left out: they are all or nothing. */
export function nearMisses(legs: SettledLeg[]) {
  return legs
    .flatMap(({ leg, ticket, hit }) => (hit || leg.actual === null || leg.market === 'td' || leg.market === 'sacks' ? [] : [{ leg, ticket, share: closeness(leg, leg.actual) }]))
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

/** The highest line we'd have rated at SAFE_CHANCE or better, using only games before that ticket. */
function safeLine(player: PlayerHistory, id: MarketId, ticket: Ticket): { line: number; chance: number } | null {
  const { columns, lowest } = MARKETS[id]
  return columns.filter((line) => line >= lowest).flatMap((line) => {
    const chance = typicalChance(player, id, line, ticket.season, weekNumber(ticket))
    return chance !== null && chance >= SAFE_CHANCE ? [{ line, chance }] : []
  }).at(-1) ?? null
}

/**
 * What the touchdown scorers we picked did in other props: for each one, the highest line we'd have
 * rated at SAFE_CHANCE or better using only earlier games, and whether they reached it.
 */
export function saferProps(legs: SettledLeg[], data: NflData): RecordRow[] {
  const picks = legs.flatMap(({ leg, log, ticket }) => {
    const player = leg.market === 'td' && !leg.isUnder && leg.playerId ? data.byId.get(leg.playerId) : undefined
    // Settled without stats means they played and did nothing.
    return player ? [{ player, log, ticket }] : []
  })
  return MARKET_IDS.flatMap((id) => {
    const market = MARKETS[id]
    if (id === 'td') return []
    const tries = picks.flatMap(({ player, log, ticket }) => {
      const safest = safeLine(player, id, ticket)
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

export const SWAPS = ['rec', 'recYds', 'rushYds'] as const satisfies readonly MarketId[]
export type Swap = (typeof SWAPS)[number] | 'best'

/** The same ticket with each touchdown pick swapped for that player's safe line. Picks without one stay as they were. */
export function replayTicket(ticket: Ticket, data: NflData, swap: Swap): { legs: Leg[]; swapped: number } {
  let swapped = 0
  const legs = ticket.legs.map((leg): Leg => {
    const player = leg.playerId ? data.byId.get(leg.playerId) : undefined
    if (leg.market !== 'td' || leg.isUnder || !player || (leg.result !== 'hit' && leg.result !== 'miss')) return leg
    const options = (swap === 'best' ? SWAPS : [swap]).flatMap((market) => {
      const safe = safeLine(player, market, ticket)
      return safe ? [{ market, ...safe }] : []
    })
    const choice = options.sort((first, second) => second.chance - first.chance)[0]
    if (!choice) return leg
    swapped += 1
    const log = logOf(player, ticket)
    const actual = log ? MARKETS[choice.market].value(log.line) : 0
    return { ...leg, id: `${leg.id}-swap`, market: choice.market, line: choice.line, odds: null, modelProbability: choice.chance, actual, result: actual >= choice.line ? 'hit' : 'miss' }
  })
  return { legs, swapped }
}

const REPEATED = { player: 2, team: 4 }

/** Players and teams we keep going back to that hit less often than expected, most misses first. */
export function repeatOffenders(legs: SettledLeg[]) {
  return (['player', 'team'] as const).map((dimension) => ({
    dimension,
    rows: breakdown(legs, dimension)
      .filter(({ label, picks, hitRate, expected }) => picks >= REPEATED[dimension] && !['Unknown', 'Not a player'].includes(label) && hitRate < (expected ?? 0.5) && hitRate <= 0.34)
      .sort((first, second) => (second.picks - second.hits) - (first.picks - first.hits) || first.hits - second.hits)
      .slice(0, 6),
  }))
}

/** For each ticket size: the chance of a clean sweep, and which past tickets would have won with only their likeliest picks. */
export function ticketSizes(tickets: Ticket[], hitRate: number, largest = 10) {
  const settled = tickets.filter(({ legs }) => ['win', 'loss'].includes(ticketResult(legs)) && legs.every(({ result }) => result !== 'pending'))
    .map(({ legs }) => legs.filter(({ result }) => result !== 'void').toSorted((first, second) => (expectedChance(second) ?? 0) - (expectedChance(first) ?? 0)))
  return Array.from({ length: largest }, (_, index) => {
    const picks = index + 1
    const longEnough = settled.filter((legs) => legs.length >= picks)
    return {
      picks, atOurRate: hitRate ** picks, atSafeRate: SAFE_CHANCE ** picks, tickets: longEnough.length,
      won: longEnough.filter((legs) => legs.slice(0, picks).every(({ result }) => result === 'hit')).length,
    }
  })
}

export interface Tally { hits: number; picks: number; expected: number | null }

/** Settled picks only, with what our estimates or the odds expected of them. */
export function tally(legs: Leg[]): Tally {
  const settled = legs.filter(({ result }) => result === 'hit' || result === 'miss')
  const expected = settled.flatMap((leg) => expectedChance(leg) ?? [])
  return {
    hits: settled.filter(({ result }) => result === 'hit').length, picks: settled.length,
    expected: expected.length === 0 ? null : expected.reduce((sum, chance) => sum + chance, 0) / expected.length,
  }
}

/** Us against the bot, only in the weeks both have a ticket. Latest first. */
export function botScoreboard(group: Ticket[], bot: Ticket[]) {
  const sameWeek = (first: Ticket, second: Ticket) => first.season === second.season && weekNumber(first) === weekNumber(second)
  const weeks = bot.flatMap((ticket) => {
    const ours = group.filter((other) => sameWeek(ticket, other)).flatMap(({ legs }) => legs)
    return ours.length > 0 ? [{ ticket, ours, bots: ticket.legs }] : []
  }).sort((first, second) => second.ticket.season - first.ticket.season || weekNumber(second.ticket) - weekNumber(first.ticket))
  return {
    ours: tally(weeks.flatMap(({ ours }) => ours)), bots: tally(weeks.flatMap(({ bots }) => bots)),
    weeks: weeks.map(({ ticket, ours, bots }) => ({ ticket, ours: tally(ours), bots: tally(bots) })),
  }
}

/** Whether a label's players did better or worse than expected by more than luck usually explains. */
export function labelVerdict({ games, reached, expected }: LabelTally): string {
  if (games < MINIMUM_PICKS) return 'Too few games'
  const { low, high } = likelyRange(reached, games)
  return high < expected / games ? 'Worse' : low > expected / games ? 'Better' : 'Could be luck'
}
