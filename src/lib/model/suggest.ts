import { chanceAt, FIT_CAUTION, lineNear, type Prop } from './candidates.ts'
import { bothHappen, linkBetween } from './links.ts'
import type { MarketId } from './markets.ts'

export type Style = 'safe' | 'balanced' | 'bold'
export const STYLES: Record<Style, { label: string; target: number }> = {
  safe: { label: 'Safe', target: 0.8 },
  balanced: { label: 'Balanced', target: 0.65 },
  bold: { label: 'Bold', target: 0.5 },
}
export type Side = 'over' | 'under'
export interface Suggestion { prop: Prop; line: number; chance: number; side: Side }

/**
 * The strongest prop in each game that has a line near the chosen risk. Picking the best-looking one also picks our mistakes,
 * so an over's chance is lowered by what such picks fell short in the past. Unders didn't need it.
 */
export function bestPicks(games: Prop[][], style: Style, markets: ReadonlySet<MarketId>, side: Side = 'over'): Suggestion[] {
  const { target } = STYLES[style]
  return games.flatMap((props) => {
    for (const prop of side === 'over' ? props : props.toSorted((first, second) => first.score - second.score)) {
      // Bet365 has no price for someone not scoring.
      if (!markets.has(prop.market) || (side === 'under' && prop.market === 'td')) continue
      const choice = lineNear(prop, side === 'over' ? target : 1 - target)
      if (choice) return [{ prop, side, line: choice.line, chance: side === 'over' ? Math.max(0, choice.chance - FIT_CAUTION[style]) : 1 - choice.chance }]
    }
    return []
  })
}

export interface Pairing { first: Suggestion; second: Suggestion; together: number; separate: number }
const STRONG = 0.15
/** Pairs of players in one game whose picks help each other the most, one per player. */
export function pairsThatHelp(props: Prop[], count = 3): Pairing[] {
  const options = props.filter(({ injury }) => !injury).flatMap((prop) => {
    const choice = prop.market === 'td' ? { line: 1, chance: chanceAt(prop, 1) } : lineNear(prop, 0.55)
    return choice && choice.chance >= 0.25 ? [{ prop, side: 'over' as const, ...choice }] : []
  })
  const partOf = ({ prop: { market, player }, chance }: Suggestion) => ({ chance, market, position: player.position, playerId: player.id, team: player.team })
  const pairs = options.flatMap((first, index) => options.slice(index + 1).flatMap((second) => {
    if (first.prop.player.id === second.prop.player.id) return []
    const link = linkBetween(partOf(first), partOf(second))
    if (link < STRONG) return []
    return [{ first, second, together: bothHappen(first.chance, second.chance, link), separate: first.chance * second.chance }]
  })).sort((one, other) => other.together - other.separate - (one.together - one.separate))
  const used = new Map<string, number>()
  const chosen: Pairing[] = []
  for (const pair of pairs) {
    const ids = [pair.first.prop.player.id, pair.second.prop.player.id]
    // A quarterback is in most of them, so he may show up twice. Everyone else once.
    if (chosen.length === count || ids.some((id, index) => (used.get(id) ?? 0) >= ([pair.first, pair.second][index]!.prop.player.position === 'QB' ? 2 : 1))) continue
    ids.forEach((id) => used.set(id, (used.get(id) ?? 0) + 1))
    chosen.push(pair)
  }
  return chosen
}
