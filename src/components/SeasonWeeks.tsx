import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { currentScoreboardQuery } from '../api/queries.ts'
import { formatMoney } from '../lib/odds.ts'
import { ticketWeeks, type TicketWeek } from '../lib/season.ts'
import { ticketPayout } from '../lib/tickets.ts'
import { useGroupTickets } from '../state/tickets.ts'
import type { Ticket } from '../types.ts'
import { PickResult, ResultMark } from './PickResult.tsx'
import styles from './SeasonWeeks.module.css'
import ui from '../ui.module.css'

const sundayFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' })
export const sundayOf = ({ sunday }: Pick<TicketWeek, 'sunday'>) => `Sunday, ${sundayFormat.format(sunday)}`

const list = new Intl.ListFormat('en', { type: 'conjunction' })

/** The short line under a week: "4/8 hit", "Not found". */
export function weekStatus({ status, hits, settled }: TicketWeek): string {
  if (status === 'missing') return 'No ticket'
  if (status === 'due') return 'Due Sunday'
  if (status === 'pending' && settled === 0) return 'Placed'
  return status === 'win' ? 'Won' : `${hits}/${settled} hit`
}

/** One dot per pick: filled for a hit, hollow for a miss. */
export function PickDots({ tickets }: { tickets: Ticket[] }) {
  return (
    <span className={styles.dots} aria-hidden="true">
      {tickets.flatMap(({ legs }) => legs).map((leg) => <i key={leg.id} data-result={leg.result} />)}
    </span>
  )
}

/** The picks of one week, or where to look when the ticket is missing. */
export function WeekTicket({ entry, showsPayout = true }: { entry: TicketWeek; showsPayout?: boolean }) {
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
        <ul className={styles.picks}>{ticket.legs.map((leg) => <li key={leg.id}><PickResult leg={leg} /></li>)}</ul>
      </div>
    )
  })
}

/** Every week so far at a glance. Choosing one shows its picks. */
export function SeasonWeeks() {
  const { tickets } = useGroupTickets()
  const { data: scoreboard, dataUpdatedAt } = useQuery(currentScoreboardQuery)
  const [chosen, setChosen] = useState<number | null>(null)
  const weeks = scoreboard ? ticketWeeks(tickets, scoreboard.current, dataUpdatedAt) : []
  if (weeks.length === 0) return null
  const missing = weeks.filter(({ status }) => status === 'missing')
  const shown = weeks.find(({ week }) => week === chosen) ?? weeks.findLast((entry) => entry.tickets.length > 0) ?? weeks.at(-1)!
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <h3>Week by week, {weeks[0]!.season}</h3>
      <p>
        {missing.length === 0 ? 'Every ticket so far is in.' : (
          <><b className={ui.warn}>{missing.length} {missing.length === 1 ? 'ticket is' : 'tickets are'} missing:</b> {list.format(missing.map((entry) => `week ${entry.week} (${sundayFormat.format(entry.sunday)})`))}.</>
        )}
      </p>
      <div className={styles.weeks} role="group" aria-label="Week to show">
        {weeks.map((entry) => (
          <button key={entry.week} type="button" className={styles.week} data-status={entry.status} aria-pressed={entry.week === shown.week} onClick={() => setChosen(entry.week)}>
            <b>Week {entry.week}</b>
            <small>{weekStatus(entry)}</small>
            <PickDots tickets={entry.tickets} />
          </button>
        ))}
      </div>
      <p className={`${ui.row} ${ui.muted}`}><span className={styles.key}><ResultMark result="hit" /> Hit</span><span className={styles.key}><ResultMark result="miss" /> Missed</span></p>
      <h4>Week {shown.week}, {sundayOf(shown)}</h4>
      <WeekTicket entry={shown} />
    </section>
  )
}
