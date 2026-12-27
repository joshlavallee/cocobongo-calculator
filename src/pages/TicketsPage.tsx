import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { currentScoreboardQuery } from '../api/queries.ts'
import { BoostTag, DonationCount } from '../components/BoostTag.tsx'
import { WeekRecap } from '../components/WeekRecap.tsx'
import { PickDots, sundayOf, weekStatus } from '../components/SeasonWeeks.tsx'
import { formatMoney } from '../lib/odds.ts'
import { isSameWeek, ticketWeeks, type TicketWeek } from '../lib/season.ts'
import type { PersonalTicket } from '../lib/personalTickets.ts'
import { ticketPayout } from '../lib/tickets.ts'
import { useGroupTickets, usePersonalTickets } from '../state/tickets.ts'
import { useAutoGrade } from '../state/useAutoGrade.ts'
import styles from './TicketsPage.module.css'
import { LastCheck } from '../components/LastCheck.tsx'
import ui from '../ui.module.css'

/** This week has nothing to open until a ticket is in: its games are on This Week. */
const canOpen = ({ status }: TicketWeek, donations: PersonalTicket[]) => status !== 'due' || donations.length > 0
const keyOf = ({ season, seasonType, week }: TicketWeek) => `${season}-${seasonType}-${week}`

export default function TicketsPage() {
  const { tickets, failed } = useGroupTickets()
  const { tickets: personal } = usePersonalTickets()
  const donationsIn = (entry: TicketWeek) => personal.filter((ticket) => ticket.isDonation && isSameWeek(ticket, entry))
  const { data: scoreboard, dataUpdatedAt } = useQuery(currentScoreboardQuery)
  const { waiting, isFetching, failed: unchecked, error, refetch } = useAutoGrade()
  const current = scoreboard?.current
  const years = [...new Set([...tickets.map(({ season }) => season), ...(current ? [current.season] : [])])].sort((first, second) => second - first)
  const seasons = years.map((season) => ({
    season,
    // A season that is over shows every week. Until we know the current week, only weeks with a ticket show.
    weeks: ticketWeeks(tickets, current?.season === season ? current : { season, seasonType: 3, week: 4 }, dataUpdatedAt)
      .filter((entry) => current || entry.tickets.length > 0).reverse(),
  })).filter(({ weeks }) => weeks.length > 0)
  // Only this week's tickets start open, until someone opens or closes one.
  const [chosen, setChosen] = useState<ReadonlySet<string> | null>(null)
  const open = chosen ?? new Set(seasons.flatMap(({ weeks }) => weeks.filter((entry) => (entry.tickets.length > 0 || donationsIn(entry).length > 0) && isSameWeek(entry, current)).map(keyOf)))
  const openable = seasons.flatMap(({ weeks }) => weeks.filter((entry) => canOpen(entry, donationsIn(entry))).map(keyOf))
  const allOpen = openable.length > 0 && openable.every((key) => open.has(key))
  const toggle = (key: string) => {
    const next = new Set(open)
    if (!next.delete(key)) next.add(key)
    setChosen(next)
  }

  return (
    <div className={ui.stack}>
      <div className={ui.between}>
        <div>
          <h2>Past Tickets</h2>
          <p className={ui.muted} role="status">
            {waiting === 0 ? 'Choose a week to see its picks and scores.' : isFetching ? 'Checking results…' : `Waiting on ${waiting} ${waiting === 1 ? 'game' : 'games'}.`}
          </p>
          <LastCheck />
        </div>
        <div className={ui.row}>
          {waiting > 0 && <button type="button" className={ui.button} disabled={isFetching} onClick={() => refetch()}>Check now</button>}
          {openable.length > 1 && <button type="button" className={ui.button} onClick={() => setChosen(new Set(allOpen ? [] : openable))}>{allOpen ? 'Close all' : 'Open all'}</button>}
        </div>
      </div>
      {error && <p role="alert" className={ui.warn}>{error.message} Will try again shortly.</p>}
      {!error && unchecked > 0 && <p role="alert" className={ui.warn}>Couldn't check {unchecked} {unchecked === 1 ? 'game' : 'games'}. Will try again shortly.</p>}
      {failed && <p role="alert" className={ui.warn}>Some tickets couldn't be loaded. Reload to try again.</p>}
      {seasons.map(({ season, weeks }) => <Season key={season} season={season} weeks={weeks} donationsIn={donationsIn} open={open} onToggle={toggle} />)}
    </div>
  )
}

function Season({ season, weeks, donationsIn, open, onToggle }: { season: number; weeks: TicketWeek[]; donationsIn: (entry: TicketWeek) => PersonalTicket[]; open: ReadonlySet<string>; onToggle: (key: string) => void }) {
  const hits = weeks.reduce((sum, entry) => sum + entry.hits, 0)
  const settled = weeks.reduce((sum, entry) => sum + entry.settled, 0)
  const won = weeks.filter(({ status }) => status === 'win').length
  return (
    <section className={ui.tight} aria-label={`${season} tickets`}>
      <div className={ui.between}>
        <h3>{season}</h3>
        <span className={ui.muted}>{won} won · {hits} of {settled} picks hit</span>
      </div>
      <ul className={styles.list}>
        {weeks.map((entry) => <Week key={keyOf(entry)} entry={entry} donations={donationsIn(entry)} isOpen={open.has(keyOf(entry))} onToggle={() => onToggle(keyOf(entry))} />)}
      </ul>
    </section>
  )
}

function Week({ entry, donations, isOpen, onToggle }: { entry: TicketWeek; donations: PersonalTicket[]; isOpen: boolean; onToggle: () => void }) {
  const [ticket] = entry.tickets
  const payout = ticket ? ticketPayout(ticket) : null
  const title = <span className={styles.title}><b>{entry.label}</b> <small>{sundayOf(entry)}</small> <BoostTag boost={ticket?.boost} /> <DonationCount count={donations.length} /></span>
  if (!canOpen(entry, donations)) {
    return <li className={styles.week} data-status={entry.status}><div className={styles.head}>{title}<span className={styles.status}>{weekStatus(entry)}</span></div></li>
  }
  const panelId = `ticket-${keyOf(entry)}`
  return (
    <li className={styles.week} data-status={entry.status}>
      <button type="button" className={styles.head} aria-expanded={isOpen} aria-controls={panelId} onClick={onToggle}>
        {title}
        <PickDots legs={entry.tickets.flatMap(({ legs }) => legs)} />
        <span className={styles.status}>{weekStatus(entry)}</span>
        {payout !== null && <span className={styles.payout}>{entry.status === 'win' ? 'Paid' : 'To win'} {formatMoney(payout)}</span>}
        <svg className={styles.arrow} viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
      </button>
      <div id={panelId} hidden={!isOpen} className={styles.panel}>{isOpen && <WeekRecap entry={entry} donations={donations} />}</div>
    </li>
  )
}
