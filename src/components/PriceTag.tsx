import { formatMoney, formatPercent } from '../lib/odds.ts'
import { valueOf, type Price } from '../lib/value.ts'
import type { Leg } from '../types.ts'
import { Tip } from './Tip.tsx'
import styles from './PriceTag.module.css'

const LABELS: Record<Price, string> = { good: 'Good price', fair: 'Fair price', bad: 'Bad price' }

/** Whether Bet365 paid enough for the risk. It says nothing about whether the pick hits. */
export function PriceTag({ leg }: { leg: Leg }) {
  const value = valueOf(leg)
  if (!value) return null
  const { price, ours, theirs, back } = value
  return (
    <Tip className={styles.tag} data-price={price} text={<>Bet365's price needs this to hit <b>{formatPercent(theirs)}</b> of the time. We say <b>{formatPercent(ours)}</b>, so each dollar is worth about <b>{formatMoney(back)}</b>. A good price can still miss, and a bad one can still hit.</>}>
      {LABELS[price]}
    </Tip>
  )
}
