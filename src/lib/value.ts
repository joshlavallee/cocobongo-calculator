import type { Leg } from '../types.ts'
import { americanToDecimal, impliedProbability } from './odds.ts'

/* Whether a price was any good, whatever the pick went on to do. */

export type Price = 'good' | 'fair' | 'bad'
export interface Value {
  price: Price
  /** What $1 comes back as on average, going by our chance. */
  back: number
  ours: number
  theirs: number
}
/** Sportsbooks keep about 5 to 10% of every prop, so a normal price sits a little under 1. */
const GOOD = 1.05
const BAD = 0.85

/** Null without a price of its own, as in a Same Game Parlay, or without our chance. */
export function valueOf({ odds, modelProbability, result }: Leg): Value | null {
  if (odds === null || modelProbability === null || result === 'void') return null
  const back = modelProbability * americanToDecimal(odds)
  return { back, ours: modelProbability, theirs: impliedProbability(odds), price: back >= GOOD ? 'good' : back < BAD ? 'bad' : 'fair' }
}

export interface ValueTally { picks: number; good: number; bad: number; averageBack: number | null }
export function tallyValue(legs: Leg[]): ValueTally {
  const values = legs.flatMap((leg) => valueOf(leg) ?? [])
  return {
    picks: values.length, good: values.filter(({ price }) => price === 'good').length, bad: values.filter(({ price }) => price === 'bad').length,
    averageBack: values.length === 0 ? null : values.reduce((sum, { back }) => sum + back, 0) / values.length,
  }
}
