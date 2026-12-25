import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { nflQuery } from '../api/queries.ts'
import { replayTicket, SAFE_CHANCE, SWAPS, type Swap } from '../lib/insights.ts'
import { MARKETS } from '../lib/model/markets.ts'
import { formatPercent } from '../lib/odds.ts'
import type { NflData } from '../lib/model/nflFile.ts'
import type { Ticket } from '../types.ts'
import { PickList } from './SeasonWeeks.tsx'
import propStyles from './props.module.css'
import styles from './GameBoard.module.css'
import ui from '../ui.module.css'

const CHOICES: { id: Swap; label: string }[] = [{ id: 'best', label: 'Safest of the three' }, ...SWAPS.map((id) => ({ id, label: MARKETS[id].label }))]

/** The same players on safer props: what a finished ticket would have done without its touchdowns. */
export function Replay({ ticket }: { ticket: Ticket }) {
  const [isOpen, setIsOpen] = useState(false)
  const { data, isError } = useQuery({ ...nflQuery, enabled: isOpen })
  if (!ticket.legs.some(({ market }) => market === 'td') || ticket.legs.some(({ result }) => result === 'pending')) return null
  return (
    <section className={`${styles.section} ${ui.tight}`}>
      <div><button type="button" className={ui.button} aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>What if we'd skipped the touchdowns?</button></div>
      {isOpen && isError && <p role="alert" className={ui.warn}>Player history couldn't be loaded. Reload to try again.</p>}
      {isOpen && !data && !isError && <p role="status" className={ui.muted}>Loading player history…</p>}
      {isOpen && data && <Swapped ticket={ticket} data={data} />}
    </section>
  )
}

function Swapped({ ticket, data }: { ticket: Ticket; data: NflData }) {
  const [swap, setSwap] = useState<Swap>('best')
  const { legs, swapped } = replayTicket(ticket, data, swap)
  const count = (picks: typeof legs) => picks.filter(({ result }) => result === 'hit').length
  const settled = legs.filter(({ result }) => result !== 'void').length
  const hits = count(legs)
  return (
    <>
      <p className={ui.muted}>Same players, but each touchdown pick becomes the highest line we'd have rated at {formatPercent(SAFE_CHANCE)} or better before the game.</p>
      <div className={propStyles.segments} role="group" aria-label="Swap touchdowns for">
        {CHOICES.map(({ id, label }) => <button key={id} type="button" aria-pressed={id === swap} onClick={() => setSwap(id)}>{label}</button>)}
      </div>
      {swapped === 0 ? <p>None of these players had a safe enough line for this prop.</p> : (
        <>
          <p role="status">
            <b className={hits === settled ? ui.good : undefined}>{hits === settled ? `All ${settled} would have hit. That ticket wins.` : `${hits} of ${settled} would have hit.`}</b>{' '}
            We hit {count(ticket.legs)}.{swapped < ticket.legs.length && ` ${ticket.legs.length - swapped} ${ticket.legs.length - swapped === 1 ? 'pick stays' : 'picks stay'} as placed.`}
          </p>
          <PickList key={swap} legs={legs} />
          <p className={ui.muted}>Safer lines pay much less, and we have no old prices for them, so this can't say whether it would have made more money.</p>
        </>
      )}
    </>
  )
}
