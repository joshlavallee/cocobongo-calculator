import { lineNear, type Prop } from './candidates.ts'
import type { MarketId } from './markets.ts'

export type Style = 'safe' | 'balanced' | 'bold'
export const STYLES: Record<Style, { label: string; target: number }> = {
  safe: { label: 'Safe', target: 0.8 },
  balanced: { label: 'Balanced', target: 0.65 },
  bold: { label: 'Bold', target: 0.5 },
}
export interface Suggestion { prop: Prop; line: number; chance: number }

export interface SuggestOptions {
  target: number
  markets: ReadonlySet<MarketId>
  /** Games to leave out. Each is replaced by a second pick from the strongest remaining game. */
  boxCount: number
  boxedGameIds: ReadonlySet<string>
}

/** One pick per game, except where a game is boxed and another supplies two. */
export function suggestTicket(games: Prop[][], { target, markets, boxCount, boxedGameIds }: SuggestOptions) {
  const ranked = games.flatMap((props) => {
    const picks: Suggestion[] = []
    for (const prop of props) {
      if (!markets.has(prop.market) || picks.some((pick) => pick.prop.player.id === prop.player.id)) continue
      const choice = lineNear(prop, target)
      if (choice) picks.push({ prop, ...choice })
      if (picks.length === 2) break
    }
    const gameId = picks[0]?.prop.game.id
    return gameId === undefined ? [] : [{ gameId, picks }]
  })
  const available = ranked.filter(({ gameId }) => !boxedGameIds.has(gameId))
  const weakestFirst = available.toSorted((first, second) => first.picks[0]!.prop.score - second.picks[0]!.prop.score)
  const boxed = new Set(weakestFirst.slice(0, Math.min(boxCount, Math.max(0, available.length - 1))).map(({ gameId }) => gameId))
  const used = available.filter(({ gameId }) => !boxed.has(gameId))
  const replacements = ranked.length - used.length
  const doubles = used
    .flatMap(({ picks }) => picks[1] ?? [])
    .sort((first, second) => second.prop.score - first.prop.score)
    .slice(0, replacements)
  const picks = used.flatMap(({ picks: [first, second] }) => (second && doubles.includes(second) ? [first!, second] : [first!]))
  return { picks, boxedGameIds: ranked.map(({ gameId }) => gameId).filter((gameId) => !used.some((game) => game.gameId === gameId)) }
}
