import type { Leg } from '../types.ts'
import type { Verdicts } from './bums.ts'
import { CLOSE_CARRY } from './keyPlays.ts'
import { closeness } from './insights.ts'
import { expectedChance } from './model/groupRecord.ts'
import { LEG_MARKETS } from './model/markets.ts'
import { formatPercent } from './odds.ts'

export type MissReason = 'hurt' | 'robbed' | 'close' | 'quiet' | 'passed' | 'unlikely' | 'waiting'

/** Below this chance before the game, a miss is what should happen. */
export const LONG_SHOT = 0.3
/** This much of the line is close. */
export const CLOSE = 0.8

export const MISS_REASONS: Record<MissReason, { label: string; why: string; isLuck: boolean }> = {
  hurt: { label: 'Hurt', why: 'Left the game injured.', isLuck: true },
  robbed: { label: 'Robbed', why: 'Had a real chance near the goal line, or dropped what they needed.', isLuck: true },
  close: { label: 'Close', why: `Got at least ${CLOSE * 100}% of the way.`, isLuck: true },
  quiet: { label: 'Quiet game', why: 'A fair pick, but the player never got near it.', isLuck: false },
  passed: { label: 'Went well over', why: 'An under pick, and the player sailed past the number.', isLuck: false },
  unlikely: { label: 'Never likely', why: `Under a ${LONG_SHOT * 100}% chance before the game, and the player never got near it.`, isLuck: false },
  waiting: { label: 'Waiting for the plays', why: "The plays from this game aren't in yet, so we can't tell if they had a chance to score.", isLuck: false },
}
export const MISS_REASON_IDS = Object.keys(MISS_REASONS) as MissReason[]

/** The best excuse a missed pick has, if any. */
export function missReason(leg: Leg, { exits, evidence, waiting }: Pick<Verdicts, 'exits' | 'evidence' | 'waiting'>): MissReason {
  // Injuries and drops only ever help an under.
  if (leg.isUnder) return leg.actual !== null && closeness(leg, leg.actual) >= CLOSE ? 'close' : 'passed'
  if (exits.has(leg.id)) return 'hurt'
  const found = evidence.get(leg.id)
  // Any play listed near the goal line was a chance to score. Drops elsewhere only matter when they cover the gap.
  if (found && (leg.market === 'td' ? found.plays.some(({ kind, endZone }) => kind !== 'drop' || endZone) : found.reasons.length > 0)) return 'robbed'
  const isYesOrNo = leg.market === 'td' || leg.market === 'sacks'
  if (!isYesOrNo && leg.actual !== null && leg.actual >= leg.line * CLOSE) return 'close'
  // Yards and catches speak for themselves. A touchdown pick may still turn out to be robbed.
  if (leg.market === 'td' && waiting.has(leg.id)) return 'waiting'
  return (expectedChance(leg) ?? 1) < LONG_SHOT ? 'unlikely' : 'quiet'
}

/** What a miss label means for this pick, in its own numbers. */
export function missExplanation(leg: Leg, reason: MissReason): string[] {
  const chance = expectedChance(leg)
  const before = chance === null ? [] : [`${leg.modelProbability === null ? 'The odds' : 'We'} gave this a ${formatPercent(chance)} chance before the game.`]
  if (leg.isUnder) {
    const finished = leg.actual === null ? [] : [`Finished with ${leg.actual}, and it had to stay under ${Math.max(0.5, leg.line - 0.5)}.`]
    return [reason === 'close' ? 'Bad luck: it only just went over.' : 'It went well past the number.', ...finished, ...before]
  }
  const isYesOrNo = leg.market === 'td' || leg.market === 'sacks'
  const got = isYesOrNo || leg.actual === null ? [] : [`Finished with ${leg.actual} of the ${leg.line} ${LEG_MARKETS[leg.market].unit} needed.`]
  const noChance = leg.market === 'td' ? [`No end zone passes came their way, and they had no carries from inside the ${CLOSE_CARRY}.`] : got
  switch (reason) {
    case 'hurt': return ['The player left the game injured, so the pick never got a full game.', ...got]
    case 'robbed': return [leg.market === 'td' ? 'The player had a real chance to score near the goal line, and it came to nothing.' : 'The player dropped enough passes to cover what was missing.', ...got]
    case 'close': return [`Bad luck: they got at least ${CLOSE * 100}% of the way.`, ...got]
    case 'passed':
    case 'quiet': return ['A fair pick that never got going.', ...noChance, ...before]
    case 'unlikely': return ['A long shot from the start.', ...before, ...noChance]
    case 'waiting': return ["The plays from this game aren't in yet, so we can't tell bad luck from a bad pick. They usually arrive with the next morning's update.", ...got, ...before]
  }
}
