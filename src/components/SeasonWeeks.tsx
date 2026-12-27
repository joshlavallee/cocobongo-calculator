import { formatMoney } from '../lib/odds.ts'
import type { TicketWeek } from '../lib/season.ts'
import { recapOf } from '../lib/recap.ts'
import { progressOf, shortStatus, ticketPayout } from '../lib/tickets.ts'
import { useGroupTickets } from '../state/tickets.ts'
import type { LivePick } from '../lib/tickets.ts'
import { useClock, useLivePick } from '../state/useAutoGrade.ts'
import { BoostTag } from './BoostTag.tsx'
import { Confetti } from './Confetti.tsx'
import type { CSSProperties } from 'react'
import type { Leg } from '../types.ts'
import { WinChance } from './WinChance.tsx'
import { PickResult } from './PickResult.tsx'
import styles from './SeasonWeeks.module.css'
import ui from '../ui.module.css'

const sundayFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' })
export const sundayOf = ({ sunday }: Pick<TicketWeek, 'sunday'>) => `Sunday, ${sundayFormat.format(sunday)}`

/** The short line under a week: "4/8 hit", "Not found". */
export function WeekStatus({ entry: { status, tickets } }: { entry: TicketWeek }) {
  const [liveOf, now] = [useLivePick(), useClock()]
  if (status === 'missing') return 'No ticket'
  return status === 'due' ? 'On Deck' : shortStatus(tickets.flatMap(({ legs }) => legs), liveOf, now)
}

/** While a game is on, a pick that is already there counts as hit, and an under already passed as missed. */
const dotFor = (leg: Leg, live: LivePick | null) => (live ? (live.reached ? 'hit' : live.isLost ? 'miss' : 'live') : leg.result)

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

/** "3 of 6 picks hit, 2 in progress, 1 missed." Counts of none are left out. */
export function Standing({ legs }: { legs: Leg[] }) {
  const { hits, playing, missed, notStarted, refunded } = progressOf(legs, useLivePick(), useClock())
  const rest = ([[playing, 'in progress'], [missed, 'missed'], [notStarted, 'not started'], [refunded, 'refunded']] as const).filter(([count]) => count > 0)
  return <><b>{hits} of {legs.length} picks hit</b>{rest.map(([count, label]) => `, ${count} ${label}`).join('')}.</>
}

/** The picks of one week, or where to look when the ticket is missing. */
export function WeekTicket({ entry, showsPayout = true, highlighted = [] }: { entry: TicketWeek; showsPayout?: boolean; highlighted?: Leg[] }) {
  const { tickets } = useGroupTickets()
  if (entry.status === 'due') return <p className={ui.muted}>This week's ticket isn't in yet. It goes in before the early kickoffs on {sundayOf(entry)}.</p>
  if (entry.status === 'missing') {
    return <p><b className={ui.warn}>We don't have the {entry.label} ticket.</b> It was placed on {sundayOf(entry)}.</p>
  }
  return entry.tickets.map((ticket) => {
    const payout = ticketPayout(ticket)
    const recap = recapOf(ticket, tickets)
    return (
      <div key={ticket.id} className={ui.tight}>
        <p>
          {recap || (entry.status === 'win' ? <b>Won.</b> : <Standing legs={ticket.legs} />)}{' '}
          <span className={ui.muted}>
            {showsPayout && payout !== null && `${entry.status === 'win' ? 'Paid' : entry.status === 'loss' ? 'Would have paid' : 'Pays'} ${formatMoney(payout)}.`}
          </span>{' '}
          <BoostTag boost={ticket.boost} />
        </p>
        <WinChance ticket={ticket} />
        {entry.status === 'win' && <Confetti ticketId={ticket.id} />}
        <PickList legs={ticket.legs} highlighted={highlighted} />
      </div>
    )
  })
}
