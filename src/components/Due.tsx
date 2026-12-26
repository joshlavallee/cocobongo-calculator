import { dueRecord, USUAL_GAMES, type Due } from '../lib/due.ts'
import { MARKETS, type MarketId } from '../lib/model/markets.ts'
import { formatPercent } from '../lib/odds.ts'
import { Tip, type TipMode } from './Tip.tsx'
import styles from './Due.module.css'

interface DueProps { due: Due | null; market: MarketId }

const usualText = ({ line, reached }: Due, market: MarketId) =>
  market === 'td' ? `Scored in ${reached} of ${USUAL_GAMES} games, then in none of the last 3.` : `Reached ${line}+ ${MARKETS[market].unit} in ${reached} of ${USUAL_GAMES} games, then in none of the last 3.`

/** Steady before, quiet for three games. Nothing when that isn't so. */
export function DueTag({ due, market, tip }: DueProps & { tip?: TipMode }) {
  return due && (
    <Tip className={styles.badge} mode={tip} text={<><b>Due: steady until lately</b><span>{usualText(due, market)}</span><small>Not a prediction. The chance already counts the slump.</small></>}>
      <span aria-hidden="true">⏰</span> DUE
    </Tip>
  )
}

/** The slump behind the label, what else was going on, and how often such slumps have ended. */
export function DueReason({ due, market }: DueProps) {
  if (!due) return null
  const record = dueRecord(market)
  return (
    <div className={styles.callout}>
      <DueTag due={due} market={market} tip="none" />
      <p>{usualText(due, market)}</p>
      <ul>
        {due.cold.map(({ week, opponent, value, excuses }) => <li key={week}>Week {week} against {opponent}: <b>{value}</b>{excuses.length > 0 && <small> ({excuses.join(', ')})</small>}</li>)}
      </ul>
      <small>Not a prediction: players in this spot went on to {market === 'td' ? 'score' : 'reach their usual line'} {formatPercent(record.reached)} of the time ({record.games} past cases). The chance already counts the slump.</small>
    </div>
  )
}
