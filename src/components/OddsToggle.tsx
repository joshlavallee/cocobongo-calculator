import { formatOdds } from '../lib/odds.ts'
import { nextFormat, switchOddsFormat, useOddsFormat } from '../state/oddsFormat.ts'
import styles from '../App.module.css'
import ui from '../ui.module.css'

const NAMES = { american: 'American', decimal: 'decimal', fractional: 'fractional' }

/** Shows the same price in the current style, and moves to the next style when pressed. */
export function OddsToggle() {
  const format = useOddsFormat()
  const action = `Odds are ${NAMES[format]}. Switch to ${NAMES[nextFormat(format)]}`
  return <button type="button" className={`${ui.button} ${styles.odds}`} aria-label={action} title={action} onClick={switchOddsFormat}>{formatOdds(150, format)}</button>
}
