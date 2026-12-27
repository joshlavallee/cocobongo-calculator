import { useId, useRef, useState } from 'react'
import { toggleEntrance, useEntranceOn } from '../state/entrance.ts'
import { Panel } from './Tip.tsx'
import styles from '../App.module.css'

/** How long the explanation stays after a tap, since a finger can't hover. */
const TAP_TIP = 2500

function jiggle(peach: Element) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const poses = ['none', 'scale(1.22, 0.8)', 'scale(0.84, 1.2) rotate(-9deg)', 'scale(1.12, 0.9) rotate(7deg)', 'scale(0.95, 1.06) rotate(-4deg)', 'scale(1.03, 0.98) rotate(2deg)', 'none']
  peach.animate({ transform: poses }, { duration: 620, easing: 'ease-out' })
}

/** The peach turns the opening animation on or off, and fades while it's off. */
export function PeachToggle() {
  const isOn = useEntranceOn()
  const [box, setBox] = useState<DOMRect | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const id = useId()
  const show = (peach: Element) => { clearTimeout(timer.current); setBox(peach.getBoundingClientRect()) }
  const hide = () => { clearTimeout(timer.current); setBox(null) }
  return (
    <>
      <button
        type="button" className={styles.peach} aria-label="Opening animation" aria-pressed={isOn} aria-describedby={box ? id : undefined}
        onPointerEnter={({ pointerType, currentTarget }) => { if (pointerType !== 'touch') show(currentTarget) }}
        onPointerLeave={({ pointerType }) => { if (pointerType !== 'touch') hide() }}
        onFocus={({ currentTarget }) => { if (currentTarget.matches(':focus-visible')) show(currentTarget) }}
        onBlur={hide}
        onKeyDown={({ key }) => { if (key === 'Escape') hide() }}
        onClick={({ currentTarget }) => {
          toggleEntrance()
          jiggle(currentTarget)
          show(currentTarget)
          if (!currentTarget.matches(':hover') || matchMedia('(hover: none)').matches) timer.current = setTimeout(hide, TAP_TIP)
        }}
      >
        🍑
      </button>
      {box && <Panel id={id} box={box}><b>Opening animation: {isOn ? 'on' : 'off'}</b>{isOn ? 'Press the peach to turn it off.' : 'Press the peach to turn it back on.'}</Panel>}
    </>
  )
}
