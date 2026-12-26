import { useState, type ReactNode } from 'react'
import { groupByDay, kickoffLabel, startsOpen, timeLabel } from '../lib/kickoffs.ts'
import type { Game } from '../types.ts'
import { Fold } from './Fold.tsx'
import styles from './GameBoard.module.css'
import propStyles from './props.module.css'
import ui from '../ui.module.css'

const matchup = ({ away, home }: Game) => `${away.abbreviation} at ${home.abbreviation}`

/** Game cards by day, one line per kickoff time. On a phone, a long line swipes sideways. */
export function GameStrip({ games, label, first, renderGame }: { games: Game[]; label: string; first?: ReactNode; renderGame: (game: Game) => ReactNode }) {
  const days = groupByDay(games)
  // Decided once, so a day never folds away while someone is looking at it.
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(days.filter((_, index) => startsOpen(days, index)).map(({ key }) => key)))
  const toggle = (key: string) => setOpen((current) => {
    const next = new Set(current)
    if (!next.delete(key)) next.add(key)
    return next
  })
  const allOpen = days.every(({ key }) => open.has(key))
  return (
    <div className={ui.tight}>
      <div className={ui.between}>
        {first}
        {days.length > 1 && <button type="button" className={`${propStyles.chip} ${styles.foldAll}`} onClick={() => setOpen(new Set(allOpen ? [] : days.map(({ key }) => key)))}>{allOpen ? 'Collapse all' : 'Expand all'}</button>}
      </div>
      <div className={styles.strip} role="group" aria-label={label}>
        {days.map(({ key, name, slots }) => {
          const own = slots.flatMap(({ items }) => items)
          return (
            <Fold
              key={key} className={styles.day} title={name} isOpen={open.has(key)} onToggle={() => toggle(key)}
              note={own.length > 3 ? `${own.length} games` : own.map(matchup).join(' · ')}
            >
              {slots.map(({ kickoff, items }) => (
                <div key={kickoff} className={styles.slot} role="group" aria-label={kickoffLabel(kickoff)}>
                  <span className={styles.time}>{timeLabel(kickoff)}</span>
                  <div className={styles.cards}>{items.map(renderGame)}</div>
                </div>
              ))}
            </Fold>
          )
        })}
      </div>
    </div>
  )
}
