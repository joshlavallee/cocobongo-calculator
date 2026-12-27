import { ticketChance } from '../lib/live.ts'
import { formatMoney, formatPercent } from '../lib/odds.ts'
import { ticketResult } from '../lib/tickets.ts'
import { useLivePick } from '../state/useAutoGrade.ts'
import type { Ticket } from '../types.ts'
import styles from '../pages/TicketsPage.module.css'

/** On a closed ticket: what it pays, and its chance right now until that's settled. */
export function RowPayout({ ticket, payout }: { ticket: Ticket; payout: number | null }) {
  const liveOf = useLivePick()
  const result = ticketResult(ticket.legs)
  const chance = result === 'pending' ? ticketChance(ticket.legs, liveOf) : 0
  if (payout === null && chance === 0) return null
  return (
    <span className={styles.payout}>
      {payout !== null && <span>{result === 'win' ? 'Won' : result === 'loss' ? 'Would have won' : 'To win'} {formatMoney(payout)}</span>}
      {chance > 0 && <span className={styles.chance}><b>{formatPercent(chance)}</b> chance</span>}
    </span>
  )
}
