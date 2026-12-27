import { useState } from 'react'
import { lineText } from '../lib/describe.ts'
import { chanceAt, lineNear, type Prop } from '../lib/model/candidates.ts'
import { PROP_GROUPS } from '../lib/model/markets.ts'
import { formatPercent } from '../lib/odds.ts'
import { judgePrice, type Price } from '../lib/value.ts'
import { priceKey, usePrices } from '../state/prices.ts'
import type { Game } from '../types.ts'
import { PriceField } from './PriceField.tsx'
import styles from './PriceChecker.module.css'
import propStyles from './props.module.css'
import ui from '../ui.module.css'

const CHANCES = [{ value: 0.8, label: '80%' }, { value: 0.65, label: '65%' }, { value: 0.5, label: '50%' }, { value: 0.35, label: '35%' }]
const VERDICTS: { value: Price; label: string }[] = [{ value: 'good', label: 'Good' }, { value: 'fair', label: 'Fair' }, { value: 'bad', label: 'Bad' }]
const FEW = 8
const TOUCHDOWNS = PROP_GROUPS.find(({ markets }) => markets.includes('td'))?.label

interface Row { id: string; prop: Prop; line: number; chance: number; price: number | undefined }

function Choice<Value extends string | number | null>({ label, options, value, onChange }: { label: string; options: { value: Value; label: string }[]; value: Value; onChange: (value: Value) => void }) {
  return (
    <div className={styles.choice}>
      <span aria-hidden="true">{label}</span>
      <div className={propStyles.segments} role="group" aria-label={label}>
        {options.map((option) => <button key={option.label} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>{option.label}</button>)}
      </div>
    </div>
  )
}

/** Whether Bet365 pays enough for a pick in this game, going by our chances. */
export function PriceChecker({ game, props, onOpen }: { game: Game; props: Prop[]; onOpen: (prop: Prop, line: number) => void }) {
  const prices = usePrices()
  const [group, setGroup] = useState<string | null>(null)
  const [team, setTeam] = useState<string | null>(null)
  const [target, setTarget] = useState(0.65)
  const [verdict, setVerdict] = useState<Price | null>(null)
  const [showsAll, setShowsAll] = useState(false)

  const markets = PROP_GROUPS.find(({ label }) => label === group)?.markets
  const matching = props.filter((prop) => (!markets || markets.includes(prop.market)) && (!team || prop.player.team === team))
  const rowOf = (prop: Prop, line: number): Row => ({ id: priceKey(prop, line), prop, line, chance: chanceAt(prop, line), price: prices[priceKey(prop, line)]?.price })
  // Every price typed for this game, at whichever line, best value first.
  const priced = matching.flatMap((prop) => Object.keys(prices).filter((key) => key.startsWith(`${prop.key}|`)).map((key) => rowOf(prop, Number(key.slice(prop.key.length + 1)))))
    .sort((first, second) => second.chance * second.price! - first.chance * first.price!)
  const verdictOf = ({ chance, price }: Row) => judgePrice(chance, price!).price
  const pricedIds = new Set(priced.map(({ id }) => id))
  // Few touchdown picks are ever that likely, so each player is listed to score once.
  const isTouchdowns = group === TOUCHDOWNS
  const rest = (verdict ? [] : matching.flatMap((prop) => {
    const line = isTouchdowns ? 1 : lineNear(prop, target)?.line
    return line === undefined ? [] : [rowOf(prop, line)]
  })).filter(({ id }) => !pricedIds.has(id))
  if (isTouchdowns) rest.sort((first, second) => second.chance - first.chance)
  const shown = showsAll ? rest : rest.slice(0, FEW)
  const rows = [...priced.filter((row) => !verdict || verdictOf(row) === verdict), ...shown]

  return (
    <section className={ui.tight} aria-labelledby={`prices-${game.id}`}>
      <h3 id={`prices-${game.id}`}>Price checker</h3>
      <p className={ui.muted}>"Good at" is the lowest price worth taking, going by our chances. Find the pick in Bet365 and type its price to see if it's good, fair or bad. <a href="#/prices">How it works</a></p>
      <div className={styles.filters}>
        <Choice label="Prop" value={group} onChange={setGroup} options={[{ value: null, label: 'All' }, ...PROP_GROUPS.map(({ label }) => ({ value: label, label }))]} />
        <Choice label="Team" value={team} onChange={setTeam} options={[{ value: null, label: 'Both' }, ...[game.away, game.home].map(({ abbreviation }) => ({ value: abbreviation, label: abbreviation }))]} />
        {!isTouchdowns && <Choice label="Hits about" value={target} onChange={setTarget} options={CHANCES} />}
        {priced.length > 0 && <Choice label="Price" value={verdict} onChange={setVerdict} options={[{ value: null, label: 'All' }, ...VERDICTS.map(({ value, label }) => ({ value, label: `${label} ${priced.filter((row) => verdictOf(row) === value).length}` }))]} />}
      </div>
      {rows.length === 0 && <p className={ui.muted}>{verdict ? `No ${verdict} prices yet.` : 'Nothing close to that chance here. Try another one.'}</p>}
      <ul className={styles.rows}>
        {rows.map(({ id, prop, line, chance }) => (
          <li key={id}>
            <button type="button" className={propStyles.open} onClick={() => onOpen(prop, line)}>
              <span className={propStyles.name}>{prop.player.name} <small>{prop.player.position} · {prop.player.team}</small></span>
              <span className={propStyles.prop}>{lineText(prop.market, line)} <span className={ui.muted}>{formatPercent(chance)} chance</span></span>
            </button>
            <PriceField id={id} chance={chance} label={`${prop.player.name}, ${lineText(prop.market, line)}`} />
          </li>
        ))}
      </ul>
      {rest.length > FEW && <div><button type="button" className={ui.button} onClick={() => setShowsAll(!showsAll)}>{showsAll ? 'Show fewer' : `Show all ${rest.length}`}</button></div>}
      <p className={ui.muted}>Bet365 doesn't have that line? Choose the player's name to check any other. Your prices stay on this device.</p>
    </section>
  )
}
