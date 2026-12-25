import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { nflQuery } from '../api/queries.ts'
import { SeasonWeeks } from '../components/SeasonWeeks.tsx'
import { HeatTable, LineChart, RecordRanges } from '../components/charts.tsx'
import chartStyles from '../components/charts.module.css'
import propStyles from '../components/props.module.css'
import { lineText } from '../lib/describe.ts'
import { bankroll, fundHistory, summarise } from '../lib/analytics.ts'
import { breakdown, DIMENSIONS, missesPerTicket, nearMisses, SAFE_CHANCE, saferProps, settledLegs, standouts, type DimensionId, type SettledLeg } from '../lib/insights.ts'
import { MARKET_IDS, MARKETS } from '../lib/model/markets.ts'
import { formatMoney, formatPercent } from '../lib/odds.ts'
import { useAppData } from '../state/data.ts'
import type { NflData } from '../lib/model/nflFile.ts'
import type { Ticket } from '../types.ts'
import ui from '../ui.module.css'

const DIMENSION_IDS = Object.keys(DIMENSIONS) as DimensionId[]
const CLOSE = 0.8
const TYPICAL_PICKS = 7
const average = (values: number[]) => (values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length)

export default function StatsPage() {
  const { tickets } = useAppData()
  const { data: nfl } = useQuery({ ...nflQuery, enabled: tickets.length > 0 })
  const [season, setSeason] = useState('all')
  const [member, setMember] = useState('all')
  const seasons = [...new Set(tickets.map((ticket) => ticket.season))].sort((first, second) => second - first)
  const inSeason = season === 'all' ? tickets : tickets.filter((ticket) => String(ticket.season) === season)
  const allLegs = settledLegs(inSeason, nfl)
  const pickers = [...new Set(allLegs.flatMap(({ leg }) => leg.member ?? []))].sort()
  const chosen = pickers.includes(member) ? member : 'all'
  const legs = chosen === 'all' ? allLegs : allLegs.filter(({ leg }) => leg.member === chosen)

  return (
    <div className={ui.stack}>
      <h2>Insights</h2>
      <SeasonWeeks />
      <Fund tickets={tickets} />
      {allLegs.length === 0 ? (
        <section className={`${ui.card} ${ui.tight}`}>
          <h3>No settled picks yet</h3>
          <p>Your patterns show up here once picks have results. The quickest start is to <a href="#/tickets">upload screenshots of past tickets</a>: they are graded straight away from that week's stats.</p>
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
            {pickers.length > 0 && <label className={ui.field}>
              Picks by
              <select value={chosen} onChange={(event) => setMember(event.target.value)}>
                <option value="all">Everyone</option>
                {pickers.map((name) => <option key={name}>{name}</option>)}
              </select>
            </label>}
          </div>
          <Tiles tickets={inSeason} legs={legs} />
          {nfl && <Safer legs={legs} data={nfl} />}
          <Standouts legs={legs} />
          <Breakdown legs={legs} />
          {chosen === 'all' && pickers.length > 0 && <MemberGrid legs={allLegs} members={pickers} />}
          <div className={propStyles.columns}>
            <NearMisses legs={legs} />
            <SunkTickets tickets={inSeason} />
          </div>
        </>
      )}
    </div>
  )
}

function Fund({ tickets }: { tickets: Ticket[] }) {
  const { startingBankroll, tripGoal } = useAppData()
  const money = bankroll(tickets, startingBankroll)
  const history = fundHistory(tickets, startingBankroll)
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <h3>Coco Bongo fund 🍑</h3>
      {tripGoal === null ? (
        <p>{formatMoney(money.balance)} in the pot. <a href="#/group">Set the trip cost</a> to track a goal.</p>
      ) : (
        <>
          <p>{formatMoney(money.balance)} of {formatMoney(tripGoal)}. {money.balance >= tripGoal ? 'Goal reached. Book it.' : `${formatMoney(tripGoal - money.balance)} to go.`}</p>
          <progress max={tripGoal} value={Math.max(0, money.balance)} aria-label="Trip fund" style={{ width: '100%', accentColor: 'var(--pink)' }} />
        </>
      )}
      {money.atRisk > 0 && <p className={ui.muted}>{formatMoney(money.atRisk)} is on pending tickets and already taken out of the fund.</p>}
      {history.length >= 2 && (
        <LineChart
          resting="The pot after each settled ticket. Hover a point for details."
          format={(value) => `$${Math.round(value).toLocaleString('en-US')}`}
          points={history.map(({ ticket, balance }) => ({
            key: ticket.id, label: `W${ticket.week}`, value: balance,
            description: `${ticket.season} week ${ticket.week}: ${formatMoney(balance)}`,
          }))}
        />
      )}
    </section>
  )
}

