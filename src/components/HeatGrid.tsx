import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { lineText } from '../lib/describe.ts'
import { describeCell, HEAT_LEVELS, heatOf, reasonsFor, trackRecord } from '../lib/explain.ts'
import { chanceAt, type Prop } from '../lib/model/candidates.ts'
import { MARKETS } from '../lib/model/markets.ts'
import { formatPercent } from '../lib/odds.ts'
import { BumReason, BumTag } from './Bums.tsx'
import { DueReason, DueTag } from './Due.tsx'
import { Icon } from './icons.tsx'
import { InjuryTag } from './InjuryTag.tsx'
import styles from './HeatGrid.module.css'
import ui from '../ui.module.css'

interface Focus { prop: Prop; line: number; box: DOMRect; pinned: boolean }

export interface HeatRow { prop: Prop; label: string; detail?: string }

interface HeatGridProps {
  rows: HeatRow[]
  columns: readonly number[]
  caption: string
  corner: string
  /** Opens the player when their name or a square is chosen. */
  onOpen?: (prop: Prop, line: number) => void
  /** Marks a square as chosen instead of opening the player. */
  onChoose?: (prop: Prop, line: number) => void
  chosen?: { key: string; line: number }
}

const CONFIDENT = 0.65

/** The furthest line that is still hot, or the easiest one when none is. */
const edgeOfHeat = (prop: Prop, columns: readonly number[]) => columns.findLast((line) => chanceAt(prop, line) >= CONFIDENT) ?? columns[0]!

/** Written straight to the page, because scrolling shouldn't redraw the table. */
const markMore = (scroller: HTMLElement) => {
  scroller.parentElement!.dataset.more = String(scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 8)
}
const watchEdge = (scroller: HTMLDivElement | null) => {
  if (!scroller) return
  const observer = new ResizeObserver(() => markMore(scroller))
  observer.observe(scroller)
  return () => observer.disconnect()
}

