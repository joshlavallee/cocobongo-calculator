import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { nflQuery } from '../api/queries.ts'
import { ChartTitle } from '../components/ChartTitle.tsx'
import { LossBars, RecordRanges } from '../components/charts.tsx'
import propStyles from '../components/props.module.css'
import { expectedChance } from '../lib/model/groupRecord.ts'
import { ticketResult } from '../lib/tickets.ts'
import { breakdown, DIMENSIONS, missesPerTicket, nearMisses, SAFE_CHANCE, saferProps, settledLegs, standouts, type DimensionId, type SettledLeg } from '../lib/insights.ts'
import { MARKETS } from '../lib/model/markets.ts'
import { formatPercent } from '../lib/odds.ts'
import { useGroupTickets } from '../state/tickets.ts'
import type { NflData } from '../lib/model/nflFile.ts'
import type { Ticket } from '../types.ts'
import ui from '../ui.module.css'

const DIMENSION_IDS = Object.keys(DIMENSIONS) as DimensionId[]
const CLOSE = 0.8
const TYPICAL_PICKS = 7
const average = (values: number[]) => (values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length)

export default function StatsPage() {
  const { tickets } = useGroupTickets()
  const { data: nfl } = useQuery({ ...nflQuery, enabled: tickets.length > 0 })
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
          {nfl && <Safer legs={legs} data={nfl} />}
          <Standouts legs={legs} />
          <Breakdown legs={legs} />
          <SunkTickets tickets={inSeason} />
        </>
      )}
    </div>
  )
}

function Tiles({ tickets, legs }: { tickets: Ticket[]; legs: SettledLeg[] }) {
  const results = tickets.map((ticket) => ticketResult(ticket.legs))
  const settled = results.filter((result) => result === 'win' || result === 'loss').length
  const hits = legs.filter(({ hit }) => hit).length
  const expected = average(legs.flatMap(({ leg }) => expectedChance(leg) ?? []))
  const close = nearMisses(legs).filter(({ share }) => share >= CLOSE).length
  return (
    <dl className={ui.tiles}>
      <div className={ui.tile}><dt>Tickets won</dt><dd>{results.filter((result) => result === 'win').length} of {settled}</dd><dd>{results.filter((result) => result === 'pending').length} pending</dd></div>
      <div className={ui.tile}><dt>Picks that hit</dt><dd>{formatPercent(hits / legs.length)}</dd><dd>{hits} of {legs.length}, expected {formatPercent(expected)}</dd></div>
      <div className={ui.tile}><dt>Near misses</dt><dd>{close}</dd><dd>reached {CLOSE * 100}% of the line or more</dd></div>
    </dl>
  )
}

/** Whether to swap some touchdowns for yards and catches, using the players we already pick. */
function Safer({ legs, data }: { legs: SettledLeg[]; data: NflData }) {
  const touchdowns = breakdown(legs, 'market').find(({ label }) => label === MARKETS.td.label)
  const safer = saferProps(legs, data)
  if (!touchdowns || safer.length === 0) return null
  const oneIn = (chance: number) => (chance > 0 ? `about 1 in ${Number((1 / chance ** TYPICAL_PICKS).toPrecision(2)).toLocaleString('en-US')}` : 'close to never')
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <ChartTitle lesson="ranges">Touchdowns or yards?</ChartTitle>
      <p>The same players on our touchdown picks, if we had taken their yards or catches instead. Each line is the highest one we'd have rated at {formatPercent(SAFE_CHANCE)} or better before the game.</p>
      <RecordRanges rows={[{ ...touchdowns, label: `${MARKETS.td.label} (what we picked)` }, ...safer]} />
      <p>At our touchdown rate, all {TYPICAL_PICKS} picks on a ticket hit {oneIn(touchdowns.hitRate)}. At {formatPercent(SAFE_CHANCE)} a pick it is {oneIn(SAFE_CHANCE)}, but the payout is far smaller.</p>
      <p className={ui.muted}>We have no old prices for those lines, so this shows how often they hit, not whether they make more money.</p>
    </section>
  )
}

function Standouts({ legs }: { legs: SettledLeg[] }) {
  const patterns = standouts(legs)
  const groups = [
    { title: 'Lean into', rows: patterns.filter((row) => row.hitRate > row.expected) },
    { title: 'Go easy on', rows: patterns.filter((row) => row.hitRate <= row.expected) },
  ]
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <h3>What stands out</h3>
      {patterns.length === 0 ? (
        <p>Nothing clear yet. Patterns need at least five picks and a gap bigger than luck usually explains.</p>
      ) : (
        <div className={propStyles.columns}>
          {groups.map(({ title, rows }) => (
            <div key={title} className={ui.tight}>
              <h4>{title}</h4>
              {rows.length === 0 && <p className={ui.muted}>Nothing yet.</p>}
              <ul className={ui.tight}>
                {rows.map((row) => (
                  <li key={`${row.dimension}-${row.label}`}>
                    <b>{row.label}</b> <span className={ui.muted}>({DIMENSIONS[row.dimension].label.toLowerCase()})</span>: {row.hits} of {row.picks} hit, {formatPercent(row.hitRate)} against {formatPercent(row.expected)} expected
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      <p className={ui.muted}>These are hints, not proof. With this many ways to slice the picks, a few will look special by chance.</p>
    </section>
  )
}

function Breakdown({ legs }: { legs: SettledLeg[] }) {
  const [dimension, setDimension] = useState<DimensionId>('market')
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <ChartTitle lesson="ranges">{`Hit rate by ${DIMENSIONS[dimension].label.toLowerCase()}`}</ChartTitle>
      <div className={ui.row} role="group" aria-label="Group picks by">
        {DIMENSION_IDS.map((id) => (
          <button key={id} type="button" className={propStyles.chip} aria-pressed={id === dimension} onClick={() => setDimension(id)}>{DIMENSIONS[id].label}</button>
        ))}
      </div>
      <RecordRanges key={dimension} rows={breakdown(legs, dimension)} limit={10} />
    </section>
  )
}

function SunkTickets({ tickets }: { tickets: Ticket[] }) {
  const counts = missesPerTicket(tickets)
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <ChartTitle lesson="losses">How tickets were lost</ChartTitle>
      <p className={ui.muted}>Picks that missed on each losing ticket.</p>
      <LossBars counts={counts} />
      {counts[0]!.tickets > 0 && <p>{counts[0]!.tickets} {counts[0]!.tickets === 1 ? 'ticket was' : 'tickets were'} a single pick away. Boxing one game may have been enough.</p>}
    </section>
  )
}
