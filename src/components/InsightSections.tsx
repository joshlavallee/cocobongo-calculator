import { useState } from 'react'
import { BumTag } from './Bums.tsx'
import { ChartTitle } from './ChartTitle.tsx'
import { LossBars, RecordRanges, SizeTable } from './charts.tsx'
import propStyles from './props.module.css'
import { breakdown, DIMENSIONS, missesPerTicket, nearMisses, repeatOffenders, SAFE_CHANCE, saferProps, standouts, ticketSizes, type DimensionId, type SettledLeg } from '../lib/insights.ts'
import { CLOSE, MISS_REASON_IDS, MISS_REASONS, missReason } from '../lib/misses.ts'
import { expectedChance } from '../lib/model/groupRecord.ts'
import { MARKETS } from '../lib/model/markets.ts'
import type { NflData } from '../lib/model/nflFile.ts'
import { formatPercent, withOddsFormat } from '../lib/odds.ts'
import { useOddsFormat } from '../state/oddsFormat.ts'
import { weekLabel } from '../lib/season.ts'
import { ticketResult } from '../lib/tickets.ts'
import { useBums } from '../state/bums.tsx'
import type { Ticket } from '../types.ts'
import ui from '../ui.module.css'

/* The parts of Insight that work for any set of tickets: the group's, or one person's when given their name. */

const DIMENSION_IDS = Object.keys(DIMENSIONS) as DimensionId[]
const TYPICAL_PICKS = 7
const average = (values: number[]) => (values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length)

export function Tiles({ tickets, legs }: { tickets: Ticket[]; legs: SettledLeg[] }) {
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
export function Misses({ legs, name }: { legs: SettledLeg[]; name?: string | undefined }) {
  const bums = useBums()
  const missed = legs.filter(({ hit }) => !hit)
  if (!bums || missed.length === 0) return null
  const byReason = Map.groupBy(missed, ({ leg }) => missReason(leg, bums))
  const unlucky = missed.filter(({ leg }) => MISS_REASONS[missReason(leg, bums)].isLuck).length
  const waiting = byReason.get('waiting')?.length ?? 0
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <h3>Bad luck or bad pick?</h3>
      <p>{unlucky} of {name ? `${name}'s` : 'our'} {missed.length} misses had bad luck behind them. {missed.length - unlucky - waiting} never really got a chance.{waiting > 0 && ` We're still waiting for the plays on ${waiting}.`}</p>
      <ul>
        {MISS_REASON_IDS.filter((id) => !['waiting', 'passed'].includes(id) || byReason.has(id)).map((id) => {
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

/** Whether to swap some touchdowns for yards and catches, using the players we already pick. */
export function Safer({ legs, data, name }: { legs: SettledLeg[]; data: NflData; name?: string | undefined }) {
  const touchdowns = breakdown(legs, 'market').find(({ label }) => label === MARKETS.td.label)
  const safer = saferProps(legs, data)
  if (!touchdowns || safer.length === 0) return null
  const oneIn = (chance: number) => (chance > 0 ? `about 1 in ${Number((1 / chance ** TYPICAL_PICKS).toPrecision(2)).toLocaleString('en-US')}` : 'close to never')
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <ChartTitle lesson="ranges">Touchdowns or yards?</ChartTitle>
      <p>The same players on {name ? `${name}'s` : 'our'} touchdown picks, with their yards or catches instead. Each line is the highest one we'd have rated at {formatPercent(SAFE_CHANCE)} or better before the game.</p>
      <RecordRanges rows={[{ ...touchdowns, label: `${MARKETS.td.label} (what ${name ?? 'we'} picked)` }, ...safer]} />
      <p>At {name ? 'that' : 'our'} touchdown rate, all {TYPICAL_PICKS} picks on a ticket hit {oneIn(touchdowns.hitRate)}. At {formatPercent(SAFE_CHANCE)} a pick it is {oneIn(SAFE_CHANCE)}, but the payout is far smaller.</p>
      <p className={ui.muted}>We have no old prices for those lines, so this shows how often they hit, not whether they make more money.</p>
    </section>
  )
}

/** Patterns are grouped by name, so the label finds the player through one of their picks. */
function PlayerTag({ legs, dimension, name }: { legs: SettledLeg[]; dimension: DimensionId; name: string }) {
  return dimension === 'player' && <BumTag playerId={legs.find(({ leg }) => leg.playerName === name)?.leg.playerId ?? null} />
}

export function Repeats({ legs, name }: { legs: SettledLeg[]; name?: string | undefined }) {
  const titles = { player: 'Players', team: 'Teams' }
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <h3>Repeat offenders</h3>
      <p className={ui.muted}>Who {name ? `${name} keeps` : 'we keep'} going back to, and who keeps missing. Players need two picks and teams need four.</p>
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

export function Sizes({ tickets, legs, name }: { tickets: Ticket[]; legs: SettledLeg[]; name?: string | undefined }) {
  const hitRate = legs.filter(({ hit }) => hit).length / legs.length
  const bySize = [...Map.groupBy(tickets, ({ legs: picks }) => picks.length)].sort(([, first], [, second]) => second.length - first.length)
  const usual = bySize[0]?.[0] ?? 0
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <ChartTitle lesson="sizes">How many picks is too many?</ChartTitle>
      <p>{name ? `${name} hits ${formatPercent(hitRate)} of these picks.` : `We hit ${formatPercent(hitRate)} of our picks.`}{hitRate > 0 && hitRate < 1 && ` At that rate, each extra pick makes a ticket about ${(1 / hitRate).toFixed(1)} times harder to win.`}</p>
      <SizeTable rows={ticketSizes(tickets, hitRate)} usual={usual} rate={hitRate} name={name} />
      <p className={ui.muted}>"{name ? `${name}'s` : 'Our'} tickets" keeps only the likeliest picks from each past ticket. A smaller ticket also pays less.</p>
    </section>
  )
}

export function Standouts({ legs }: { legs: SettledLeg[] }) {
  const oddsFormat = useOddsFormat()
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
                    <b>{row.dimension === 'odds' ? withOddsFormat(row.label, oddsFormat) : row.label}</b> <PlayerTag legs={legs} dimension={row.dimension} name={row.label} /> <span className={ui.muted}>({DIMENSIONS[row.dimension].label.toLowerCase()})</span>: {row.hits} of {row.picks} hit, {formatPercent(row.hitRate)} against {formatPercent(row.expected)} expected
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

export function Breakdown({ legs }: { legs: SettledLeg[] }) {
  const oddsFormat = useOddsFormat()
  const [dimension, setDimension] = useState<DimensionId>('market')
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <ChartTitle lesson="ranges">{`Hit rate by ${DIMENSIONS[dimension].label.toLowerCase()}`}</ChartTitle>
      <div className={ui.row} role="group" aria-label="Group picks by">
        {DIMENSION_IDS.map((id) => (
          <button key={id} type="button" className={propStyles.chip} aria-pressed={id === dimension} onClick={() => setDimension(id)}>{DIMENSIONS[id].label}</button>
        ))}
      </div>
      <RecordRanges key={dimension} rows={breakdown(legs, dimension).map((row) => (dimension === 'odds' ? { ...row, label: withOddsFormat(row.label, oddsFormat) } : row))} limit={10} />
    </section>
  )
}

export function SunkTickets({ tickets }: { tickets: Ticket[] }) {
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
