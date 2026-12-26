import { useMemo, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { bumsQuery, nflQuery } from '../api/queries.ts'
import { BumBadge, BumTag } from '../components/Bums.tsx'
import { ChartTitle } from '../components/ChartTitle.tsx'
import { LossBars, RecordRanges, SizeTable } from '../components/charts.tsx'
import propStyles from '../components/props.module.css'
import { expectedChance } from '../lib/model/groupRecord.ts'
import { ticketResult } from '../lib/tickets.ts'
import { botScoreboard, breakdown, DIMENSIONS, missesPerTicket, labelVerdict, nearMisses, repeatOffenders, SAFE_CHANCE, saferProps, settledLegs, standouts, ticketSizes, type Tally, type DimensionId, type SettledLeg } from '../lib/insights.ts'
import { MARKETS } from '../lib/model/markets.ts'
import { formatPercent } from '../lib/odds.ts'
import { CLOSE, MISS_REASON_IDS, MISS_REASONS, missReason } from '../lib/misses.ts'
import { bumScorecard } from '../lib/scorecard.ts'
import { weekLabel } from '../lib/season.ts'
import { useBums } from '../state/bums.tsx'
import { useBotTickets, useGroupTickets } from '../state/tickets.ts'
import type { LabelTally, NflData } from '../lib/model/nflFile.ts'
import type { Ticket } from '../types.ts'
import ui from '../ui.module.css'

const DIMENSION_IDS = Object.keys(DIMENSIONS) as DimensionId[]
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

/** Every miss under the best excuse it has. */
function Misses({ legs }: { legs: SettledLeg[] }) {
  const bums = useBums()
  const missed = legs.filter(({ hit }) => !hit)
  if (!bums || missed.length === 0) return null
  const byReason = Map.groupBy(missed, ({ leg }) => missReason(leg, bums))
  const unlucky = missed.filter(({ leg }) => MISS_REASONS[missReason(leg, bums)].isLuck).length
  const waiting = byReason.get('waiting')?.length ?? 0
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <h3>Bad luck or bad pick?</h3>
      <p>{unlucky} of our {missed.length} misses had bad luck behind them. {missed.length - unlucky - waiting} never really got a chance.{waiting > 0 && ` It's too early to say for ${waiting}.`}</p>
      <ul>
        {MISS_REASON_IDS.filter((id) => id !== 'waiting' || waiting > 0).map((id) => {
          const own = byReason.get(id) ?? []
          return (
            <li key={id} className={propStyles.row}>
              <div>
                <b>{MISS_REASONS[id].label}</b> <span className={ui.muted}>{MISS_REASONS[id].why}</span>
                {own.length > 0 && <p style={{ fontSize: '0.875rem' }}>{own.map(({ leg, ticket }) => `${leg.playerName} (${weekLabel(ticket)})`).join(', ')}</p>}
              </div>
              <b>{own.length}</b>
            </li>
          )
        })}
      </ul>
    </section>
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

/** Patterns are grouped by name, so the label finds the player through one of their picks. */
function PlayerTag({ legs, dimension, name }: { legs: SettledLeg[]; dimension: DimensionId; name: string }) {
  return dimension === 'player' && <BumTag playerId={legs.find(({ leg }) => leg.playerName === name)?.leg.playerId ?? null} />
}

function Repeats({ legs }: { legs: SettledLeg[] }) {
  const titles = { player: 'Players', team: 'Teams' }
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <h3>Repeat offenders</h3>
      <p className={ui.muted}>Who we keep going back to, and who keeps missing. Players need two picks and teams need four.</p>
      <div className={propStyles.columns}>
        {repeatOffenders(legs).map(({ dimension, rows }) => (
          <div key={dimension} className={ui.tight}>
            <h4>{titles[dimension]}</h4>
            {rows.length === 0 && <p className={ui.muted}>Nobody yet.</p>}
            <ul className={ui.tight}>
              {rows.map(({ label, hits, picks, expected }) => <li key={label}><b>{label}</b> <PlayerTag legs={legs} dimension={dimension} name={label} />: {hits} of {picks} hit{expected !== null && <span className={ui.muted}>, expected {formatPercent(expected)}</span>}</li>)}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}

function Sizes({ tickets, legs }: { tickets: Ticket[]; legs: SettledLeg[] }) {
  const hitRate = legs.filter(({ hit }) => hit).length / legs.length
  const bySize = [...Map.groupBy(tickets, ({ legs: picks }) => picks.length)].sort(([, first], [, second]) => second.length - first.length)
  const usual = bySize[0]?.[0] ?? 0
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <ChartTitle lesson="sizes">How many picks is too many?</ChartTitle>
      <p>We hit {formatPercent(hitRate)} of our picks.{hitRate > 0 && hitRate < 1 && ` At that rate, each extra pick makes a ticket about ${(1 / hitRate).toFixed(1)} times harder to win.`}</p>
      <SizeTable rows={ticketSizes(tickets, hitRate)} usual={usual} rate={hitRate} />
      <p className={ui.muted}>"Our tickets" keeps only the likeliest picks from each past ticket. A smaller ticket also pays less.</p>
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
                    <b>{row.label}</b> <PlayerTag legs={legs} dimension={row.dimension} name={row.label} /> <span className={ui.muted}>({DIMENSIONS[row.dimension].label.toLowerCase()})</span>: {row.hits} of {row.picks} hit, {formatPercent(row.hitRate)} against {formatPercent(row.expected)} expected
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
