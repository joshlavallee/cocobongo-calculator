import { lineText } from '../lib/describe.ts'
import { LEG_MARKETS } from '../lib/model/markets.ts'
import { formatAmerican } from '../lib/odds.ts'
import type { Leg, LegResult } from '../types.ts'
import styles from './PickResult.module.css'
import ui from '../ui.module.css'

const MARKS: Record<LegResult, { label: string; path: string }> = {
  hit: { label: 'Hit', path: 'm6.5 12.5 3.6 3.6 7.4-8' },
  miss: { label: 'Missed', path: 'm8 8 8 8M16 8l-8 8' },
  pending: { label: 'Pending', path: 'M12 7.5V12l3 2' },
  void: { label: 'Refunded', path: 'M8 12h8' },
}

export function ResultMark({ result }: { result: LegResult }) {
  const { label, path } = MARKS[result]
  return (
    <svg className={styles.mark} data-result={result} viewBox="0 0 24 24" role="img" aria-label={label}>
      <circle cx="12" cy="12" r="11" /><path d={path} />
    </svg>
  )
}

/** Touchdowns and sacks either happen or don't. Everything else is a distance to a marker. */
const isYesOrNo = (leg: Leg) => leg.market === 'sacks' || (leg.market === 'td' && leg.line === 1)

function outcome(leg: Leg, actual: number): string {
  if (leg.market === 'sacks') return actual > 0 ? `${actual} ${actual === 1 ? 'sack' : 'sacks'}` : 'No sack'
  return actual > 0 ? `Scored ${actual === 1 ? 'a touchdown' : `${actual} touchdowns`}` : 'No touchdown'
}

/** How far the player got against the number we needed. */
function Scale({ leg, actual }: { leg: Leg; actual: number }) {
  // Room past the marker, so clearing it is visible.
  const end = Math.max(leg.line * 1.3, actual * 1.08)
  const place = (value: number) => `${(Math.max(0, value) / end) * 100}%`
  const isOver = actual >= leg.line
  const { unit } = LEG_MARKETS[leg.market]
  const needed = leg.market === 'total' ? leg.line - 0.5 : leg.line
  const gap = Math.abs(actual - needed)
  return (
    <div className={styles.scale}>
      <p><b className={isOver ? ui.good : ui.bad}>{actual} {unit}</b> <span className={ui.muted}>{gap === 0 ? 'right on the number' : `${gap} ${isOver ? 'over' : 'short'}`}</span></p>
      <div className={styles.track} data-over={isOver} aria-hidden="true">
        <i className={styles.fill} style={{ width: place(actual) }} />
        <i className={styles.marker} style={{ left: place(needed) }} />
        <span className={styles.needed} style={{ left: place(needed) }}>{needed}</span>
      </div>
    </div>
  )
}

/** One pick: a check or a cross, and for yards or catches a scale with what the player really got. */
export function PickResult({ leg }: { leg: Leg }) {
  const { actual } = leg
  const showsActual = actual !== null && leg.result !== 'void'
  return (
    <div className={styles.pick}>
      <ResultMark result={leg.result} />
      <div className={styles.body}>
        <div>
          <b>{leg.playerName}</b>{leg.odds !== null && ` ${formatAmerican(leg.odds)}`}{' '}
          <span className={ui.muted}>
            {[leg.position, leg.teamAbbreviation && `${leg.teamAbbreviation} vs ${leg.opponentAbbreviation ?? '?'}`, leg.member && `picked by ${leg.member}`].filter(Boolean).join(' · ')}
          </span>
        </div>
        <div>
          {lineText(leg.market, leg.line)}
          {showsActual && isYesOrNo(leg) && <span className={leg.result === 'hit' ? ui.good : ui.bad}> · {outcome(leg, actual)}</span>}
        </div>
        {showsActual && !isYesOrNo(leg) && <Scale leg={leg} actual={actual} />}
        {leg.needsReview && <div className={ui.warn}>No stats recorded. If they didn't play, it is probably void.</div>}
      </div>
    </div>
  )
}
