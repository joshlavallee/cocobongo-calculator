import { useEffect, useState, type CSSProperties } from 'react'
import styles from './Entrance.module.css'

/** As long as the last animation in the stylesheet takes to finish. */
const LENGTH = 2450
const DROPS = [[-62, -58], [-40, -92], [-14, -112], [16, -108], [42, -88], [64, -54], [-78, -24], [80, -20]] as const

/** A tab opened in the background would play to nobody. */
const canPlay = () => document.visibilityState === 'visible' && !matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * A plop, then the scene splits in two and opens onto the page. Plays when the site is opened or refreshed.
 * Changing pages doesn't reload the site, so it never plays then. A tap or a key skips it.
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
      <div className={styles.left}><Scene /></div>
      <div className={styles.right}><Scene /></div>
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
      <b className={styles.plop}>PLOP!</b>
    </div>
  )
}
