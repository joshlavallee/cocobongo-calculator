import type { BookLines } from '../api/espn.ts'

/** Sportsbook lines saved by scripts/save-bot.ts at each publish. Games without lines yet are left out. */
export interface LinesFile { updatedAt: string; games: Record<string, BookLines> }
/** The site is published every morning, so anything older means a publish was missed. */
export const LINES_LAST = 30 * 3_600_000
