import { lineText } from '../lib/describe.ts'
import { isWon, LEG_MARKETS } from '../lib/model/markets.ts'
import { formatOdds } from '../lib/odds.ts'
import type { LivePick } from '../lib/tickets.ts'
import { useIsRuledOut } from '../state/useAutoGrade.ts'
import type { Leg, LegResult } from '../types.ts'
import { BumTag, MissEvidence, RefundReason } from './Bums.tsx'
import { useOddsFormat } from '../state/oddsFormat.ts'
import { PriceTag } from './PriceTag.tsx'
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

/** Being played now: a pulsing orange ring, like the ticket's dots, that turns into a green check once the pick is there, or a red cross once an under is passed. */
function LiveMark({ live: { reached, isLost } }: { live: LivePick }) {
  const state = reached ? 'hit' : isLost ? 'miss' : 'live'
  return (
    <svg className={`${styles.mark} ${styles.pulse}`} data-result={state} viewBox="0 0 24 24" role="img" aria-label={{ hit: 'Hit, still being played', miss: 'Missed, still being played', live: 'Being played' }[state]}>
      <circle cx="12" cy="12" r="11" />{state !== 'live' && <path d={MARKS[state].path} />}
    </svg>
  )
}

/** Touchdowns and sacks either happen or don't, so a count while the game is on is enough. Everything else is a distance to a marker. */
const isYesOrNo = (leg: Leg) => leg.market === 'sacks' || (leg.market === 'td' && leg.line === 1)

/** How far the player got against the number we needed. */
function Scale({ leg, actual, isLive }: { leg: Leg; actual: number; isLive: boolean }) {
  // Room past the marker, so clearing it is visible.
  const end = Math.max(leg.line * 1.3, actual * 1.08)
  const place = (value: number) => `${(Math.max(0, value) / end) * 100}%`
  const isPast = actual >= leg.line
  const isWinning = isWon(leg, actual)
  const { unit } = LEG_MARKETS[leg.market]
  const needed = leg.market === 'total' || leg.isUnder ? leg.line - 0.5 : leg.line
  const gap = Math.abs(actual - needed)
  return (
    <div className={styles.scale}>
      <p><b className={isWinning && !(isLive && leg.isUnder) ? ui.good : isLive && !isPast ? undefined : ui.bad}>{actual} {actual === 1 ? unit.replace(/s$/, '') : unit}</b> <span className={ui.muted}>{gap === 0 ? 'right on the number' : `${gap} ${isPast ? 'over' : leg.isUnder ? (isLive ? 'to spare' : 'under') : isLive ? 'to go' : 'short'}`}</span></p>
      <div className={styles.track} data-over={isWinning && !(isLive && leg.isUnder)} data-live={isLive && !isPast} aria-hidden="true">
        <i className={styles.fill} style={{ width: place(actual) }} />
        <i className={styles.marker} style={{ left: place(needed) }} />
        <span className={styles.needed} style={{ left: place(needed) }}>{needed}</span>
      </div>
    </div>
  )
}

/** One pick: a check or a cross, and for yards or catches a scale with what the player really got. */
export function PickResult({ leg, live = null }: { leg: Leg; live?: LivePick | null }) {
  const actual = live ? live.actual : leg.actual
  const isOut = useIsRuledOut()(leg)
  const oddsFormat = useOddsFormat()
  const { unit } = LEG_MARKETS[leg.market]
  const showsActual = actual !== null && leg.result !== 'void'
  return (
    <div className={styles.pick}>
      {live ? <LiveMark live={live} /> : <ResultMark result={leg.result} />}
      <div className={styles.body}>
        <div>
          <b>{leg.playerName}</b>{leg.result === 'pending' && <> <BumTag playerId={leg.playerId} /></>}{leg.odds !== null && ` ${formatOdds(leg.odds, oddsFormat)}`} <PriceTag leg={leg} />{' '}
          <span className={ui.muted}>
            {[leg.position, leg.teamAbbreviation && `${leg.teamAbbreviation} vs ${leg.opponentAbbreviation ?? '?'}`].filter(Boolean).join(' · ')}
          </span>
        </div>
        <div>{lineText(leg.market, leg.line, leg.isUnder)}</div>
        {showsActual && !isYesOrNo(leg) && <Scale leg={leg} actual={actual} isLive={live !== null} />}
        {leg.result === 'miss' && <MissEvidence leg={leg} />}
        {leg.result === 'void' && leg.resultSource === 'auto' && <RefundReason leg={leg} />}
        {live && <div className={styles.live}>Live · {live.statusText}{isYesOrNo(leg) && ` · ${live.actual} ${unit.replace(/s$/, '')}${live.actual === 1 ? '' : 's'} so far`}</div>}
        {isOut && <div className={ui.warn}>🚑 Ruled out of today's game. That's usually a refund, so check Bet365.</div>}
        {leg.needsReview && <div className={ui.warn}>No stats, and we can't tell yet if they played. One snap makes it {leg.isUnder ? 'a hit' : 'a miss'}, and none makes it a refund.</div>}
      </div>
    </div>
  )
}
