import { formatMoney } from '../lib/odds.ts'
import type { TicketWeek } from '../lib/season.ts'
import { ticketPayout } from '../lib/tickets.ts'
import type { Leg } from '../types.ts'
import { PickResult } from './PickResult.tsx'
import styles from './SeasonWeeks.module.css'
import ui from '../ui.module.css'

const sundayFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' })
export const sundayOf = ({ sunday }: Pick<TicketWeek, 'sunday'>) => `Sunday, ${sundayFormat.format(sunday)}`

/** The short line under a week: "4/8 hit", "Not found". */
export function weekStatus({ status, hits, settled }: TicketWeek): string {
  if (status === 'missing') return 'No ticket'
  if (status === 'due') return 'On Deck'
  if (status === 'pending' && settled === 0) return 'Placed'
  return status === 'win' ? 'Won' : `${hits}/${settled} hit`
}

/** One dot per pick: filled for a hit, hollow for a miss. */
export function PickDots({ legs }: { legs: Leg[] }) {
  return (
    <span className={styles.dots} aria-hidden="true">
      {legs.map((leg) => <i key={leg.id} data-result={leg.result} />)}
    </span>
  )
}

/** Highlighted picks get a border in their result's colour. */
export function PickList({ legs, highlighted }: { legs: Leg[]; highlighted: Leg[] }) {
  return (
    <ul className={styles.picks}>
      {legs.map((leg) => <li key={leg.id} data-highlight={highlighted.includes(leg) ? leg.result : undefined}><PickResult leg={leg} /></li>)}
    </ul>
  )
}

/** The picks of one week, or where to look when the ticket is missing. */
export function WeekTicket({ entry, showsPayout = true, highlighted = [] }: { entry: TicketWeek; showsPayout?: boolean; highlighted?: Leg[] }) {
  if (entry.status === 'due') return <p className={ui.muted}>This week's ticket isn't in yet. It goes in before the early kickoffs on {sundayOf(entry)}.</p>
  if (entry.status === 'missing') {
    return <p><b className={ui.warn}>We don't have the week {entry.week} ticket.</b> It was placed on {sundayOf(entry)}.</p>
  }
  return entry.tickets.map((ticket) => {
    const payout = ticketPayout(ticket)
    const misses = ticket.legs.filter(({ result }) => result === 'miss').length
    return (
      <div key={ticket.id} className={ui.tight}>
        <p>
          <b>{entry.status === 'win' ? 'Won' : `${ticket.legs.filter(({ result }) => result === 'hit').length} of ${ticket.legs.length} picks hit`}</b>
          {misses > 0 && `, ${misses} ${misses === 1 ? 'pick' : 'picks'} short`}.{' '}
          <span className={ui.muted}>
            {showsPayout && payout !== null && `${entry.status === 'win' ? 'Paid' : entry.status === 'loss' ? 'Would have paid' : 'Pays'} ${formatMoney(payout)}.`}
          </span>
        </p>
        <PickList legs={ticket.legs} highlighted={highlighted} />
      </div>
    )
  })
}
