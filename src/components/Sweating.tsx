import { formatMoney } from '../lib/odds.ts'
import { lastPick, personalPayout, ticketPayout } from '../lib/tickets.ts'
import { useLivePick } from '../state/useAutoGrade.ts'
import { useGroupTickets, usePersonalTickets } from '../state/tickets.ts'
import { DonationTag } from './BoostTag.tsx'
import { PickResult } from './PickResult.tsx'
import { WinChance } from './WinChance.tsx'
import styles from './Sweating.module.css'
import ui from '../ui.module.css'

/** Tickets with every pick in but one. Nothing at all when there are none. */
export function Sweating() {
  const { tickets: group } = useGroupTickets()
  const { tickets: personal, members } = usePersonalTickets()
  const liveOf = useLivePick()
  const nameOf = (owner: string) => members.find(({ id }) => id === owner)?.name ?? 'Someone'
  const close = [
    ...group.map((ticket) => ({ ticket, title: 'Our ticket', payout: ticketPayout(ticket), isDonation: false })),
    ...personal.map((ticket) => ({ ticket, title: nameOf(ticket.owner), payout: personalPayout(ticket), isDonation: ticket.isDonation })),
  ].flatMap(({ ticket, ...rest }) => { const last = lastPick(ticket.legs, liveOf); return last ? [{ ...rest, ticket, last }] : [] })
    .sort((first, second) => (second.payout ?? 0) - (first.payout ?? 0))
  if (close.length === 0) return null
  return (
    <section className={`${ui.card} ${ui.tight} ${styles.sweat}`}>
      <h3>🔥 One pick away</h3>
      <ul className={styles.list}>
        {close.map(({ ticket, title, payout, last, isDonation }) => (
          <li key={ticket.id}>
            <p><b>{title}</b> <DonationTag isDonation={isDonation} /> <span className={ui.muted}>{ticket.legs.length - 1} of {ticket.legs.length} in{payout !== null && ` · to win ${formatMoney(payout)}`}</span></p>
            <WinChance ticket={ticket} />
            <PickResult leg={last} live={liveOf(last)} />
          </li>
        ))}
      </ul>
    </section>
  )
}
