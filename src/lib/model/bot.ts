import type { Prop } from './candidates.ts'
import { MARKETS, type MarketId } from './markets.ts'
import { chanceOfReaching, usualMean, type MarketFit } from './projection.ts'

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
/** In past seasons these missed too often. Backup passers' averages come from garbage time, so ordinary games look special, and one long play makes an average look better than it is. */
const LEFT_OUT: ReadonlySet<MarketId> = new Set(['passYds', 'cmp', 'passTds', 'longRec', 'longRush'])
export const isBotMarket = (market: MarketId) => !LEFT_OUT.has(market)

export const hasRealBoost = (fit: MarketFit, average: number, own: number) => own >= usualMean(fit, average) * REAL_BOOST

/** The line this week helps the most, among those the player usually falls short of. */
export function unusualLine(fit: MarketFit, market: MarketId, average: number, mean: number): UnusualLine | null {
  const { columns, lowest } = MARKETS[market]
  const options = columns.filter((line) => line >= lowest && line >= average * ABOVE_AVERAGE)
    .map((line) => ({ line, chance: chanceOfReaching(fit, mean, line), usual: chanceOfReaching(fit, usualMean(fit, average), line) }))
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
export function pickWithVariety<Option extends UnusualLine & { market: MarketId }>(games: Option[][], worth: (option: Option) => number = liftOf): Option[] {
  const limit = Math.ceil(games.length / 3)
  const used = new Map<MarketId, number>()
  const ranked = games.filter((options) => options.length > 0).map((options) => options.toSorted((first, second) => worth(second) - worth(first)))
  return ranked.toSorted((first, second) => worth(second[0]!) - worth(first[0]!)).map((options) => {
    const pick = options.find(({ market }) => (used.get(market) ?? 0) < limit) ?? options[0]!
    used.set(pick.market, (used.get(pick.market) ?? 0) + 1)
    return pick
  })
}

export type BotStyle = 'best' | 'safest' | 'td' | 'multiTd' | 'mongo'
export const BOT_STYLES: Record<BotStyle, { label: string; description: string }> = {
  best: { label: 'Best Bet', description: "One pick per game that's likely this week but out of the ordinary for the player." },
  safest: { label: 'Safest', description: 'The likeliest pick in each game, at a line of at least half what the player averages.' },
  td: { label: 'TD Only', description: 'The likeliest touchdown scorer in each game.' },
  multiTd: { label: 'Multi TD', description: 'The likeliest players to score twice or more, from the best half of the games.' },
  mongo: { label: 'Mongo', description: 'Long shots with a reason: big games that rarely happen, but that this week helps.' },
}
export const BOT_STYLE_IDS = Object.keys(BOT_STYLES) as BotStyle[]

/** Unlikely, but not a lottery ticket. */
const LONG_SHOT = { from: 0.12, to: 0.25 }

/** What one player's prop offers a ticket of this style, if anything. */
export function lineFor(style: BotStyle, fit: MarketFit, market: MarketId, average: number, mean: number): UnusualLine | null {
  if (style === 'best') return unusualLine(fit, market, average, mean)
  if ((style === 'td' || style === 'multiTd') && market !== 'td') return null
  const { columns, lowest } = MARKETS[market]
  const at = (line: number): UnusualLine => ({ line, chance: chanceOfReaching(fit, mean, line), usual: chanceOfReaching(fit, usualMean(fit, average), line) })
  if (style === 'td' || style === 'multiTd') return at(style === 'td' ? 1 : 2)
  const options = columns.filter((line) => line >= lowest).map(at)
  // Lines rise and chances fall, so the first line that is high enough is the safest.
  if (style === 'safest') return options.find(({ line }) => line >= average / 2) ?? null
  return options.filter(({ line, chance, usual }) => line >= average * ABOVE_AVERAGE && chance >= LONG_SHOT.from && chance <= LONG_SHOT.to && chance > usual)
    .toSorted((first, second) => liftOf(second) - liftOf(first))[0] ?? null
}

/** One pick per game from what each has to offer, except Multi TD, which keeps the best half of the games. */
export function chooseByStyle<Option extends UnusualLine & { market: MarketId; isBoosted: boolean }>(style: BotStyle, games: Option[][]): Option[] {
  const chanceOf = ({ chance }: Option) => chance
  if (style === 'td' || style === 'multiTd') {
    const best = games.flatMap((options) => options.toSorted((first, second) => second.chance - first.chance).slice(0, 1)).sort((first, second) => second.chance - first.chance)
    return style === 'td' ? best : best.slice(0, Math.ceil(games.length / 2))
  }
  if (style === 'safest') return pickWithVariety(games, chanceOf)
  return pickWithVariety(games.map(boostedFirst))
}

export interface BotPick extends UnusualLine { prop: Prop; market: MarketId }

/** In kickoff order. Players with an injury note are skipped, since the chances assume a normal game. */
export function botTicket(games: Prop[][], style: BotStyle = 'best'): BotPick[] {
  const options = games.map((props) => props.flatMap((prop) => {
    if (prop.injury || !isBotMarket(prop.market)) return []
    const found = lineFor(style, prop.fit, prop.market, prop.average, prop.mean)
    return found ? [{ ...found, prop, market: prop.market, isBoosted: hasRealBoost(prop.fit, prop.average, prop.own) }] : []
  }))
  return chooseByStyle(style, options).sort((first, second) => first.prop.game.kickoff.localeCompare(second.prop.game.kickoff) || first.prop.game.id.localeCompare(second.prop.game.id))
}
