import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { currentScoreboardQuery, nflQuery } from '../api/queries.ts'
import { BoostTag, DonationTag } from '../components/BoostTag.tsx'
import { BotHowTo } from '../components/BotHowTo.tsx'
import { Confetti } from '../components/Confetti.tsx'
import { Breakdown, Misses, Repeats, Safer, Sizes, Standouts, SunkTickets, Tiles } from '../components/InsightSections.tsx'
import propStyles from '../components/props.module.css'
import { PickDots, PickList } from '../components/SeasonWeeks.tsx'
import { settledLegs, tally } from '../lib/insights.ts'
import { formatMoney, formatPercent } from '../lib/odds.ts'
import { habitsOf, type Habits, type Member, type PersonalTicket } from '../lib/personalTickets.ts'
import { isSameWeek, weekLabel } from '../lib/season.ts'
import { personalPayout, ticketResult } from '../lib/tickets.ts'
import { useGroupTickets, usePersonalTickets } from '../state/tickets.ts'
import type { Ticket } from '../types.ts'
import styles from './TicketsPage.module.css'
import ui from '../ui.module.css'

/** Everyone's own tickets, one person at a time. */
export default function PersonalPage({ memberId }: { memberId: string | undefined }) {
  const { tickets, members, failed } = usePersonalTickets()
  const ticketsOf = ({ id }: Member) => tickets.filter(({ owner }) => owner === id)
  // Whoever has tickets comes first. The file is already in name order.
  const people = members.toSorted((first, second) => Number(ticketsOf(second).length > 0) - Number(ticketsOf(first).length > 0))
  const chosen = members.find(({ id }) => id === memberId)
  return (
    <div className={ui.stack}>
      <div>
        <h2>Personal Plops</h2>
        <p className={ui.muted}>Everyone's own tickets from Discord, with their stats and habits. None of it counts in the group's record.</p>
      </div>
      {failed && <p role="alert" className={ui.warn}>Some personal tickets couldn't be loaded. Reload to try again.</p>}
      {people.length > 0 && (
        <nav className={ui.row} aria-label="Whose tickets">
          {[{ id: '', name: 'Everyone' }, ...people].map(({ id, name }) => (
            <a key={id} href={id ? `#/personal/${id}` : '#/personal'} className={`${propStyles.chip} ${styles.person}`} aria-current={id === (chosen?.id ?? '') ? 'page' : undefined}>{name}</a>
          ))}
        </nav>
      )}
      {chosen ? <Person key={chosen.id} member={chosen} tickets={ticketsOf(chosen)} /> : <Everyone people={people} ticketsOf={ticketsOf} />}
    </div>
  )
}

function Everyone({ people, ticketsOf }: { people: Member[]; ticketsOf: (member: Member) => PersonalTicket[] }) {
  const rows = people.map((member) => ({ member, tickets: ticketsOf(member) })).filter(({ tickets }) => tickets.length > 0)
    .map(({ member, tickets }) => ({ member, tickets, picks: tally(tickets.flatMap(({ legs }) => legs)), habits: habitsOf(tickets) }))
    .sort((first, second) => second.picks.hits / (second.picks.picks || 1) - first.picks.hits / (first.picks.picks || 1) || second.tickets.length - first.tickets.length)
  if (rows.length === 0) return <section className={`${ui.card} ${ui.tight}`}><h3>No personal tickets yet</h3><BotHowTo channel="personal" /></section>
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <h3>How everyone is doing</h3>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- lets keyboards scroll it */}
      <div className={ui.scroll} tabIndex={0} role="region" aria-label="How everyone is doing">
        <table>
          <thead><tr><th scope="col">Name</th><th scope="col">Tickets won</th><th scope="col">Picks hit</th><th scope="col">Hit rate</th><th scope="col">Expected</th><th scope="col">Favourite prop</th></tr></thead>
          <tbody>
            {rows.map(({ member, tickets, picks, habits }) => (
              <tr key={member.id}>
                <th scope="row"><a href={`#/personal/${member.id}`}>{member.name}</a></th>
                <td>{tickets.filter(({ legs }) => ticketResult(legs) === 'win').length} of {tickets.length}</td>
                <td>{picks.hits} of {picks.picks}</td>
                <td>{picks.picks === 0 ? 'To play' : formatPercent(picks.hits / picks.picks)}</td>
                <td>{formatPercent(picks.expected)}</td>
                <td>{habits?.favourites.prop?.label ?? 'None yet'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={ui.muted}>Expected is how many should have hit going by our estimates, so beating it says more than the hit rate alone.</p>
    </section>
  )
}

function Person({ member: { name }, tickets }: { member: Member; tickets: PersonalTicket[] }) {
  const { tickets: group } = useGroupTickets()
  const { data: nfl } = useQuery({ ...nflQuery, enabled: tickets.length > 0 })
  const [season, setSeason] = useState('all')
  if (tickets.length === 0) {
    return <section className={`${ui.card} ${ui.tight}`}><h3>No tickets added for {name}</h3><p>Here's how to add one with the bot:</p><BotHowTo channel="personal" /><p className={ui.muted}>More on <a href="#/bot">Our Bot</a>.</p></section>
  }
  const seasons = [...new Set(tickets.map((ticket) => ticket.season))].sort((first, second) => second - first)
  const inSeason = season === 'all' ? tickets : tickets.filter((ticket) => String(ticket.season) === season)
  const legs = settledLegs(inSeason, nfl)
  return (
    <>
      {seasons.length > 1 && (
        <div className={ui.formGrid}>
          <label className={ui.field}>
            Season
            <select value={season} onChange={(event) => setSeason(event.target.value)}>
              <option value="all">All seasons</option>
              {seasons.map((year) => <option key={year}>{year}</option>)}
            </select>
          </label>
        </div>
      )}
      {legs.length > 0 && <Tiles tickets={inSeason} legs={legs} />}
      <Tickets name={name} tickets={inSeason} />
      <HabitTable name={name} own={habitsOf(inSeason)} group={habitsOf(group)} />
      {legs.length === 0 ? <p className={ui.muted}>More shows up here once a pick has a result.</p> : (
        <>
          <Standouts legs={legs} />
          <Misses legs={legs} name={name} />
          <Breakdown legs={legs} />
          <Repeats legs={legs} name={name} />
          {nfl && <Safer legs={legs} data={nfl} name={name} />}
          <Sizes tickets={inSeason} legs={legs} name={name} />
          <SunkTickets tickets={inSeason} />
        </>
      )}
    </>
  )
}

/** Their habits beside the group's, where a bias is easiest to see. */
function HabitTable({ name, own, group }: { name: string; own: Habits | null; group: Habits | null }) {
  if (!own) return null
  const most = (favourite: Habits['favourites']['prop'], picks: number) => (favourite ? `${favourite.label} (${favourite.picks} of ${picks})` : 'None yet')
  const rows: { label: string; of: (habits: Habits) => string }[] = [
    { label: 'Picks on a ticket', of: ({ picksPerTicket }) => picksPerTicket.toFixed(1) },
    { label: 'Picks that are touchdowns', of: ({ touchdownShare }) => formatPercent(touchdownShare) },
    { label: 'Chance of the average pick', of: ({ averageChance }) => formatPercent(averageChance) },
    { label: 'Favourite prop', of: ({ favourites, picks }) => most(favourites.prop, picks) },
    { label: 'Favourite player', of: ({ favourites, picks }) => most(favourites.player, picks) },
    { label: 'Favourite team', of: ({ favourites, picks }) => most(favourites.team, picks) },
  ]
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <h3>{name}'s habits</h3>
      <p className={ui.muted}>Every pick counts here, played or not. A lower chance on the average pick means longer shots.</p>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- lets keyboards scroll it */}
      <div className={ui.scroll} tabIndex={0} role="region" aria-label={`${name}'s habits`}>
        <table className={styles.compare}>
          <thead><tr><th scope="col">Habit</th><th scope="col">{name}</th>{group && <th scope="col">The group</th>}</tr></thead>
          <tbody>{rows.map(({ label, of }) => <tr key={label}><th scope="row">{label}</th><td>{of(own)}</td>{group && <td>{of(group)}</td>}</tr>)}</tbody>
        </table>
      </div>
    </section>
  )
}

/** Newest first. This week's start open, until someone opens or closes one. */
function Tickets({ name, tickets }: { name: string; tickets: PersonalTicket[] }) {
  const newest = tickets.toReversed()
  const { data: scoreboard } = useQuery(currentScoreboardQuery)
  const [chosen, setChosen] = useState<ReadonlySet<string> | null>(null)
  const open = chosen ?? new Set(newest.filter((ticket) => isSameWeek(ticket, scoreboard?.current)).map(({ id }) => id))
  const toggle = (id: string) => {
    const next = new Set(open)
    if (!next.delete(id)) next.add(id)
    setChosen(next)
  }
  return (
    <section className={ui.tight} aria-label={`${name}'s tickets`}>
      <h3>{name}'s tickets</h3>
      <ul className={styles.list}>{newest.map((ticket) => <TicketRow key={ticket.id} ticket={ticket} isOpen={open.has(ticket.id)} onToggle={() => toggle(ticket.id)} />)}</ul>
    </section>
  )
}

function statusOf({ legs }: Ticket): string {
  const result = ticketResult(legs)
  const { hits, picks } = tally(legs)
  return result === 'win' ? 'Won' : result === 'push' ? 'Refunded' : picks === 0 ? 'Placed' : `${hits}/${picks} hit`
}

function TicketRow({ ticket, isOpen, onToggle }: { ticket: PersonalTicket; isOpen: boolean; onToggle: () => void }) {
  const { id, legs, season } = ticket
  const result = ticketResult(legs)
  const payout = personalPayout(ticket)
  const panelId = `personal-${id}`
  return (
    <li className={styles.week} data-status={result}>
      <button type="button" className={styles.head} aria-expanded={isOpen} aria-controls={panelId} onClick={onToggle}>
        <span className={styles.title}><b>{weekLabel(ticket)}</b> <small>{season}</small> <BoostTag boost={ticket.boost} /> <DonationTag isDonation={ticket.isDonation} /></span>
        <PickDots legs={legs} />
        <span className={styles.status}>{statusOf(ticket)}</span>
        {payout !== null && <span className={styles.payout}>{result === 'win' ? 'Paid' : 'To win'} {formatMoney(payout)}</span>}
        <svg className={styles.arrow} viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
      </button>
      <div id={panelId} hidden={!isOpen} className={styles.panel}>{isOpen && <>{result === 'win' && <Confetti ticketId={id} />}<PickList legs={legs} /></>}</div>
    </li>
  )
}
