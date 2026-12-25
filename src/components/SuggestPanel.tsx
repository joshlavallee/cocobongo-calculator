import { useState } from 'react'
import type { Prop } from '../lib/model/candidates.ts'
import { MARKET_IDS, MARKETS, type MarketId } from '../lib/model/markets.ts'
import { STYLES, suggestTicket, type Style } from '../lib/model/suggest.ts'
import { lineText } from '../lib/describe.ts'
import { heatOf } from '../lib/explain.ts'
import { formatPercent } from '../lib/odds.ts'
import { DEFAULT_ALGORITHM } from '../lib/validate.ts'
import { dataStore, useAppData } from '../state/data.ts'
import { setBoxed, setSlip, useBoxed, useSlip } from '../state/slip.ts'
import type { Algorithm } from '../types.ts'
import { toSlipLeg } from './propActions.tsx'
import heatStyles from './HeatGrid.module.css'
import styles from './props.module.css'
import ui from '../ui.module.css'

const STYLE_IDS = Object.keys(STYLES) as Style[]

interface SuggestPanelProps {
  games: Prop[][]
  style: Style
  onStyle: (style: Style) => void
  markets: ReadonlySet<MarketId>
  onMarkets: (markets: ReadonlySet<MarketId>) => void
  onOpen: (prop: Prop, line: number) => void
}

export function SuggestPanel({ games, style, onStyle, markets, onMarkets, onOpen }: SuggestPanelProps) {
  const [boxCount, setBoxCount] = useState(0)
  const boxed = useBoxed()
  const slip = useSlip()
  const { picks, boxedGameIds } = suggestTicket(games, { target: STYLES[style].target, markets, boxCount, boxedGameIds: new Set(boxed) })
  const chance = picks.reduce((product, pick) => product * pick.chance, 1)
  const gameName = (gameId: string) => {
    const game = games.find((props) => props[0]?.game.id === gameId)?.[0]?.game
    return game ? `${game.away.abbreviation} at ${game.home.abbreviation}` : ''
  }

  const toggleMarket = (id: MarketId) => {
    const next = new Set(markets)
    if (!next.delete(id)) next.add(id)
    onMarkets(next)
  }

  const applyTicket = () => {
    setBoxed(() => boxedGameIds)
    setSlip(() => picks.map(({ prop, line }) => toSlipLeg(prop, line)))
  }

  return (
    <section className={styles.suggest} aria-label="Suggested ticket">
      <div className={ui.between}>
        <div>
          <h3>Suggested ticket</h3>
          <p className={ui.muted}>The best pick from each game, at the risk you choose.</p>
        </div>
        <button type="button" className={ui.primary} disabled={picks.length === 0} onClick={applyTicket}>
          {slip.length > 0 ? 'Replace my ticket with this' : 'Use this ticket'}
        </button>
      </div>
      <div className={styles.controls}>
        <div className={ui.tight}>
          <span className={ui.muted}>Each leg hits about</span>
          <div className={styles.segments} role="group" aria-label="Risk per leg">
            {STYLE_IDS.map((id) => <button key={id} type="button" aria-pressed={style === id} onClick={() => onStyle(id)}>{STYLES[id].label} {STYLES[id].target * 100}%</button>)}
          </div>
        </div>
        <div className={ui.tight}>
          <span className={ui.muted}>Games to box</span>
          <div className={styles.segments} role="group" aria-label="Games to box">
            {[0, 1, 2, 3].map((count) => <button key={count} type="button" aria-pressed={boxCount === count} onClick={() => setBoxCount(count)}>{count}</button>)}
          </div>
        </div>
      </div>
      <div className={ui.row} role="group" aria-label="Props to use">
        {MARKET_IDS.map((id) => (
          <button key={id} type="button" className={styles.chip} aria-pressed={markets.has(id)} onClick={() => toggleMarket(id)}>{MARKETS[id].label}</button>
        ))}
      </div>
      {picks.length === 0 ? <p>No pick fits. Allow more props or a different risk.</p> : (
        <>
          <ul className={styles.picks}>
            {picks.map(({ prop, line, chance: legChance }) => (
              <li key={prop.key} className={styles.row} style={{ gridTemplateColumns: 'minmax(0, 1fr) auto' }}>
                <button type="button" className={styles.open} onClick={() => onOpen(prop, line)}>
                  <span className={styles.name}>{prop.player.name} <small>{prop.game.away.abbreviation} at {prop.game.home.abbreviation}</small></span>
                  <span className={styles.prop}>{lineText(prop.market, line)}</span>
                </button>
                <span className={heatStyles.chip} data-heat={heatOf(legChance).level}>{formatPercent(legChance)}</span>
              </li>
            ))}
          </ul>
          <p>
            <b>{picks.length} legs</b>, about a <b>{formatPercent(chance)}</b> chance that all hit.
            {boxedGameIds.length > 0 && <> Boxed: {boxedGameIds.map(gameName).filter(Boolean).join(', ')}.</>}
          </p>
        </>
      )}
      <AlgorithmPanel />
    </section>
  )
}

const PARTS: { id: keyof Algorithm; label: string; help: string }[] = [
  { id: 'form', label: 'Recent form', help: 'Last few games against the longer average' },
  { id: 'matchup', label: 'Defence', help: 'What this defence allows, home and road' },
  { id: 'teammates', label: 'Teammates out', help: 'Work left behind by injured teammates' },
  { id: 'defenders', label: 'Defenders out', help: 'Missing corners, safeties and front' },
  { id: 'scoring', label: 'Team total', help: 'Points the betting line expects' },
  { id: 'weather', label: 'Weather', help: 'Rain, wind, snow and roofs' },
  { id: 'venue', label: 'Home or away', help: 'A small boost at home' },
  { id: 'books', label: 'Sportsbook line', help: 'How far to follow the DraftKings line' },
  { id: 'group', label: "Your group's record", help: 'Lean to what has worked for you' },
]

function AlgorithmPanel() {
  const { algorithm } = useAppData()
  const [problem, setProblem] = useState('')
  const save = (next: Algorithm) => {
    dataStore.update((data) => ({ ...data, algorithm: next })).then(() => setProblem(''), (error: Error) => setProblem(`Not saved. ${error.message}`))
  }
  const isUsual = PARTS.every(({ id }) => algorithm[id] === DEFAULT_ALGORITHM[id])
  return (
    <details>
      <summary>Tune the algorithm{isUsual ? '' : ' (changed)'}</summary>
      <div className={ui.stack} style={{ paddingTop: '0.75rem' }}>
        <p className={ui.muted}>1.0 is the strength measured on past seasons. 0 ignores that factor, and 2 doubles it.</p>
        <div className={styles.sliders}>
          {PARTS.map(({ id, label, help }) => (
            <label key={id}>
              <span>{label} <output>{algorithm[id].toFixed(1)}</output></span>
              <input type="range" min="0" max="2" step="0.1" value={algorithm[id]} onChange={(event) => save({ ...algorithm, [id]: Number(event.target.value) })} />
              <small>{help}</small>
            </label>
          ))}
        </div>
        {!isUsual && <div><button type="button" className={ui.button} onClick={() => save(DEFAULT_ALGORITHM)}>Reset to measured strengths</button></div>}
        {problem && <p role="alert" className={ui.bad}>{problem}</p>}
      </div>
    </details>
  )
}
