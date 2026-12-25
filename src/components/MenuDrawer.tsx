import { useRef, type ReactNode } from 'react'
import { Icon } from './icons.tsx'
import styles from './MenuDrawer.module.css'
import ui from '../ui.module.css'

/** The menu on phones and upright tablets. A native dialog keeps focus inside, closes on Escape and hands focus back. */
export function MenuDrawer({ children }: { children: ReactNode }) {
  const drawer = useRef<HTMLDialogElement>(null)
  const close = () => drawer.current?.close()
  return (
    <>
      <button type="button" className={ui.button} aria-label="Open menu" aria-haspopup="dialog" onClick={() => drawer.current?.showModal()}>
        <Icon name="menu" />
      </button>
      {/* Escape and the close button do the same for the keyboard. */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
      <dialog
        ref={drawer} className={styles.drawer} aria-label="Menu"
        onClick={({ target, currentTarget }) => {
          if (target === currentTarget || (target instanceof Element && target.closest('a'))) close()
        }}
      >
        <div className={styles.panel}>
          <div className={styles.top}>
            <strong>Menu</strong>
            <button type="button" className={ui.button} aria-label="Close menu" onClick={close}><Icon name="close" /></button>
          </div>
          {children}
        </div>
      </dialog>
    </>
  )
}