function Tiles({ tickets, legs }: { tickets: Ticket[]; legs: SettledLeg[] }) {
  const summary = summarise(tickets)
  const [all] = breakdown(legs.map((entry) => ({ ...entry, leg: { ...entry.leg, member: 'all' } })), 'member')
  const close = nearMisses(legs).filter(({ share }) => share >= CLOSE).length
  return (
    <dl className={ui.tiles}>
      <div className={ui.tile}><dt>Tickets won</dt><dd>{summary.wins} of {summary.wins + summary.losses}</dd><dd>{summary.pending} pending</dd></div>
      <div className={ui.tile}><dt>Picks that hit</dt><dd>{formatPercent(all?.hitRate ?? null)}</dd><dd>{all?.hits ?? 0} of {all?.picks ?? 0}, expected {formatPercent(all?.expected ?? null)}</dd></div>
      <div className={ui.tile}><dt>Profit</dt><dd className={summary.net >= 0 ? ui.good : ui.bad}>{formatMoney(summary.net)}</dd><dd>on {formatMoney(summary.wagered)} of our own money</dd></div>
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
      <h3>Touchdowns or yards?</h3>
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
      <h3>Hit rate by {DIMENSIONS[dimension].label.toLowerCase()}</h3>
      <div className={ui.row} role="group" aria-label="Group picks by">
        {DIMENSION_IDS.filter((id) => id !== 'member' || legs.some(({ leg }) => leg.member !== null)).map((id) => (
          <button key={id} type="button" className={propStyles.chip} aria-pressed={id === dimension} onClick={() => setDimension(id)}>{DIMENSIONS[id].label}</button>
        ))}
      </div>
      <RecordRanges key={dimension} rows={breakdown(legs, dimension)} limit={10} />
    </section>
  )
}

function MemberGrid({ legs, members }: { legs: SettledLeg[]; members: string[] }) {
  const used = MARKET_IDS.filter((id) => legs.some(({ leg }) => leg.market === id))
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <h3>Who is good at what</h3>
      <p className={ui.muted}>Hits out of picks. Orange beats expectations and blue falls short. Pale cells rest on few picks.</p>
      <HeatTable
        corner="Member"
        fullAt={0.3}
        columns={used.map((id) => ({ key: id, label: MARKETS[id].short }))}
        rows={members.map((name) => ({
          key: name, label: name,
          cells: used.map((id) => {
            const [row] = breakdown(legs.filter(({ leg }) => leg.member === name && leg.market === id), 'market')
            if (!row) return { key: id, value: null, text: '–', title: `${name} has no ${MARKETS[id].label.toLowerCase()} picks` }
            return {
              key: id, text: `${row.hits}/${row.picks}`,
              value: row.expected === null ? null : ((row.hitRate - row.expected) * row.picks) / (row.picks + 5),
              title: `${name}, ${MARKETS[id].label}: ${formatPercent(row.hitRate)} hit, ${formatPercent(row.expected)} expected`,
            }
          }),
        }))}
      />
    </section>
  )
}

function NearMisses({ legs }: { legs: SettledLeg[] }) {
  const misses = nearMisses(legs)
  const typical = average(misses.map(({ share }) => share))
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <h3>Closest misses</h3>
      {misses.length === 0 ? <p className={ui.muted}>No yardage or catch lines missed yet.</p> : (
        <>
          <p className={ui.muted}>Missed lines reached {formatPercent(typical)} of the number on average. If many land above 90%, take a lower alternate line.</p>
          <ul className={chartStyles.bars}>
            {misses.slice(0, 8).map(({ leg, ticket, share }) => (
              <li key={leg.id} className={ui.tight}>
                <span><b>{leg.playerName}</b> had {leg.actual}, needed {lineText(leg.market, leg.line)} <span className={ui.muted}>W{ticket.week} {ticket.season}</span></span>
                <span className={propStyles.meter} style={{ width: '100%' }} aria-hidden="true"><i style={{ width: `${share * 100}%` }} /></span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

function SunkTickets({ tickets }: { tickets: Ticket[] }) {
  const counts = missesPerTicket(tickets)
  const most = Math.max(1, ...counts.map((entry) => entry.tickets))
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <h3>How tickets were lost</h3>
      <p className={ui.muted}>Picks that missed on each losing ticket.</p>
      <ul className={chartStyles.bars}>
        {counts.map(({ misses, tickets: lost }) => (
          <li key={misses} className={chartStyles.bar}>
            <span>{misses === 4 ? '4 or more' : misses} {misses === 1 ? 'miss' : 'misses'}</span>
            <span className={chartStyles.barTrack} aria-hidden="true"><i className={chartStyles.barFill} style={{ left: 0, width: `${(lost / most) * 100}%`, background: 'var(--primary)', borderRadius: '0 4px 4px 0' }} /></span>
            <output>{lost}</output>
          </li>
        ))}
      </ul>
      {counts[0]!.tickets > 0 && <p>{counts[0]!.tickets} {counts[0]!.tickets === 1 ? 'ticket was' : 'tickets were'} a single pick away. Boxing one game may have been enough.</p>}
    </section>
  )
}
