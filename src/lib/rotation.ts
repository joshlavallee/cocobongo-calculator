import type { AppData } from '../types.ts'

const REGULAR_SEASON_WEEKS = 18

/**
 * Whose turn it is to place the bet. The picks themselves are the whole group's. An edit for that week wins. Otherwise the member order
 * repeats for as many full turns as fit, so nobody places it more often
 * than anyone else: with eight members, weeks 1-16 are filled and 17-18 are open.
 */
export function pickerForWeek(
  data: Pick<AppData, 'members' | 'rotation'>,
  season: number,
  seasonType: number,
  week: number,
): string | null {
  if (seasonType !== 2) return null
  const edited = data.rotation[season]?.[week]
  if (edited !== undefined) return edited || null
  const { members } = data
  const fullTurns = Math.floor(REGULAR_SEASON_WEEKS / Math.max(members.length, 1))
  if (week < 1 || week > fullTurns * members.length) return null
  return members[(week - 1) % members.length] ?? null
}
