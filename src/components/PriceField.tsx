import { useState } from 'react'
import { formatAtLeast, formatOdds, decimalToAmerican, parsePrice } from '../lib/odds.ts'
import { goodFrom, judgePrice } from '../lib/value.ts'
import { useOddsFormat } from '../state/oddsFormat.ts'
import { savePrice, usePrices } from '../state/prices.ts'
import { Verdict } from './PriceTag.tsx'
import styles from './PriceChecker.module.css'

const EXAMPLE = { american: '+120', decimal: '2.20', fractional: '6/5' }

/** The price worth taking, a box for Bet365's, and what we make of it. */
export function PriceField({ id, chance, label }: { id: string; chance: number; label: string }) {
  const format = useOddsFormat()
  const price = usePrices()[id]?.price
  const [draft, setDraft] = useState<string | null>(null)
  const [isWrong, setIsWrong] = useState(false)
  const shown = price === undefined ? '' : format === 'decimal' ? String(Number(price.toFixed(3))) : formatOdds(decimalToAmerican(price), format)
  const save = () => {
    if (draft === null) return
    const next = draft.trim() === '' ? null : parsePrice(draft, format)
    if (next === null && draft.trim() !== '') return setIsWrong(true)
    setIsWrong(false)
    setDraft(null)
    savePrice(id, next)
  }
  const problem = `${id}-problem`
  return (
    <div className={styles.field}>
      <span className={styles.target}><small>Good at</small> <b>{formatAtLeast(goodFrom(chance), format)}</b></span>
      <form onSubmit={(event) => { event.preventDefault(); save() }}>
        <input
          type="text" autoComplete="off" enterKeyHint="done" placeholder={EXAMPLE[format]} aria-label={`Bet365 price for ${label}`}
          aria-invalid={isWrong} aria-describedby={isWrong ? problem : undefined}
          value={draft ?? shown} onChange={(event) => { setDraft(event.target.value); setIsWrong(false) }} onBlur={save}
        />
      </form>
      <span className={styles.verdict}>{price !== undefined && <Verdict value={judgePrice(chance, price)} what="this" />}</span>
      {isWrong && <small id={problem} role="alert" className={styles.problem}>Type a price like {EXAMPLE[format]}.</small>}
    </div>
  )
}
