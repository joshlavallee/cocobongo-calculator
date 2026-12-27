import { formatMoney } from '../lib/odds.ts'
import type { TicketWeek } from '../lib/season.ts'
import { recapOf } from '../lib/recap.ts'
import { progressOf, ticketPayout } from '../lib/tickets.ts'
import { useGroupTickets } from '../state/tickets.ts'
import type { LivePick } from '../lib/tickets.ts'
import { useClock, useLivePick } from '../state/useAutoGrade.ts'
import { BoostTag } from './BoostTag.tsx'
import { Confetti } from './Confetti.tsx'
import type { CSSProperties } from 'react'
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

/** While a game is on, a pick that is already there counts as hit. */
const dotFor = (leg: Leg, live: LivePick | null) => (live ? (live.reached ? 'hit' : 'live') : leg.result)

/** One dot per pick: green for a hit, an orange ring while its game is on, a red ring for a miss, solid until kickoff. */
export function PickDots({ legs }: { legs: Leg[] }) {
  const liveOf = useLivePick()
  return (
    <span className={styles.dots} aria-hidden="true">
      {legs.map((leg) => <i key={leg.id} data-result={dotFor(leg, liveOf(leg))} />)}
    </span>
  )
}

/** Highlighted picks get a border in their result's colour. */
export function PickList({ legs, highlighted = [] }: { legs: Leg[]; highlighted?: Leg[] }) {
  const liveOf = useLivePick()
  return (
    <ul className={styles.picks}>
      {legs.map((leg, order) => (
        <li key={leg.id} style={{ '--order': order } as CSSProperties} data-highlight={highlighted.includes(leg) ? leg.result : undefined}><PickResult leg={leg} live={liveOf(leg)} /></li>
      ))}
    </ul>
  )
}

/** The picks of one week, or where to look when the ticket is missing. */
export function WeekTicket({ entry, showsPayout = true, highlighted = [] }: { entry: TicketWeek; showsPayout?: boolean; highlighted?: Leg[] }) {
  const { tickets } = useGroupTickets()
  const liveOf = useLivePick()
  const now = useClock()
  if (entry.status === 'due') return <p className={ui.muted}>This week's ticket isn't in yet. It goes in before the early kickoffs on {sundayOf(entry)}.</p>
  if (entry.status === 'missing') {
    return <p><b className={ui.warn}>We don't have the {entry.label} ticket.</b> It was placed on {sundayOf(entry)}.</p>
  }
  return entry.tickets.map((ticket) => {
    const payout = ticketPayout(ticket)
    const { hits, playing, notStarted } = progressOf(ticket.legs, liveOf, now)
    const recap = recapOf(ticket, tickets)
    return (
      <div key={ticket.id} className={ui.tight}>
        <p>
          {recap || <><b>{entry.status === 'win' ? 'Won' : `${hits} of ${ticket.legs.length} picks hit`}</b>
          {playing > 0 && `, ${playing} in progress`}{notStarted > 0 && `, ${notStarted} not started`}.</>}{' '}
          <span className={ui.muted}>
            {showsPayout && payout !== null && `${entry.status === 'win' ? 'Paid' : entry.status === 'loss' ? 'Would have paid' : 'Pays'} ${formatMoney(payout)}.`}
          </span>{' '}
          <BoostTag boost={ticket.boost} />
        </p>
        {entry.status === 'win' && <Confetti ticketId={ticket.id} />}
        <PickList legs={ticket.legs} highlighted={highlighted} />
      </div>
    )
  })
}
