import { useEffect, useState, type CSSProperties } from 'react'
import { isEntranceOn } from '../state/entrance.ts'
import styles from './Entrance.module.css'

/** As long as the last animation in the stylesheet takes to finish. */
const LENGTH = 3800
const DROPS = [[-62, -58], [-40, -92], [-14, -112], [16, -108], [42, -88], [64, -54], [-78, -24], [80, -20]] as const
const WORDS = ['PLOP', 'YOUR', 'PROP!']
/** Water on the glass: where it lands across and down the screen, its size, how far it runs, and when it hits after the drop starts. */
const SPLATS = [
  { left: 13, top: 24, size: 44, run: 30, delay: 0.74 }, { left: 82, top: 15, size: 54, run: 42, delay: 0.8 }, { left: 30, top: 60, size: 30, run: 22, delay: 0.86 },
  { left: 68, top: 47, size: 38, run: 34, delay: 0.78 }, { left: 90, top: 58, size: 28, run: 20, delay: 0.94 }, { left: 6, top: 66, size: 34, run: 18, delay: 0.9 },
  { left: 45, top: 9, size: 26, run: 26, delay: 0.98 },
]

/** A tab opened in the background would play to nobody. */
const canPlay = () => isEntranceOn() && document.visibilityState === 'visible' && !matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * A plop, then the scene splits in two and opens onto the page. Plays when the site is opened or refreshed.
 * Changing pages doesn't reload the site, so it never plays then. A tap or a key skips it, and the peach in the header turns it off.
 */
export function Entrance() {
  const [isPlaying, setIsPlaying] = useState(canPlay)
  useEffect(() => {
    if (!isPlaying) return
    const finish = () => setIsPlaying(false)
    // A timer, not the end of an animation, so nothing can leave the page covered.
    const timer = setTimeout(finish, LENGTH)
    window.addEventListener('keydown', finish)
    return () => { clearTimeout(timer); window.removeEventListener('keydown', finish) }
  }, [isPlaying])
  if (!isPlaying) return null
  // Both halves hold the whole scene and show their own side of it.
  return (
    <div className={styles.entrance} aria-hidden="true" onPointerDown={() => setIsPlaying(false)}>
      <div className={styles.left}><Scene /><Glass /></div>
      <div className={styles.right}><Scene /><Glass /></div>
    </div>
  )
}

function Scene() {
  return (
    <div className={styles.scene}>
      <svg viewBox="-30 -10 260 260" className={styles.picture}>
        <g className={styles.toilet} stroke="#7d89ad" strokeWidth="2.5" strokeLinejoin="round">
          <rect x="52" y="62" width="96" height="78" rx="9" fill="#d5dbea" />
          <rect x="45" y="50" width="110" height="16" rx="7" fill="#f4f6fc" />
          <rect x="62" y="76" width="20" height="6" rx="3" fill="#8f9abb" stroke="none" />
          <path d="M42 152 C44 196 70 206 74 226 L70 244 H130 L126 226 C130 206 156 196 158 152 Z" fill="#e6eaf5" />
          <path d="M120 200 C140 190 156 180 158 152 L150 152 C146 180 132 190 120 200 Z" fill="#c3cbe0" stroke="none" />
          <ellipse cx="100" cy="150" rx="60" ry="21" fill="#ffffff" />
          <ellipse cx="100" cy="150" rx="43" ry="13" fill="#5fb7e8" />
          <ellipse className={styles.ripple} cx="100" cy="151" rx="26" ry="6" fill="none" stroke="#d6f1ff" strokeWidth="2.5" />
        </g>
      </svg>
      {/* Page text rather than part of the drawing, because Safari puts emoji off centre in there. */}
      <div className={styles.shaft}><span className={styles.poop}>💩</span></div>
      <svg viewBox="-30 -10 260 260" className={styles.picture}>
        {DROPS.map(([x, y]) => <circle key={x} className={styles.drop} cx="100" cy="146" r={x % 4 === 0 ? 5 : 3.5} fill="#7fcdf5" style={{ '--x': `${x}px`, '--y': `${y}px` } as CSSProperties} />)}
      </svg>
    </div>
  )
}

/** What doesn't move closer with the toilet: the bum at the top, the water that hit the screen, and the words. */
function Glass() {
  return (
    <div className={styles.glass}>
      <svg viewBox="0 0 288 110" className={styles.bum} strokeLinecap="round" strokeLinejoin="round">
        <path d="M74 -90 C77 -20 67 -4 41 12 C-2 38 0 104 77 105 C115 105 140 96 144 80 C148 96 173 105 211 105 C288 104 290 38 247 12 C221 -4 211 -20 214 -90 Z" fill="#ffb48f" stroke="#a9573f" strokeWidth="3" />
        <path d="M16 62 C19 88 43 99 77 99 C110 99 132 92 138 76 C120 86 98 90 74 87 C48 84 26 76 16 62 Z M272 62 C269 88 245 99 211 99 C178 99 156 92 150 76 C168 86 190 90 214 87 C240 84 262 76 272 62 Z" fill="#f2936f" />
        <path d="M144 80 C139 62 140 44 144 24 M134 17 C138 19 142 21 144 24 C146 21 150 19 154 17" fill="none" stroke="#a9573f" strokeWidth="3" />
        <path d="M32 46 C35 36 42 28 52 23 M175 40 C180 32 187 26 197 23" fill="none" stroke="#ffe0cf" strokeWidth="6" />
      </svg>
      {SPLATS.map(({ left, top, size, run, delay }) => (
        <i key={left} className={styles.splat} style={{ left: `${left}%`, top: `${top}%`, '--size': `${size}px`, '--run': `${run}vh`, '--delay': `${delay + 0.5}s` } as CSSProperties}><i /></i>
      ))}
      {WORDS.map((word, index) => <b key={word} className={styles.word} style={{ '--index': index } as CSSProperties}>{word}</b>)}
    </div>
  )
}