export function HeatGrid({ rows, columns, caption, corner, onOpen, onChoose, chosen }: HeatGridProps) {
  const [focus, setFocus] = useState<Focus | null>(null)
  const tipId = useId()
  const body = useRef<HTMLTableSectionElement>(null)
  const usedTouch = useRef(false)
  const choose = onChoose ?? onOpen

  const locate = (target: EventTarget): Omit<Focus, 'pinned'> | null => {
    const cell = target instanceof Element ? target.closest<HTMLElement>('button[data-line]') : null
    const row = cell && rows[Number(cell.dataset.row)]
    return row ? { prop: row.prop, line: Number(cell.dataset.line), box: cell.getBoundingClientRect() } : null
  }
  const show = (target: EventTarget) => {
    const found = locate(target)
    if (found) setFocus({ ...found, pinned: false })
  }
  const move = (event: KeyboardEvent) => {
    if (event.key === 'Escape') return setFocus(null)
    const cell = event.target instanceof HTMLElement ? event.target : null
    if (!cell?.dataset.line) return
    const step = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[event.key]
    if (!step) return
    event.preventDefault()
    body.current?.querySelector<HTMLElement>(`[data-row="${Number(cell.dataset.row) + step[0]!}"][data-column="${Number(cell.dataset.column) + step[1]!}"]`)?.focus()
  }

  return (
    <div className={styles.wrap}>
      <p className={styles.hint} aria-hidden="true">Swipe for higher lines →</p>
      {/* The cells are real buttons; these handlers only share one tooltip between them. */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <div
        ref={watchEdge} className={styles.scroll}
        onPointerOver={(event: PointerEvent) => { if (event.pointerType !== 'touch') show(event.target) }}
        onPointerLeave={() => setFocus((current) => (current?.pinned ? current : null))}
        onPointerDown={(event) => { usedTouch.current = event.pointerType === 'touch' }}
        onFocus={(event) => { if (!usedTouch.current) show(event.target) }}
        onBlur={() => setFocus((current) => (current?.pinned ? current : null))}
        onKeyDown={move}
        onScroll={(event) => { markMore(event.currentTarget); setFocus(null) }}
      >
        <table className={styles.grid}>
          <caption className="visually-hidden">{caption}</caption>
          <thead><tr><th scope="col">{corner}</th>{columns.map((line) => <th key={line} scope="col">{line}+</th>)}</tr></thead>
          <tbody ref={body}>
            {rows.map(({ prop, label, detail }, rowIndex) => {
              const start = edgeOfHeat(prop, columns)
              return (
                <tr key={prop.key}>
                  <th scope="row">
                    {onOpen ? <button type="button" className={styles.player} onClick={() => onOpen(prop, start)}>{label}</button> : <span className={styles.player}>{label}</span>}
                    {prop.injury && <> <InjuryTag status={prop.injury.status} /></>}
                    {label === prop.player.name && <> <BumTag playerId={prop.player.id} /></>}
                    {prop.due && <> <DueTag due={prop.due} market={prop.market} /></>}
                    {detail && <small>{detail}</small>}
                  </th>
                  {columns.map((line, columnIndex) => {
                    const chance = chanceAt(prop, line)
                    const isChosen = chosen && chosen.key === prop.key && chosen.line === line
                    return (
                      <td key={line}>
                        <button
                          type="button" className={styles.cell} data-heat={heatOf(chance).level} data-row={rowIndex} data-column={columnIndex} data-line={line}
                          tabIndex={line === start ? 0 : -1} aria-pressed={isChosen} aria-label={describeCell(prop, line)}
                          aria-describedby={focus?.prop === prop && focus.line === line ? tipId : undefined}
                          onClick={(event) => {
                            // A finger can't hover, so the first tap explains and the button inside opens the player.
                            const found = usedTouch.current && !onChoose ? locate(event.currentTarget) : null
                            if (found) setFocus({ ...found, pinned: true })
                            else choose?.(prop, line)
                          }}
                        >
                          {Math.round(chance * 100)}
                        </button>
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {focus && <HeatTip id={tipId} focus={focus} onOpen={choose && (() => { choose(focus.prop, focus.line); setFocus(null) })} onClose={() => setFocus(null)} />}
    </div>
  )
}

const TIP_WIDTH = 390

interface HeatTipProps {
  id: string
  focus: Focus
  /** Opens to the left of the target instead of over what is below it. */
  beside?: boolean
  /** The chance in an ordinary game, when that is the point. */
  usual?: number
  /** Left out when there is no player page to open. */
  onOpen?: (() => void) | undefined
  onClose: () => void
}

export function HeatTip({ id, focus: { prop, line, box, pinned }, beside = false, usual, onOpen, onClose }: HeatTipProps) {
  const chance = chanceAt(prop, line)
  const reasons = reasonsFor(prop)
  const left = Math.max(8, Math.min(box.left + box.width / 2 - TIP_WIDTH / 2, window.innerWidth - TIP_WIDTH - 8))
  const isLow = box.top > window.innerHeight - box.bottom
  const isBeside = beside && box.left > TIP_WIDTH + 16
  const place = pinned ? undefined : isBeside ? { left: box.left - TIP_WIDTH - 8, width: TIP_WIDTH, ...(isLow ? { bottom: Math.max(8, window.innerHeight - box.bottom) } : { top: Math.max(8, box.top) }) } : { left, width: TIP_WIDTH, ...(isLow ? { bottom: window.innerHeight - box.top + 8 } : { top: box.bottom + 8 }) }
  // An open dialog covers the page, so the tooltip has to live inside it.
  const host = document.querySelector('dialog[open]') ?? document.body
  return createPortal(
    <div id={id} role="tooltip" className={styles.tip} data-pinned={pinned} style={place}>
      <p className={styles.tipHead}>
        <span className={styles.chip} data-heat={heatOf(chance).level}>{formatPercent(chance)}</span>
        <b>{prop.player.name}, {lineText(prop.market, line)}</b>
      </p>
      <p className={ui.muted}>Usually {prop.average.toFixed(1)} {MARKETS[prop.market].unit}. This game: <b>{prop.mean.toFixed(1)}</b>.</p>
      {prop.bookLine !== null && <p className={ui.muted}>DraftKings line: <b>{prop.bookLine}</b>{prop.openLine ? `, ${prop.bookLine > prop.openLine ? 'up' : 'down'} from ${prop.openLine}` : ''}.</p>}
      {usual !== undefined && <p>In a normal game this is a <b>{formatPercent(usual)}</b> chance. This week it's <b>{formatPercent(chance)}</b>.</p>}
      {reasons.length === 0 ? <p>Nothing about this game changes much.</p> : (
        <ul className={styles.reasons}>
          {reasons.map(({ id: reasonId, icon, shade, text, change }) => (
            <li key={reasonId}><Icon name={icon} size={16} shade={shade} /><span>{text}</span><b className={change > 0 ? ui.good : ui.bad}>{change > 0 ? '+' : ''}{Math.round(change * 100)}%</b></li>
          ))}
        </ul>
      )}
      {prop.injury && <p className={ui.warn}>{prop.player.name} is {prop.injury.status.toLowerCase()}. The chance assumes a normal game.</p>}
      <BumReason playerId={prop.player.id} />
      <DueReason due={prop.due} market={prop.market} />
      <p className={ui.muted}>Reached it: {trackRecord(prop, line).join(' · ') || 'no history'}</p>
      {pinned && (
        <div className={ui.row}>
          {onOpen && <button type="button" className={ui.primary} onClick={onOpen}>See player</button>}
          <button type="button" className={ui.button} onClick={onClose}>Close</button>
        </div>
      )}
    </div>,
    host,
  )
}

export function HeatLegend() {
  return (
    <ul className={styles.legend} aria-label="What the colours mean">
      {HEAT_LEVELS.map(({ level, from, label }) => <li key={level}><span className={styles.swatch} data-heat={level} />{label} <small>{from === 0 ? 'under 20%' : `${from * 100}%+`}</small></li>)}
    </ul>
  )
}
