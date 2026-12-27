import type { Leg, Ticket } from '../types.ts'
import { startingChance } from './live.ts'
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

/** Compares our chance with a price, given as decimal odds. The tiny allowance is for rounding. */
export function judgePrice(ours: number, decimal: number): Value {
  const back = ours * decimal
  return { back, ours, theirs: 1 / decimal, price: back >= GOOD - 1e-9 ? 'good' : back < BAD ? 'bad' : 'fair' }
}

/** The smallest decimal odds worth taking at this chance. */
export const goodFrom = (ours: number) => GOOD / ours

/** Null without a price of its own, as in a Same Game Parlay, or without our chance. */
export function valueOf({ odds, modelProbability, result }: Leg): Value | null {
  if (odds === null || modelProbability === null || result === 'void') return null
  return judgePrice(modelProbability, americanToDecimal(odds))
}

/**
 * The same for a ticket with one price for all its picks. The sportsbook takes its cut on every pick, so "bad" allows for that many.
 * A refund changes the price, and the new one isn't known.
 */
export function valueOfTicket({ parlayOdds, legs }: Ticket): Value | null {
  if (!parlayOdds || legs.some(({ result, modelProbability }) => result === 'void' || modelProbability === null)) return null
  const ours = startingChance(legs)
  const back = ours * americanToDecimal(parlayOdds)
  return { back, ours, theirs: impliedProbability(parlayOdds), price: back >= GOOD ? 'good' : back < BAD ** legs.length ? 'bad' : 'fair' }
}

export interface ValueTally { picks: number; good: number; bad: number; averageBack: number | null }
/** A ticket with one price counts once for each pick, at an even share of it, so it compares fairly with single prices. */
export function tallyValue(tickets: Ticket[]): ValueTally {
  const values = tickets.flatMap((ticket) => {
    const whole = valueOfTicket(ticket)
    return whole ? ticket.legs.map(() => ({ ...whole, back: whole.back ** (1 / ticket.legs.length) })) : ticket.legs.flatMap((leg) => valueOf(leg) ?? [])
  })
  return {
    picks: values.length, good: values.filter(({ price }) => price === 'good').length, bad: values.filter(({ price }) => price === 'bad').length,
    averageBack: values.length === 0 ? null : values.reduce((sum, { back }) => sum + back, 0) / values.length,
  }
}
