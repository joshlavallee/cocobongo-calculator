import { LOOKS, PALETTES, PALETTES_FOR, saveLook, savePalette, useLook, usePalette } from '../state/look.ts'
import { Icon } from './icons.tsx'
import styles from './LookPicker.module.css'
import ui from '../ui.module.css'

export function LookPicker() {
  const [look, palette] = [useLook(), usePalette()]
  return (
    <div className={styles.picker}>
      <span className={ui.muted}>Theme</span>
      <div className={styles.looks} role="group" aria-label="Theme">
        {LOOKS.map(({ id, label }) => (
          <button key={id} type="button" className={styles.look} aria-pressed={look === id} onClick={() => saveLook(id)}>
            <i data-preview={id} aria-hidden="true" />{label}
          </button>
        ))}
      </div>
      <span className={ui.muted}>Colours</span>
      <div className={styles.palettes} role="group" aria-label="Colours">
        {(PALETTES_FOR[look] ?? PALETTES_FOR.classic).map((id) => (
          <button key={id} type="button" className={styles.palette} aria-pressed={palette === id} onClick={() => savePalette(look, id)}>
            <span aria-hidden="true">{PALETTES[id].swatch.map((colour) => <i key={colour} style={{ background: colour }} />)}</span>{PALETTES[id].label}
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
      <button type="button" className={ui.button} aria-label="Choose a theme and colours" popoverTarget="look-menu"><Icon name="palette" /></button>
      <div id="look-menu" popover="auto" className={styles.menu}><LookPicker /></div>
    </>
  )
}
