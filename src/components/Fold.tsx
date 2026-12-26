import { useId, type ReactNode } from 'react'
import styles from './Fold.module.css'

interface FoldProps {
  title: ReactNode
  /** Beside the title, open or closed. */
  note?: ReactNode
  isOpen: boolean
  onToggle: () => void
  className?: string
  children: ReactNode
}

/** A section that slides open and shut. Rows of 0fr and 1fr animate in every browser, unlike an automatic height. */
export function Fold({ title, note, isOpen, onToggle, className = '', children }: FoldProps) {
  const id = useId()
  return (
    <div className={`${styles.fold} ${className}`} data-open={isOpen}>
      <button type="button" className={styles.head} aria-expanded={isOpen} aria-controls={id} onClick={onToggle}>
        <b>{title}</b>{note && <small>{note}</small>}<i aria-hidden="true" />
      </button>
      {/* Closed, nothing inside can be reached by keyboard or screen reader. */}
      <div id={id} className={styles.body} inert={!isOpen}><div>{children}</div></div>
    </div>
  )
}
