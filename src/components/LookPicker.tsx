import { LOOKS, saveLook, useLook } from '../state/look.ts'
import { Icon } from './icons.tsx'
import styles from './LookPicker.module.css'
import ui from '../ui.module.css'

export function LookPicker() {
  const look = useLook()
  return (
    <div className={styles.picker} role="group" aria-label="Theme">
      <span className={ui.muted}>Theme</span>
      <div className={styles.looks}>
        {LOOKS.map(({ id, label }) => (
          <button key={id} type="button" className={styles.look} aria-pressed={look === id} onClick={() => saveLook(id)}>
            <i data-preview={id} aria-hidden="true" />{label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** For the header on wide screens. The browser closes it on Escape or a click elsewhere. */
export function LookMenu() {
  return (
    <>
      <button type="button" className={ui.button} aria-label="Choose a theme" popoverTarget="look-menu"><Icon name="palette" /></button>
      <div id="look-menu" popover="auto" className={styles.menu}><LookPicker /></div>
    </>
  )
}
