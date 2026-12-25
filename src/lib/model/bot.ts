import { chanceAt, type Prop } from './candidates.ts'
import { MARKETS, type MarketId } from './markets.ts'
import { chanceOfReaching, type MarketFit } from './projection.ts'

/**
 * The bot's ticket: one pick per game that is likely this week but wouldn't be in a normal one.
 * A star reaching his usual number never qualifies. A third receiver doubling his can.
 */
export interface UnusualLine {
  line: number
  /** This week, and in an ordinary game for the same player. */
  chance: number
  usual: number
}

const LIKELY_ENOUGH = 0.4
const ORDINARY = 0.5
const SMALLEST_LIFT = 0.05
/** Injuries, matchup, form and the rest must add up to a boost by themselves, before looking at the sportsbook's line. */
const REAL_BOOST = 1.05
/** How far past the player's average a line has to be. */
const ABOVE_AVERAGE = 1.1
/** In past seasons these missed too often: backups' averages come from garbage time, so ordinary games look special. */
const LEFT_OUT: ReadonlySet<MarketId> = new Set(['passYds', 'cmp', 'passTds'])
export const isBotMarket = (market: MarketId) => !LEFT_OUT.has(market)

export const hasRealBoost = (fit: MarketFit, average: number, own: number) => own >= average * fit.scale * REAL_BOOST

/** The line this week helps the most, among those the player usually falls short of. */
export function unusualLine(fit: MarketFit, market: MarketId, average: number, mean: number): UnusualLine | null {
  const { columns, lowest } = MARKETS[market]
  const options = columns.filter((line) => line >= lowest && line >= average * ABOVE_AVERAGE)
    .map((line) => ({ line, chance: chanceOfReaching(fit, mean, line), usual: chanceOfReaching(fit, average * fit.scale, line) }))
    .filter(({ chance, usual }) => chance >= LIKELY_ENOUGH && usual < ORDINARY && chance - usual >= SMALLEST_LIFT)
  return options.length === 0 ? null : options.reduce((best, option) => (liftOf(option) > liftOf(best) ? option : best))
}
const liftOf = ({ chance, usual }: UnusualLine) => chance - usual

/** Where nothing in a game gets a boost of its own, the best of the rest is better than no pick. */
export function boostedFirst<Option extends { isBoosted: boolean }>(options: Option[]): Option[] {
  const boosted = options.filter(({ isBoosted }) => isBoosted)
  return boosted.length > 0 ? boosted : options
}

/** Best pick per game, with no kind of prop taking more than a third of the ticket while others are available. */
export function pickWithVariety<Option extends UnusualLine & { market: MarketId }>(games: Option[][]): Option[] {
  const limit = Math.ceil(games.length / 3)
  const used = new Map<MarketId, number>()
  const ranked = games.filter((options) => options.length > 0).map((options) => options.toSorted((first, second) => liftOf(second) - liftOf(first)))
  return ranked.toSorted((first, second) => liftOf(second[0]!) - liftOf(first[0]!)).map((options) => {
    const pick = options.find(({ market }) => (used.get(market) ?? 0) < limit) ?? options[0]!
    used.set(pick.market, (used.get(pick.market) ?? 0) + 1)
    return pick
  })
}

export interface BotPick extends UnusualLine { prop: Prop; market: MarketId }

/** In kickoff order. Players with an injury note are skipped, since the chances assume a normal game. */
export function botTicket(games: Prop[][]): BotPick[] {
  const options = games.map((props) => boostedFirst(props.flatMap((prop) => {
    if (prop.injury || !isBotMarket(prop.market)) return []
    const found = unusualLine(prop.fit, prop.market, prop.average, prop.mean)
    return found ? [{ ...found, chance: chanceAt(prop, found.line), prop, market: prop.market, isBoosted: hasRealBoost(prop.fit, prop.average, prop.own) }] : []
  })))
  return pickWithVariety(options).sort((first, second) => first.prop.game.kickoff.localeCompare(second.prop.game.kickoff) || first.prop.game.id.localeCompare(second.prop.game.id))
}
