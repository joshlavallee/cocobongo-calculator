import type { ReactNode } from 'react'
import { groupByKickoff, kickoffLabel, kickoffParts } from '../lib/kickoffs.ts'
import type { Game } from '../types.ts'
import styles from './GameBoard.module.css'

/** Game cards, one line per kickoff time. On a phone, a long line swipes sideways. */
export function GameStrip({ games, label, renderGame }: { games: Game[]; label: string; renderGame: (game: Game) => ReactNode }) {
  const slots = groupByKickoff(games, ({ kickoff }) => kickoff).map((slot) => ({ ...slot, ...kickoffParts(slot.kickoff) }))
  return (
    <div className={styles.strip} role="group" aria-label={label}>
      {slots.map(({ kickoff, items, day, time }, index) => (
        <div key={kickoff} className={styles.slot} data-new-day={index > 0 && day !== slots[index - 1]!.day} role="group" aria-label={kickoffLabel(kickoff)}>
          <span className={styles.time}><b>{day}</b>{time}</span>
          <div className={styles.cards}>{items.map(renderGame)}</div>
        </div>
      ))}
    </div>
  )
}
