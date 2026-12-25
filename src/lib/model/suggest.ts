import { lineNear, type Prop } from './candidates.ts'
import type { MarketId } from './markets.ts'

export type Style = 'safe' | 'balanced' | 'bold'
export const STYLES: Record<Style, { label: string; target: number }> = {
  safe: { label: 'Safe', target: 0.8 },
  balanced: { label: 'Balanced', target: 0.65 },
  bold: { label: 'Bold', target: 0.5 },
}
export interface Suggestion { prop: Prop; line: number; chance: number }

/** The strongest prop in each game that has a line near the chosen risk. */
export function bestPicks(games: Prop[][], target: number, markets: ReadonlySet<MarketId>): Suggestion[] {
  return games.flatMap((props) => {
    for (const prop of props) {
      const choice = markets.has(prop.market) ? lineNear(prop, target) : null
      if (choice) return [{ prop, ...choice }]
    }
    return []
  })
}
