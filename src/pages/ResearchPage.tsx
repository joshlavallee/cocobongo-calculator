import { useDeferredValue, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { nflQuery } from '../api/queries.ts'
import { BumReason, BumTag } from '../components/Bums.tsx'
import { ChartTitle } from '../components/ChartTitle.tsx'
import { CalibrationChart, HeatTable } from '../components/charts.tsx'
import { PlayerGames, Splits } from '../components/PlayerDialog.tsx'
import propStyles from '../components/props.module.css'
import { lineText } from '../lib/describe.ts'
import { REPORT } from '../lib/model/candidates.ts'
import { MARKET_IDS, MARKETS, type MarketId } from '../lib/model/markets.ts'
import type { NflData, PlayerHistory } from '../lib/model/nflFile.ts'
import type { FitKey } from '../lib/model/projection.ts'
import { formatPercent } from '../lib/odds.ts'
import type { Position } from '../types.ts'
import ui from '../ui.module.css'

const signed = (change: number) => `${change > 0 ? '+' : ''}${Math.round(change * 100)}%`
const keyLabel = (key: string) => {
  const [market, position] = key.split(':') as [MarketId, Position]
  return position === 'QB' ? MARKETS[market].short : `${position} ${MARKETS[market].short.toLowerCase().replace('td', 'TD')}`
}

export default function ResearchPage() {
  const { data, isError } = useQuery(nflQuery)
  return (
    <div className={ui.stack}>
      <div>
        <h2>Research</h2>
        {data && <p className={ui.muted}>Player games through week {data.throughWeek} of {data.season}, updated {new Date(data.updatedAt).toLocaleDateString()}.</p>}
      </div>
      {isError && <p role="alert" className={ui.bad}>Player history couldn't be loaded. Reload to try again.</p>}
      {data && <><Reliable data={data} /><Defences data={data} /></>}
      <Effects title="What injuries really do" corner="Who is missing" effects={REPORT.lineupEffects}>
        Compared with each player's own average, 2022 to {REPORT.season}. A corner's absence helps mostly the top two receivers. Box scores can't show double teams, so that isn't measured.
      </Effects>
      <Effects title="What the weather really does" corner="Conditions" effects={REPORT.conditionEffects}>
        Compared with each player's own average, 2022 to {REPORT.season}. Hover a cell for the number of games. Snow is rare, so treat it as a hint.
      </Effects>
      <ReportCard />
    </div>
  )
}

const STARTING_LINES: Record<MarketId, number> = { td: 1, recYds: 50, rec: 4, rushYds: 50, rushRecYds: 70, passYds: 225, passTds: 2, cmp: 20 }
const GAMES = 10

function Reliable({ data }: { data: NflData }) {
  const [market, setMarket] = useState<MarketId>('recYds')
  const [line, setLine] = useState(STARTING_LINES.recYds)
  const [searchText, setSearchText] = useState('')
  const [chosenId, setChosenId] = useState<string | null>(null)
  const wanted = useDeferredValue(searchText).trim().toLowerCase()
  const { value, positions, step } = MARKETS[market]
  const rows = data.players.flatMap((player) => {
    if (!positions.includes(player.position)) return []
    if (wanted && !`${player.name} ${player.team} ${player.position}`.toLowerCase().includes(wanted)) return []
    const recent = player.logs.filter((log) => log.season === data.season).slice(-GAMES)
    if (recent.length < 4 || data.throughWeek - recent.at(-1)!.week > 3) return []
    return [{ player, games: recent.length, hits: recent.filter((log) => value(log.line) >= line).length, average: recent.reduce((sum, log) => sum + value(log.line), 0) / recent.length }]
  }).sort((first, second) => second.hits / second.games - first.hits / first.games || second.average - first.average).slice(0, 12)
  const chosen: PlayerHistory | undefined = rows.find(({ player }) => player.id === chosenId)?.player ?? rows[0]?.player

  return (
    <section className={`${ui.card} ${ui.stack}`}>
      <div>
        <ChartTitle lesson="reliable">Who keeps reaching a line</ChartTitle>
        <p className={ui.muted}>Last {GAMES} games this season. Choose a player to see every game.</p>
      </div>
      <div className={ui.formGrid}>
        <label className={ui.field}>
          Prop
          <select value={market} onChange={(event) => { const next = event.target.value as MarketId; setMarket(next); setLine(STARTING_LINES[next]) }}>
            {MARKET_IDS.map((id) => <option key={id} value={id}>{MARKETS[id].label}</option>)}
          </select>
        </label>
        <label className={ui.field}>
          Line to reach
          <input type="number" min={1} step={step} value={line} onChange={(event) => setLine(Math.max(1, Number(event.target.value) || 1))} />
        </label>
        <label className={ui.field}>
          Player, team or position
          <input type="search" value={searchText} onChange={(event) => setSearchText(event.target.value)} />
        </label>
      </div>
      {rows.length === 0 && <p>No player matches.</p>}
      <div className={propStyles.columns}>
        <ul>
          {rows.map(({ player, games, hits, average }) => (
            <li key={player.id} className={propStyles.row}>
              <button type="button" className={propStyles.open} aria-pressed={player === chosen} onClick={() => setChosenId(player.id)}>
                <span className={propStyles.name}>{player.name} <BumTag playerId={player.id} /> <small>{player.position} {player.team}</small></span>
                <span className={ui.muted}>averages {average.toFixed(1)}</span>
              </button>
              <span className={propStyles.chance}><b>{hits} of {games}</b><span className={propStyles.meter} aria-hidden="true"><i style={{ width: `${(hits / games) * 100}%` }} /></span></span>
            </li>
          ))}
        </ul>
        {chosen && (
          <div className={ui.stack} style={{ alignContent: 'start' }}>
            <h4>{chosen.name}, {lineText(market, line)}</h4>
            <BumReason playerId={chosen.id} />
            <PlayerGames player={chosen} market={market} line={line} count={17} />
            <Splits player={chosen} market={market} line={line} />
          </div>
        )}
      </div>
    </section>
  )
}

const DEFENCE_KEYS: FitKey[] = ['recYds:WR', 'recYds:TE', 'recYds:RB', 'rushYds:RB', 'passYds:QB', 'td:WR', 'td:TE', 'td:RB']
const SITES = { all: 'All games', home: 'At home', away: 'On the road' } as const
type Site = keyof typeof SITES

function Defences({ data }: { data: NflData }) {
  const [site, setSite] = useState<Site>('all')
  const [sorted, setSorted] = useState<string>('recYds:WR')
  const allowed = (team: string, key: string) => {
    const [overall = 1, home = 1, away = 1] = data.defences[team]?.[key] ?? []
    return overall * (site === 'home' ? home : site === 'away' ? away : 1) - 1
  }
  const teams = Object.keys(data.defences).sort((first, second) => allowed(second, sorted) - allowed(first, sorted))
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <ChartTitle lesson="defences">Defences to target and avoid</ChartTitle>
      <p className={ui.muted}>What each defence allows compared with what those players usually do, over its last 20 games. Orange allows more, blue allows less. Choose a column to sort.</p>
      <div><div className={propStyles.segments} role="group" aria-label="Where the defence played">
        {(Object.keys(SITES) as Site[]).map((id) => <button key={id} type="button" aria-pressed={site === id} onClick={() => setSite(id)}>{SITES[id]}</button>)}
      </div></div>
      <HeatTable
        corner="Defence" fullAt={0.3} sorted={sorted} onSort={setSorted}
        columns={DEFENCE_KEYS.map((key) => ({ key, label: keyLabel(key) }))}
        rows={teams.map((team) => ({
          key: team, label: team,
          cells: DEFENCE_KEYS.map((key) => {
            const change = allowed(team, key)
            return { key, value: change, text: signed(change), title: `${team} allows ${signed(change)} ${keyLabel(key)}` }
          }),
        }))}
      />
    </section>
  )
}

function Effects({ title, corner, effects, children }: { title: string; corner: string; effects: typeof REPORT.conditionEffects; children: ReactNode }) {
  const [first] = effects
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <ChartTitle lesson="effects">{title}</ChartTitle>
      <p className={ui.muted}>{children}</p>
      <HeatTable
        corner={corner} fullAt={0.25}
        columns={(first?.effects ?? []).map(({ key }) => ({ key, label: keyLabel(key) }))}
        rows={effects.map(({ id, label, effects: changes }) => ({
          key: id, label,
          cells: changes.map(({ key, games, change }) => ({ key, value: change, text: change === null ? 'too few' : signed(change), title: `${label}, ${keyLabel(key)}: ${games} player games` })),
        }))}
      />
    </section>
  )
}

