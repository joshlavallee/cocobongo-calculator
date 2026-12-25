import { useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import styles from './Confetti.module.css'

const SEEN = 'coco-bongo:celebrated'
const COLOURS = ['--primary', '--pink', '--cyan', '--good', '--warn']
const PIECES = Array.from({ length: 90 }, (_, index) => ({
  // Spread by the golden ratio, which looks random and never clumps.
  left: ((index * 0.618) % 1) * 100, delay: ((index * 0.37) % 1) * 1.4, fall: 2.4 + ((index * 0.71) % 1) * 1.6,
  drift: (((index * 0.29) % 1) - 0.5) * 26, colour: COLOURS[index % COLOURS.length]!,
}))

function hasSeen(ticketId: string): boolean {
  try { return (localStorage.getItem(SEEN) ?? '').split('\n').includes(ticketId) } catch { return true }
}
function remember(ticketId: string) {
  try { localStorage.setItem(SEEN, `${localStorage.getItem(SEEN) ?? ''}\n${ticketId}`) } catch { /* Private browsing: it plays again next time. */ }
}

/** Plays once per winning ticket on each device, and never for people who prefer less motion. */
export function Confetti({ ticketId }: { ticketId: string }) {
  const [isPlaying, setIsPlaying] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches && !hasSeen(ticketId))
  if (!isPlaying) return null
  const finish = () => { remember(ticketId); setIsPlaying(false) }
  return createPortal(
    <div className={styles.sky} aria-hidden="true" onAnimationEnd={({ target, currentTarget }) => { if (target === currentTarget) finish() }}>
      {PIECES.map(({ left, delay, fall, drift, colour }, index) => (
        <i key={index} style={{ left: `${left}%`, background: `var(${colour})`, animationDelay: `${delay}s`, animationDuration: `${fall}s`, '--drift': `${drift}vw` } as CSSProperties} />
      ))}
    </div>,
    document.body,
  )
}
