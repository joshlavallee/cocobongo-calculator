import { useState } from 'react'
import { lineText } from '../lib/describe.ts'
import { reasonsFor } from '../lib/explain.ts'
import { chanceAt, type Prop } from '../lib/model/candidates.ts'
import { MARKET_IDS, MARKETS, type MarketId } from '../lib/model/markets.ts'
import type { PlayerHistory, PlayerLog } from '../lib/model/nflFile.ts'
import { formatPercent } from '../lib/odds.ts'
import { useSlip } from '../state/slip.ts'
import { FactorBars, GameBars } from './charts.tsx'
import { HeatGrid, HeatLegend } from './HeatGrid.tsx'
import { InjuryTag, toggleProp } from './propActions.tsx'
import styles from './props.module.css'
import ui from '../ui.module.css'

const weatherText = ({ roof, weather }: PlayerLog) =>
  roof ? 'indoors' : weather ? `${weather.temperatureF}°F, wind ${weather.windMph} mph${weather.snow ? ', snow' : weather.precipitationMm >= 0.1 ? ', rain' : ''}` : 'outdoors'

export function PlayerGames({ player, market, line, count }: { player: PlayerHistory; market: MarketId; line: number; count: number }) {
  const logs = player.logs.slice(-count)
  const { value, unit } = MARKETS[market]
  const reached = logs.filter((log) => value(log.line) >= line).length
  return (
    <GameBars
      line={line}
      resting={`Reached ${line}+ in ${reached} of the last ${logs.length}. Hover a bar for details.`}
      bars={logs.map((log) => ({
        key: `${log.season}-${log.week}`, label: `W${log.week}`, value: value(log.line),
        description: `${log.season} week ${log.week}, ${log.home ? 'vs' : 'at'} ${log.opponent}: ${value(log.line)} ${unit} (${weatherText(log)})`,
      }))}
    />
  )
}

/** How often the line was reached in games like this one. Small samples, so the counts are always shown. */
export function Splits({ player, market, line, opponent }: { player: PlayerHistory; market: MarketId; line: number; opponent?: string }) {
  const { value } = MARKETS[market]
  const splits: { label: string; matches: (log: PlayerLog) => boolean }[] = [
    { label: 'Last 5 games', matches: (log) => player.logs.slice(-5).includes(log) },
    { label: 'At home', matches: (log) => log.home },
    { label: 'Away', matches: (log) => !log.home },
    { label: 'Indoors', matches: (log) => log.roof },
    { label: 'Rain or snow', matches: ({ weather }) => weather !== null && (weather.snow || weather.precipitationMm >= 0.1) },
    { label: 'Wind 10+ mph', matches: ({ weather }) => weather !== null && weather.windMph >= 10 },
    ...(opponent ? [{ label: `Against ${opponent}`, matches: (log: PlayerLog) => log.opponent === opponent }] : []),
  ]
  return (
    <table>
      <thead><tr><th scope="col">Since {player.logs[0]?.season}</th><th scope="col">Average</th><th scope="col">Reached {line}+</th></tr></thead>
      <tbody>
        {splits.map(({ label, matches }) => {
          const logs = player.logs.filter(matches)
          const average = logs.reduce((sum, log) => sum + value(log.line), 0) / logs.length
          return (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{logs.length === 0 ? '–' : average.toFixed(1)}</td>
              <td>{logs.length === 0 ? 'no games' : `${logs.filter((log) => value(log.line) >= line).length} of ${logs.length}`}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

export function PlayerDialog({ props, initial, onClose }: { props: Prop[]; initial: { prop: Prop; line: number }; onClose: () => void }) {
  const [market, setMarket] = useState(initial.prop.market)
  const [line, setLine] = useState(initial.line)
  const slip = useSlip()
  const own = MARKET_IDS.flatMap((id) => props.find((prop) => prop.player.id === initial.prop.player.id && prop.market === id) ?? [])
  const prop = own.find((candidate) => candidate.market === market) ?? initial.prop
  const { player, opponent, game } = prop
  const chance = chanceAt(prop, line)
  const added = slip.some((leg) => leg.playerId === player.id && leg.eventId === game.id && leg.market === prop.market && leg.line === line)

  return (
    <dialog className={styles.dialog} aria-label={player.name} onClose={onClose} ref={(dialog) => { if (dialog && !dialog.open) dialog.showModal() }}>
      <div className={ui.stack}>
        <div className={ui.between}>
          <div>
            <h2>{player.name}</h2>
            <p className={ui.muted}>{player.position} · {player.team} {prop.isHome ? 'vs' : 'at'} {opponent.abbreviation} {prop.injury && <InjuryTag status={prop.injury.status} />}</p>
          </div>
          <form method="dialog"><button className={ui.button}>Close</button></form>
        </div>
        <section className={ui.tight}>
          <h3>Heat map</h3>
          <p className={ui.muted}>Percent chance of reaching each line this week. Choose a square to see it below.</p>
          {own.map((option) => (
            <HeatGrid
              key={option.market} corner={MARKETS[option.market].label} caption={`${player.name}, ${MARKETS[option.market].label}`}
              columns={MARKETS[option.market].columns} rows={[{ prop: option, label: `Expect ${option.mean.toFixed(option.mean < 10 ? 1 : 0)}` }]}
              chosen={{ key: prop.key, line }} onChoose={(chosenProp, chosenLine) => { setMarket(chosenProp.market); setLine(chosenLine) }}
            />
          ))}
          <HeatLegend />
        </section>
        <section className={ui.tight}>
          <div className={ui.between}>
            <h3>{lineText(prop.market, line)}: {formatPercent(chance)}</h3>
            <button type="button" className={ui.primary} aria-pressed={added} onClick={() => toggleProp(prop, line)}>{added ? 'Remove from ticket' : 'Add to ticket'}</button>
          </div>
          <PlayerGames player={player} market={prop.market} line={line} count={15} />
        </section>
        <div className={styles.columns}>
          <section className={ui.tight}>
            <h3>Why</h3>
            <p className={ui.muted}>Usually {prop.average.toFixed(1)}. This game {prop.mean.toFixed(1)}.</p>
            <FactorBars factors={reasonsFor(prop).map(({ id, text, change }) => ({ key: id, label: text, value: 1 + change }))} />
          </section>
          <section className={ui.tight}>
            <h3>In games like this</h3>
            <Splits player={player} market={prop.market} line={line} opponent={opponent.abbreviation} />
          </section>
        </div>
      </div>
    </dialog>
  )
}
