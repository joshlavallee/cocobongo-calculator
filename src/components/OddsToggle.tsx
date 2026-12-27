import { formatOdds } from '../lib/odds.ts'
import { nextFormat, switchOddsFormat, useOddsFormat } from '../state/oddsFormat.ts'
import { Icon } from './icons.tsx'
import ui from '../ui.module.css'

const NAMES = { american: 'American', decimal: 'decimal', fractional: 'fractional' }

/** Its icon is the style in use. Pressing it moves to the next one. */
export function OddsToggle() {
  const format = useOddsFormat()
  const next = nextFormat(format)
  const action = `Odds are ${NAMES[format]} (${formatOdds(150, format)}). Switch to ${NAMES[next]} (${formatOdds(150, next)})`
  return <button type="button" className={ui.button} aria-label={action} title={action} onClick={switchOddsFormat}><Icon name={format} /></button>
}
