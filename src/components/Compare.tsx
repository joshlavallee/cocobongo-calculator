import { useState } from 'react'
import { lineText } from '../lib/describe.ts'
import { chanceAt, type Prop } from '../lib/model/candidates.ts'
import { MARKETS } from '../lib/model/markets.ts'
import { formatPercent } from '../lib/odds.ts'
import { simplify } from '../lib/readSlip.ts'
import { PlayerGames } from './PlayerDialog.tsx'
import styles from './props.module.css'
import ui from '../ui.module.css'

/** Another player beside this one, on the same prop and line. */
export function Compare({ prop, line, others }: { prop: Prop; line: number; others: Prop[] }) {
  const [name, setName] = useState('')
  const options = others.filter(({ market, player }) => market === prop.market && player.id !== prop.player.id).sort((first, second) => second.mean - first.mean)
  const other = options.find(({ player }) => name !== '' && simplify(player.name) === simplify(name))
  const listId = `compare-${prop.market}`
  const { value } = MARKETS[prop.market]
  const rows: { label: string; of: (side: Prop) => string; worth?: (side: Prop) => number }[] = [
    { label: `Chance of ${line}+`, of: (side) => formatPercent(chanceAt(side, line)), worth: (side) => chanceAt(side, line) },
    { label: 'Expected this week', of: ({ mean }) => mean.toFixed(1), worth: ({ mean }) => mean },
    { label: 'Usual game', of: ({ average }) => average.toFixed(1), worth: ({ average }) => average },
    { label: `Reached ${line}+ in last 10`, of: ({ player }) => { const logs = player.logs.slice(-10); return `${logs.filter((log) => value(log.line) >= line).length} of ${logs.length}` } },
    { label: 'Opponent', of: ({ isHome, opponent }) => `${isHome ? 'vs' : 'at'} ${opponent.abbreviation}` },
    { label: 'Defence against this, 1 is softest', of: ({ defenceRank }) => (defenceRank === null ? '–' : String(defenceRank)) },
    { label: 'DraftKings line', of: ({ bookLine }) => (bookLine === null ? 'none' : String(bookLine)) },
  ]
  return (
    <section className={ui.tight}>
      <h3>Compare with another player</h3>
      <label className={ui.field}>
        Anyone else with a chance for this prop this week
        <input type="search" list={listId} value={name} placeholder="Start typing a name" autoComplete="off" onChange={(event) => setName(event.target.value)} />
        <datalist id={listId}>{options.map(({ key, player }) => <option key={key} value={player.name}>{player.position} {player.team}</option>)}</datalist>
      </label>
      {name !== '' && !other && <p className={ui.muted}>Choose a name from the list.</p>}
      {other && (
        <>
          <table>
            <thead><tr><th scope="col">{lineText(prop.market, line)}</th><th scope="col">{prop.player.name}</th><th scope="col">{other.player.name}</th></tr></thead>
            <tbody>
              {rows.map(({ label, of, worth }) => {
                const lead = worth ? Math.sign(worth(prop) - worth(other)) : 0
                return <tr key={label}><th scope="row">{label}</th><td>{lead > 0 ? <b>{of(prop)}</b> : of(prop)}</td><td>{lead < 0 ? <b>{of(other)}</b> : of(other)}</td></tr>
              })}
            </tbody>
          </table>
          <div className={styles.columns}>
            {[prop, other].map((side) => <div key={side.key} className={ui.tight}><h4>{side.player.name}</h4><PlayerGames player={side.player} market={prop.market} line={line} count={10} /></div>)}
          </div>
        </>
      )}
    </section>
  )
}
