import type { Leg } from '../types.ts'
import type { Verdicts } from './bums.ts'
import { expectedChance } from './model/groupRecord.ts'

export type MissReason = 'hurt' | 'robbed' | 'close' | 'quiet' | 'unlikely'

/** Below this chance before the game, a miss is what should happen. */
export const LONG_SHOT = 0.3
/** This much of the line is close. */
export const CLOSE = 0.8

export const MISS_REASONS: Record<MissReason, { label: string; why: string; isLuck: boolean }> = {
  hurt: { label: 'Hurt', why: 'Left the game injured.', isLuck: true },
  robbed: { label: 'Robbed', why: 'Had a real chance near the goal line, or dropped what they needed.', isLuck: true },
  close: { label: 'Close', why: `Got at least ${CLOSE * 100}% of the way.`, isLuck: true },
  quiet: { label: 'Quiet game', why: 'A fair pick, but no real chance came.', isLuck: false },
  unlikely: { label: 'Never likely', why: `Under a ${LONG_SHOT * 100}% chance before the game, and no real chance came.`, isLuck: false },
}
export const MISS_REASON_IDS = Object.keys(MISS_REASONS) as MissReason[]

/** The best excuse a missed pick has, if any. */
export function missReason(leg: Leg, { exits, evidence }: Pick<Verdicts, 'exits' | 'evidence'>): MissReason {
  if (exits.has(leg.id)) return 'hurt'
  const found = evidence.get(leg.id)
  // Any play listed near the goal line was a chance to score. Drops elsewhere only matter when they cover the gap.
  if (found && (leg.market === 'td' ? found.plays.some(({ kind, endZone }) => kind !== 'drop' || endZone) : found.reasons.length > 0)) return 'robbed'
  const isYesOrNo = leg.market === 'td' || leg.market === 'sacks'
  if (!isYesOrNo && leg.actual !== null && leg.actual >= leg.line * CLOSE) return 'close'
  return (expectedChance(leg) ?? 1) < LONG_SHOT ? 'unlikely' : 'quiet'
}
