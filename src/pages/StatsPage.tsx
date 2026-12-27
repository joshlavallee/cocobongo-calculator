import { useMemo, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { bumsQuery } from '../api/queries.ts'
import { BumBadge } from '../components/Bums.tsx'
import { Breakdown, Misses, Repeats, Safer, Sizes, Standouts, SunkTickets, Tiles } from '../components/InsightSections.tsx'
import propStyles from '../components/props.module.css'
import { botScoreboard, labelVerdict, settledLegs, type Tally } from '../lib/insights.ts'
import type { LabelTally, NflData } from '../lib/model/nflFile.ts'
import { formatPercent } from '../lib/odds.ts'
import { bumScorecard } from '../lib/scorecard.ts'
import { weekLabel } from '../lib/season.ts'
import { useFullHistory } from '../state/useFullHistory.ts'
import { useBotTickets, useGroupTickets } from '../state/tickets.ts'
import type { Ticket } from '../types.ts'
import ui from '../ui.module.css'

export default function StatsPage() {
  const { tickets } = useGroupTickets()
  const { data: nfl } = useFullHistory(tickets.length > 0)
  const [season, setSeason] = useState('all')
  const seasons = [...new Set(tickets.map((ticket) => ticket.season))].sort((first, second) => second - first)
  const inSeason = season === 'all' ? tickets : tickets.filter((ticket) => String(ticket.season) === season)
  const legs = settledLegs(inSeason, nfl)

  return (
    <div className={ui.stack}>
      <h2>Insight</h2>
      {legs.length === 0 ? (
        <section className={`${ui.card} ${ui.tight}`}>
          <h3>No settled picks yet</h3>
          <p>Patterns show up here once a ticket has results.</p>
        </section>
      ) : (
        <>
          <div className={ui.formGrid}>
            <label className={ui.field}>
              Season
              <select value={season} onChange={(event) => setSeason(event.target.value)}>
                <option value="all">All seasons</option>
                {seasons.map((year) => <option key={year}>{year}</option>)}
              </select>
            </label>
          </div>
          <Tiles tickets={inSeason} legs={legs} />
          <Misses legs={legs} />
          <BotScore tickets={inSeason} />
          {nfl && <Safer legs={legs} data={nfl} />}
          <Standouts legs={legs} />
          <Repeats legs={legs} />
          <Breakdown legs={legs} />
          <Sizes tickets={inSeason} legs={legs} />
          <SunkTickets tickets={inSeason} />
          {nfl && <LabelScore data={nfl} />}
        </>
      )}
    </div>
  )
}

/** Whether players with a label really do worse than their form says. */
function LabelScore({ data }: { data: NflData }) {
  const { tickets } = useGroupTickets()
  const { data: bums } = useQuery(bumsQuery)
  const scores = useMemo(() => bums && bumScorecard(bums, data, tickets), [bums, data, tickets])
  if (!scores) return null
  const badge = (status: 'bum' | 'banned') => <BumBadge status={status} isOurs={false} burnedUs={false} />
  const rows: { key: string; label: ReactNode; tally: LabelTally }[] = [
    { key: 'banned', label: <>{badge('banned')} scored</>, tally: scores.banned },
    { key: 'bum', label: <>{badge('bum')} scored</>, tally: scores.bum },
    { key: 'clear', label: 'No label, scored', tally: scores.clear },
    { key: 'due-td', label: '⏰ DUE for a touchdown, scored', tally: data.due.touchdowns },
    { key: 'due-other', label: '⏰ DUE on other props, reached their usual line', tally: data.due.others },
  ]
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <h3>Do the labels mean anything?</h3>
      <p className={ui.muted}>Every game this season that a player went into with the label, against what we'd have expected of them without it.</p>
      <ul>
        {rows.map(({ key, label, tally }) => (
          <li key={key} className={propStyles.row} style={{ gridTemplateColumns: 'minmax(0, 1fr) auto' }}>
            <div>
              <b>{label}</b>
              <p className={ui.muted}>{tally.games === 0 ? 'No games yet' : `${formatPercent(tally.reached / tally.games)} of ${tally.games.toLocaleString('en-US')} games, expected ${formatPercent(tally.expected / tally.games)}`}</p>
            </div>
            <span>{labelVerdict(tally)}</span>
          </li>
        ))}
      </ul>
      <p className={ui.muted}>"Could be luck" means the gap is small for that many games.</p>
    </section>
  )
}

/** Fewer picks than this says more about luck than skill. */
const ENOUGH = 40

function BotScore({ tickets }: { tickets: Ticket[] }) {
  const { tickets: bot } = useBotTickets()
  const { ours, bots, weeks } = botScoreboard(tickets, bot)
  const rate = ({ hits, picks }: Tally) => (picks === 0 ? null : hits / picks)
  const cell = (tally: Tally) => (tally.picks === 0 ? 'to play' : `${tally.hits} of ${tally.picks}`)
  const [ourRate, botRate] = [rate(ours), rate(bots)]
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <h3>Us against the bot</h3>
      <p className={ui.muted}>The bot's picks are saved before each kickoff and can't change after it. Only weeks where we both have a ticket count.</p>
      {weeks.length === 0 ? <p>This starts with week 16 of 2026. The first score shows up once that week's ticket is in.</p> : (
        <>
          <dl className={ui.tiles}>
            {[{ name: 'Us', tally: ours }, { name: '🤖 The bot', tally: bots }].map(({ name, tally }) => (
              <div key={name} className={ui.tile}><dt>{name}</dt><dd>{formatPercent(rate(tally))}</dd><dd>{tally.hits} of {tally.picks} hit{tally.expected !== null && `, expected ${formatPercent(tally.expected)}`}</dd></div>
            ))}
          </dl>
          {ourRate !== null && botRate !== null && (
            <p>
              {ourRate === botRate ? "It's a tie so far." : `${ourRate > botRate ? 'We are' : 'The bot is'} ahead by ${Math.round(Math.abs(ourRate - botRate) * 100)} points.`}
              {Math.min(ours.picks, bots.picks) < ENOUGH && ' It takes about 40 picks each before that means much.'} Harder picks hit less often, so compare each side with what it expected too.
            </p>
          )}
          <div className={ui.scroll}>
            <table>
              <thead><tr><th scope="col">Week</th><th scope="col">Us</th><th scope="col">The bot</th></tr></thead>
              <tbody>{weeks.map(({ ticket, ours: us, bots: them }) => <tr key={ticket.id}><th scope="row">{weekLabel(ticket)}</th><td>{cell(us)}</td><td>{cell(them)}</td></tr>)}</tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}
