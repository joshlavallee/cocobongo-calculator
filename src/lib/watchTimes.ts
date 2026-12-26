import type { Game } from '../types.ts'

const HOUR = 3_600_000
/** People place their bets in the hour before kickoff. */
const LEAD = HOUR
/** Longer than any game. After this it was postponed, or its result never arrived. */
const LONGEST_GAME = 6 * HOUR

/** When to look for new tickets: from an hour before a kickoff until that game ends. Null when no game is left. */
export function watchOpensAt(games: Pick<Game, 'kickoff' | 'completed'>[], now: number): number | null {
  const kickoffs = games.filter(({ completed }) => !completed).map(({ kickoff }) => Date.parse(kickoff)).filter((kickoff) => now < kickoff + LONGEST_GAME)
  return kickoffs.length === 0 ? null : Math.min(...kickoffs) - LEAD
}
