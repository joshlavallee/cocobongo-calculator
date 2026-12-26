import type { Game, GameResult, ScoringPlay, WeekRef } from '../types.ts'
import { weekNumber } from './season.ts'

/** Finished weeks, written by scripts/save-scores.ts, so Past Tickets doesn't depend on reaching ESPN. */
export interface ScoresFile { updatedAt: string; games: Game[] }

/** Null unless the file has the whole week. */
export function savedWeek(file: ScoresFile | null, { season, seasonType, week }: WeekRef): Game[] | null {
  const games = file?.games.filter((game) => game.season === season && game.seasonType === seasonType && game.week === week) ?? []
  return games.length > 0 ? games : null
}
/** Only weeks that are over can be saved: their scores won't change. */
export const isFinished = (games: Game[]) => games.length > 0 && games.every(({ completed }) => completed)

export interface HeadToHead { dates: string[]; scorers: { id: string; name: string; touchdowns: number }[] }
/** Who scored in one finished week, and in each pair's earlier meetings, by game id. One file a week, loaded when a game is opened. */
export type ScoringFile = Record<string, { scoring: ScoringPlay[]; meetings: HeadToHead }>
export const scoringFileName = (ref: WeekRef) => `${ref.season}-${weekNumber(ref)}.json`

/** Touchdowns over several earlier games, most first. */
export function headToHead(dates: string[], results: Pick<GameResult, 'touchdownsByPlayerId' | 'playerNames'>[]): HeadToHead {
  const totals = new Map<string, HeadToHead['scorers'][number]>()
  for (const { touchdownsByPlayerId, playerNames } of results) {
    for (const [id, touchdowns] of Object.entries(touchdownsByPlayerId)) {
      totals.set(id, { id, name: playerNames[id] ?? 'Unknown player', touchdowns: (totals.get(id)?.touchdowns ?? 0) + touchdowns })
    }
  }
  return { dates, scorers: [...totals.values()].sort((first, second) => second.touchdowns - first.touchdowns) }
}
