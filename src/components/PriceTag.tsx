import { formatMoney, formatOdds, formatPercent } from '../lib/odds.ts'
import { valueOf, valueOfTicket, type Price, type Value } from '../lib/value.ts'
import { useOddsFormat } from '../state/oddsFormat.ts'
import type { Leg, Ticket } from '../types.ts'
import { Tip } from './Tip.tsx'
import styles from './PriceTag.module.css'
import ui from '../ui.module.css'

const LABELS: Record<Price, string> = { good: 'Good price', fair: 'Fair price', bad: 'Bad price' }

/** Whether Bet365 paid enough for the risk. It says nothing about whether the pick hits. */
export function Verdict({ value: { price, ours, theirs, back }, what }: { value: Value; what: string }) {
  return (
    <Tip className={styles.tag} data-price={price} text={<span>Bet365's price needs {what} to hit <b>{formatPercent(theirs)}</b> of the time. We say <b>{formatPercent(ours)}</b>, so each dollar is worth about <b>{formatMoney(back)}</b>. A good price can still miss, and a bad one can still hit.</span>}>
      {LABELS[price]}
    </Tip>
  )
}

export function PriceTag({ leg }: { leg: Leg }) {
  const value = valueOf(leg)
  return value && <Verdict value={value} what="this" />
}

/** For a ticket with one price for all its picks, as in a Same Game Parlay. */
export function TicketPrice({ ticket }: { ticket: Ticket }) {
  const oddsFormat = useOddsFormat()
  const value = valueOfTicket(ticket)
  if (!ticket.parlayOdds) return null
  return <p><span className={ui.muted}>Whole ticket:</span> <b>{formatOdds(ticket.parlayOdds, oddsFormat)}</b> {value && <Verdict value={value} what="every pick" />}</p>
}
