import type { Prop } from '../lib/model/candidates.ts'
import { pairsThatHelp } from '../lib/model/suggest.ts'
import { lineText } from '../lib/describe.ts'
import { MARKETS } from '../lib/model/markets.ts'
import { formatPercent } from '../lib/odds.ts'
import styles from './Pairs.module.css'
import ui from '../ui.module.css'

/** Picks in one game that tend to hit together, such as a quarterback's yards and his receiver's. */
export function Pairs({ props, onOpen }: { props: Prop[]; onOpen: (prop: Prop, line: number) => void }) {
  const pairs = pairsThatHelp(props)
  if (pairs.length === 0) return null
  return (
    <section className={ui.tight}>
      <h3>Picks that help each other</h3>
      <p className={ui.muted}>When one of these hits, the other hits more often, so together they're likelier than their chances suggest. Sportsbooks know this too and often pay less for them in a Same Game Parlay.</p>
      <ul className={styles.pairs}>
        {pairs.map(({ first, second, together, separate }) => (
          <li key={`${first.prop.key}+${second.prop.key}`}>
            <div>{[first, second].map(({ prop, line }) => <button key={prop.key} type="button" className={styles.pick} onClick={() => onOpen(prop, line)}><b>{prop.player.name}</b> {lineText(prop.market, line)}</button>)}</div>
            <p><b>{formatPercent(together)}</b> <small>both hit, not {formatPercent(separate)}</small></p>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Sportsbook lines that moved since they opened, biggest first. */
export function LineMoves({ props, onOpen }: { props: Prop[]; onOpen: (prop: Prop, line: number) => void }) {
  const moves = props.flatMap((prop) => (prop.bookLine !== null && prop.openLine ? [{ prop, from: prop.openLine, to: prop.bookLine, size: Math.abs(Math.log(prop.bookLine / prop.openLine)) }] : []))
    .filter(({ size, from, to }) => size >= 0.1 && Math.abs(to - from) >= 1).sort((first, second) => second.size - first.size).slice(0, 4)
  if (moves.length === 0) return null
  return (
    <section className={ui.tight}>
      <h3>Lines on the move</h3>
      <p className={ui.muted}>How DraftKings changed its lines since they opened. A big late move often means injury or role news. Our chances already use the latest line.</p>
      <ul className={styles.pairs}>
        {moves.map(({ prop, from, to }) => (
          <li key={prop.key}>
            <div><button type="button" className={styles.pick} onClick={() => onOpen(prop, Math.ceil(to))}><b>{prop.player.name}</b> {MARKETS[prop.market].label.toLowerCase()}</button></div>
            <p><span aria-hidden="true" className={to > from ? ui.good : ui.bad}>{to > from ? '▲' : '▼'}</span> {from} to <b>{to}</b></p>
          </li>
        ))}
      </ul>
    </section>
  )
}
