import { useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { LESSONS, type LessonId } from '../lib/lessons.ts'
import { Icon } from './icons.tsx'
import styles from './ChartTitle.module.css'
import ui from '../ui.module.css'

/** Long enough to move the mouse from the button into the panel. */
const LEAVE_DELAY = 200

/** A chart's heading with a button that explains how to read it: hover to peek, choose to keep it open. */
export function ChartTitle({ lesson, level: Level = 'h3', children }: { lesson: LessonId; level?: 'h3' | 'h4'; children: string }) {
  const [shown, setShown] = useState<'peek' | 'pinned' | null>(null)
  const row = useRef<HTMLDivElement>(null)
  const leaving = useRef<number>(undefined)
  const panelId = useId()
  const { question, points } = LESSONS[lesson]

  useEffect(() => {
    if (shown === null) return
    const closeOutside = (event: PointerEvent) => { if (!(event.target instanceof Node && row.current?.contains(event.target))) setShown(null) }
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setShown(null) }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [shown])

  const hover = {
    onPointerEnter: (event: ReactPointerEvent) => {
      if (event.pointerType === 'touch') return
      window.clearTimeout(leaving.current)
      setShown((current) => current ?? 'peek')
    },
    onPointerLeave: () => { leaving.current = window.setTimeout(() => setShown((current) => (current === 'peek' ? null : current)), LEAVE_DELAY) },
  }

  return (
    <div className={styles.row} ref={row}>
      <Level>{children}</Level>
      <button
        type="button" className={styles.info} aria-label={`How to read: ${children}`} aria-expanded={shown !== null} aria-controls={shown ? panelId : undefined}
        onClick={() => setShown((current) => (current === 'pinned' ? null : 'pinned'))} {...hover}
      >
        <Icon name="info" size={17} />
      </button>
      {shown && (
        <div id={panelId} className={styles.panel} {...hover}>
          <p className={ui.muted}>{question}</p>
          <ul>{points.map(([part, meaning]) => <li key={part}><b>{part}</b> {meaning}</li>)}</ul>
          <a href={`#/playbook/${lesson}`}>See an example in the Playbook</a>
        </div>
      )}
    </div>
  )
}
