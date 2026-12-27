import { useEffect, useId, useState, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import styles from './Tip.module.css'

const WIDTH = 300
const GAP = 6

/**
 * `own`: hover, focus or tap the tag. `inButton`: the tag sits inside a button, which a tap opens instead, so only hovering explains.
 * `none`: the explanation is already beside it.
 */
export type TipMode = 'own' | 'inButton' | 'none'

interface TipProps { text: ReactNode; className?: string | undefined; mode?: TipMode | undefined; children: ReactNode; [data: `data-${string}`]: string | boolean | undefined }

/** A tag that explains itself. Browsers' own tooltips are slow, and never show on a phone. */
export function Tip({ text, className = '', mode = 'own', children, ...data }: TipProps) {
  const [shown, setShown] = useState<{ box: DOMRect; pinned: boolean } | null>(null)
  const id = useId()

  useEffect(() => {
    if (!shown) return
    const close = () => setShown(null)
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close() }
    // The tag's own press is left to its click, or it would close and open again.
    const onPress = (event: globalThis.PointerEvent) => { if (!(event.target instanceof Element && event.target.closest(`[data-tip="${id}"]`))) close() }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPress)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPress)
      window.removeEventListener('scroll', close, true)
    }
  }, [shown, id])

  if (mode === 'none') return <span className={className} {...data}>{children}</span>
  const hover = {
    onPointerEnter: (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      const box = event.currentTarget.getBoundingClientRect()
      setShown((current) => current ?? { box, pinned: false })
    },
    onPointerLeave: (event: PointerEvent) => { if (event.pointerType !== 'touch') setShown((current) => (current?.pinned ? current : null)) },
  }
  const panel = shown && <Panel id={id} box={shown.box}>{text}</Panel>
  if (mode === 'inButton') return <><span className={`${className} ${styles.tag}`} data-tip={id} {...data} {...hover}>{children}</span>{panel}</>
  return (
    <>
      <button
        type="button" className={`${styles.reset} ${className} ${styles.tag}`} data-tip={id} aria-describedby={shown ? id : undefined} {...data} {...hover}
        onFocus={(event) => { if (event.currentTarget.matches(':focus-visible')) setShown({ box: event.currentTarget.getBoundingClientRect(), pinned: false }) }}
        onBlur={() => setShown(null)}
        onClick={(event) => { const box = event.currentTarget.getBoundingClientRect(); setShown((current) => (current?.pinned ? null : { box, pinned: true })) }}
      >
        {children}
      </button>
      {panel}
    </>
  )
}

export function Panel({ id, box, children }: { id: string; box: DOMRect; children: ReactNode }) {
  const width = Math.min(WIDTH, window.innerWidth - 16)
  const left = Math.max(8, Math.min(box.left, window.innerWidth - width - 8))
  const isLow = box.top > window.innerHeight - box.bottom
  // An open dialog covers the page, so the explanation has to live inside it.
  return createPortal(
    <div id={id} role="tooltip" className={styles.panel} style={{ left, width, ...(isLow ? { bottom: window.innerHeight - box.top + GAP } : { top: box.bottom + GAP }) }}>{children}</div>,
    document.querySelector('dialog[open]') ?? document.body,
  )
}
