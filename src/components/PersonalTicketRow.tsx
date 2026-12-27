import type { ReactNode } from 'react'
import { tally } from '../lib/insights.ts'
import { formatMoney } from '../lib/odds.ts'
import type { PersonalTicket } from '../lib/personalTickets.ts'
import { personalPayout, ticketResult } from '../lib/tickets.ts'
import type { Ticket } from '../types.ts'
import { Confetti } from './Confetti.tsx'
import { PickDots, PickList } from './SeasonWeeks.tsx'
import styles from '../pages/TicketsPage.module.css'

function statusOf({ legs }: Ticket): string {
  const result = ticketResult(legs)
  const { hits, picks } = tally(legs)
  return result === 'win' ? 'Won' : result === 'push' ? 'Refunded' : picks === 0 ? 'Placed' : `${hits}/${picks} hit`
}

/** One of someone's own tickets, which opens to its picks. */
export function PersonalTicketRow({ ticket, title, isOpen, onToggle }: { ticket: PersonalTicket; title: ReactNode; isOpen: boolean; onToggle: () => void }) {
  const { id, legs } = ticket
  const result = ticketResult(legs)
  const payout = personalPayout(ticket)
  const panelId = `personal-${id}`
  return (
    <li className={styles.week} data-status={result}>
      <button type="button" className={styles.head} aria-expanded={isOpen} aria-controls={panelId} onClick={onToggle}>
        <span className={styles.title}>{title}</span>
        <PickDots legs={legs} />
        <span className={styles.status}>{statusOf(ticket)}</span>
        {payout !== null && <span className={styles.payout}>{result === 'win' ? 'Paid' : 'To win'} {formatMoney(payout)}</span>}
        <svg className={styles.arrow} viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
      </button>
      <div id={panelId} hidden={!isOpen} className={styles.panel}>{isOpen && <>{result === 'win' && <Confetti ticketId={id} />}<PickList legs={legs} /></>}</div>
    </li>
  )
}
