import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { swingsQuery } from '../api/queries.ts'
import { ticketChance } from '../lib/live.ts'
import { formatPercent } from '../lib/odds.ts'
import { SCALE } from '../lib/swings.ts'
import { ticketResult } from '../lib/tickets.ts'
import { useClock, useLivePick } from '../state/useAutoGrade.ts'
import type { Ticket } from '../types.ts'
import styles from './WinChance.module.css'
import ui from '../ui.module.css'

const [WIDTH, HEIGHT, PAD] = [640, 110, 8]
const timeFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })
const timeOf = (minute: number) => timeFormat.format(minute * 60_000)

/** The ticket's chance right now, and how it swung while games were on. */
export function WinChance({ ticket }: { ticket: Ticket }) {
  const [liveOf, now] = [useLivePick(), useClock()]
  const result = ticketResult(ticket.legs)
  const hasStarted = ticket.legs.some(({ kickoff }) => kickoff !== null && Date.parse(kickoff) <= now)
  const { data } = useQuery({ ...swingsQuery, enabled: hasStarted })
  const [pointedAt, setPointedAt] = useState<number | null>(null)
  const saved = data?.[ticket.id] ?? []
  const isPending = result === 'pending'
  if (result === 'push' || (!isPending && saved.length < 3)) return null
  const chance = ticketChance(ticket.legs, liveOf)
  const points = [...saved.map(([minute, value]) => ({ minute, chance: value / SCALE })), ...(isPending && hasStarted ? [{ minute: Math.floor(now / 60_000), chance }] : [])]
  const [first, last] = [points[0], points.at(-1)]
  const top = Math.max(...points.map((point) => point.chance), 0.0001)
  const place = (point: { minute: number; chance: number }) => ({
    x: PAD + ((point.minute - first!.minute) / Math.max(1, last!.minute - first!.minute)) * (WIDTH - 2 * PAD), y: PAD + (1 - point.chance / top) * (HEIGHT - 2 * PAD),
  })
  const best = points.reduce((high, point) => (point.chance > high.chance ? point : high), points[0] ?? { minute: 0, chance: 0 })
  const shown = pointedAt === null ? null : points[pointedAt]
  const spot = shown && place(shown)
  const summary = `Best chance: ${formatPercent(best.chance)}, ${timeOf(best.minute)}.`
  return (
    <div className={styles.chance}>
      {isPending && <p><b className={styles.number}>{formatPercent(chance)}</b> <span className={ui.muted}>{hasStarted ? 'chance of winning right now' : 'chance of winning'}</span></p>}
      {points.length >= 3 && (
        <figure className={styles.figure}>
          <svg
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`How this ticket's chance moved. ${summary}`}
            onPointerMove={(event) => {
              const box = event.currentTarget.getBoundingClientRect()
              const at = ((event.clientX - box.left) / box.width) * WIDTH
              setPointedAt(points.reduce((nearest, point, index) => (Math.abs(place(point).x - at) < Math.abs(place(points[nearest]!).x - at) ? index : nearest), 0))
            }}
            onPointerLeave={() => setPointedAt(null)}
          >
            <line className={styles.base} x1={PAD} x2={WIDTH - PAD} y1={HEIGHT - PAD} y2={HEIGHT - PAD} />
            <polyline className={styles.line} points={points.map((point) => { const { x, y } = place(point); return `${x.toFixed(1)},${y.toFixed(1)}` }).join(' ')} />
            {spot && <><line className={styles.cross} x1={spot.x} x2={spot.x} y1={PAD} y2={HEIGHT - PAD} /><circle className={styles.dot} cx={spot.x} cy={spot.y} r="5" /></>}
          </svg>
          <figcaption className={ui.muted}>{shown ? `${timeOf(shown.minute)}: ${formatPercent(shown.chance)}` : `${summary} Move along the line for the rest.`}</figcaption>
        </figure>
      )}
    </div>
  )
}