function ReportCard() {
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <ChartTitle lesson="trust">How far to trust the estimates</ChartTitle>
      <p>The model learned from 2022 to 2025, then was tested on {REPORT.season} through week {REPORT.throughWeek}. When it said {formatPercent(REPORT.calibration.at(-3)?.chance ?? null)}, it happened {formatPercent(REPORT.calibration.at(-3)?.happened ?? null)} of the time.</p>
      <p>
        Suggested picks run slightly hopeful, because choosing the best-looking prop also favours our mistakes. Replaying {REPORT.season}, one pick per game:{' '}
        {REPORT.suggestions.map(({ said, happened }) => `said ${formatPercent(said)}, hit ${formatPercent(happened)}`).join('; ')}.
      </p>
      <div className={propStyles.columns}>
        <CalibrationChart points={REPORT.calibration} />
        <div className={ui.tight}>
          <ChartTitle lesson="books" level="h4">Against opening sportsbook lines</ChartTitle>
          <p className={ui.muted}>Average error in weeks 10 and later, where lower is better. The sportsbooks usually beat our own model, so picks lean on their lines by the amount shown.</p>
          {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- lets keyboards scroll it */}
          <div className={ui.scroll} tabIndex={0} role="region" aria-label="Errors against sportsbook lines">
            <table>
              <thead><tr><th scope="col">Prop</th><th scope="col">Ours</th><th scope="col">Books</th><th scope="col">Blended</th><th scope="col">Lean</th></tr></thead>
              <tbody>
                {REPORT.againstLines.map(({ market, ours, books, blended, trust }) => (
                  <tr key={market}><th scope="row">{MARKETS[market as MarketId].label}</th><td>{ours.toFixed(3)}</td><td>{books.toFixed(3)}</td><td>{blended.toFixed(3)}</td><td>{formatPercent(trust)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={ui.muted}>Good estimates are not a profit. The sportsbook keeps a cut of every leg, and a parlay pays that cut on all of them.</p>
        </div>
      </div>
    </section>
  )
}
