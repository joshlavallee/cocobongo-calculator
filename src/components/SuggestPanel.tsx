import { useState, type CSSProperties } from 'react'
import type { Prop } from '../lib/model/candidates.ts'
import { MARKET_IDS, MARKETS, type MarketId } from '../lib/model/markets.ts'
import { bestPicks, STYLES, type Side, type Style } from '../lib/model/suggest.ts'
import { lineText } from '../lib/describe.ts'
import { heatOf } from '../lib/explain.ts'
import { formatPercent } from '../lib/odds.ts'
import { DEFAULT_ALGORITHM } from '../lib/validate.ts'
import { saveAlgorithm, useAlgorithm } from '../state/algorithm.ts'
import type { Algorithm } from '../types.ts'
import { BumTag } from './Bums.tsx'
import { DueTag } from './Due.tsx'
import { Icon } from './icons.tsx'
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
  const [side, setSide] = useState<Side>('over')
  const picks = bestPicks(games, style, markets, side)
  const expected = picks.reduce((sum, { chance }) => sum + chance, 0)

  const toggleMarket = (id: MarketId) => {
    const next = new Set(markets)
    if (!next.delete(id)) next.add(id)
    onMarkets(next)
  }

  return (
    <section className={styles.suggest} aria-label="Best pick in each game">
      <div>
        <h3>Best pick in each game</h3>
        <p className={ui.muted}>The strongest prop in every game, at the risk you choose. Choose one for the player's history.</p>
      </div>
      <AlgorithmPanel />
      <div className={styles.controls}>
        <div className={ui.tight}>
          <span className={ui.muted}>Each pick hits about</span>
          <div className={styles.segments} role="group" aria-label="Risk per pick">
            {STYLE_IDS.map((id) => <button key={id} type="button" aria-pressed={style === id} onClick={() => onStyle(id)}>{STYLES[id].label} {STYLES[id].target * 100}%</button>)}
          </div>
        </div>
        <div className={ui.tight}>
          <span className={ui.muted}>To go</span>
          <div className={styles.segments} role="group" aria-label="Over or under">
            {(['over', 'under'] as const).map((id) => <button key={id} type="button" aria-pressed={side === id} onClick={() => setSide(id)}>{id === 'over' ? 'Over' : 'Under'}</button>)}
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
                  <span className={styles.name}>{prop.player.name} <BumTag playerId={prop.player.id} tip="inButton" /> <DueTag due={prop.due} market={prop.market} tip="inButton" /> <small>{prop.game.away.abbreviation} at {prop.game.home.abbreviation}</small></span>
                  <span className={styles.prop}>{lineText(prop.market, line, side === 'under')}</span>
                </button>
                <span className={heatStyles.chip} data-heat={heatOf(legChance).level}>{formatPercent(legChance)}</span>
              </li>
            ))}
          </ul>
          <p className={ui.muted}>About {Math.round(expected)} of {picks.length} should hit. {side === 'over' ? 'These chances sit about 2 points under the heat maps, because the best-looking picks have fallen short by that much.' : 'Touchdowns are left out, because Bet365 has no price for not scoring.'}</p>
        </>
      )}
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
  const algorithm = useAlgorithm()
  const [problem, setProblem] = useState('')
  const save = (next: Algorithm) => {
    setProblem(saveAlgorithm(next) ? '' : "Your browser wouldn't save this, so it only lasts until you close the page.")
  }
  const changed = PARTS.filter(({ id }) => algorithm[id] !== DEFAULT_ALGORITHM[id]).length
  return (
    <details className={styles.tune}>
      <summary>
        <span className={styles.tuneIcon}><Icon name="sliders" /></span>
        <span className={styles.tuneTitle}><b>Tune the algorithm</b> <small>Choose what counts most in the heat maps and these picks. The bot ticket stays the same for everyone.</small></span>
        {changed > 0 && <span className={styles.changed}>{changed} changed</span>}
      </summary>
      <div className={styles.tuneBody}>
        <p className={ui.muted}>1.0 is the strength measured on past seasons. 0 ignores that factor, and 2 doubles it.</p>
        <div className={styles.sliders}>
          {PARTS.map(({ id, label, help }) => (
            <label key={id}>
              <span>{label} <output>{algorithm[id].toFixed(1)}</output></span>
              <input type="range" min="0" max="2" step="0.1" value={algorithm[id]} style={{ '--at': `${algorithm[id] * 50}%` } as CSSProperties} onChange={(event) => save({ ...algorithm, [id]: Number(event.target.value) })} />
              <small>{help}</small>
            </label>
          ))}
        </div>
        {changed > 0 && <div><button type="button" className={ui.button} onClick={() => save(DEFAULT_ALGORITHM)}>Reset to measured strengths</button></div>}
        {problem && <p role="alert" className={ui.bad}>{problem}</p>}
      </div>
    </details>
  )
}
