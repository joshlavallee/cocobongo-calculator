import type { Game, WeekRef } from '../types.ts'

/** Finished weeks, written by scripts/save-scores.ts, so Past Tickets doesn't depend on reaching ESPN. */
export interface ScoresFile { updatedAt: string; games: Game[] }

/** Null unless the file has the whole week. */
export function savedWeek(file: ScoresFile | null, { season, seasonType, week }: WeekRef): Game[] | null {
  const games = file?.games.filter((game) => game.season === season && game.seasonType === seasonType && game.week === week) ?? []
  return games.length > 0 ? games : null
}
/** Only weeks that are over can be saved: their scores won't change. */
export const isFinished = (games: Game[]) => games.length > 0 && games.every(({ completed }) => completed)
