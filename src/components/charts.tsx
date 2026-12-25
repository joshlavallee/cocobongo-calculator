import { useState, type ReactNode } from 'react'
import type { RecordRow } from '../lib/insights.ts'
import { formatPercent } from '../lib/odds.ts'
import styles from './charts.module.css'
import ui from '../ui.module.css'

const WIDTH = 640

function useReadout(resting: string) {
  const [text, setText] = useState<string | null>(null)
  const listen = (message: string) => ({
    onPointerEnter: () => setText(message), onPointerLeave: () => setText(null),
    onFocus: () => setText(message), onBlur: () => setText(null),
    tabIndex: 0, role: 'img', 'aria-label': message,
  })
  return { readout: <p className={styles.readout} aria-hidden="true">{text ?? resting}</p>, listen }
}

const niceStep = (range: number) => {
  const rough = range / 4
  const size = 10 ** Math.floor(Math.log10(rough))
  return [1, 2, 2.5, 5, 10].map((multiple) => multiple * size).find((step) => step >= rough) ?? size * 10
}

export interface GameBar { key: string; label: string; value: number; description: string }

/** One column per game, solid when the line was reached and hollow when it wasn't. */
export function GameBars({ bars, line, resting }: { bars: GameBar[]; line: number; resting: string }) {
  const { readout, listen } = useReadout(resting)
  const height = 210
  const [top, bottom, left] = [14, 24, 34]
  const highest = Math.max(line * 1.25, ...bars.map(({ value }) => value), 1)
  const step = Math.max(1, niceStep(highest))
  const y = (value: number) => top + (1 - Math.max(value, 0) / highest) * (height - top - bottom)
  const slot = (WIDTH - left) / Math.max(bars.length, 1)
  const barWidth = Math.min(slot - 2, 34)
  return (
    <div className={styles.chart}>
      <svg className={styles.svg} viewBox={`0 0 ${WIDTH} ${height}`}>
        {Array.from({ length: Math.floor(highest / step) + 1 }, (_, index) => index * step).map((value) => (
          <g key={value}>
            <line className={styles.grid} x1={left} x2={WIDTH} y1={y(value)} y2={y(value)} />
            <text x={left - 6} y={y(value) + 4} textAnchor="end">{value}</text>
          </g>
        ))}
        {bars.map((bar, index) => {
          const x = left + index * slot + (slot - barWidth) / 2
          const barTop = Math.min(y(bar.value), y(0) - 2)
          const reached = bar.value >= line
          return (
            <g key={bar.key}>
              <rect className={reached ? styles.reached : styles.short} x={x + (reached ? 0 : 0.8)} y={barTop} width={barWidth - (reached ? 0 : 1.6)} height={y(0) - barTop} rx="3" />
              {(bars.length <= 14 || index % 2 === 0) && <text x={x + barWidth / 2} y={height - 7} textAnchor="middle">{bar.label}</text>}
              <rect className={styles.target} x={left + index * slot} y={top} width={slot} height={height - top - bottom} {...listen(bar.description)} />
            </g>
          )
        })}
        <line className={styles.threshold} x1={left} x2={WIDTH} y1={y(line)} y2={y(line)} pointerEvents="none" />
      </svg>
      {readout}
      <p className={styles.legend}><span><i className={styles.swatch} /> Reached {line}+</span><span><i className={styles.swatchShort} /> Fell short</span></p>
    </div>
  )
}

export interface LinePoint { key: string; label: string; value: number; description: string }

export function LineChart({ points, format, resting }: { points: LinePoint[]; format: (value: number) => string; resting: string }) {
  const { readout, listen } = useReadout(resting)
  const height = 200
  const [top, bottom, left] = [12, 24, 52]
  const values = points.map(({ value }) => value)
  const low = Math.min(0, ...values)
  const high = Math.max(...values, low + 1)
  const step = niceStep(high - low)
  const x = (index: number) => left + 10 + (points.length === 1 ? 0.5 : index / (points.length - 1)) * (WIDTH - left - 24)
  const y = (value: number) => top + (1 - (value - low) / (high - low)) * (height - top - bottom)
  const firstTick = Math.ceil(low / step) * step
  const labelEvery = Math.ceil(points.length / 9)
  return (
    <div className={styles.chart}>
      <svg className={styles.svg} viewBox={`0 0 ${WIDTH} ${height}`}>
        {Array.from({ length: Math.floor((high - firstTick) / step) + 1 }, (_, index) => firstTick + index * step).map((value) => (
          <g key={value}>
            <line className={styles.grid} x1={left} x2={WIDTH} y1={y(value)} y2={y(value)} />
            <text x={left - 6} y={y(value) + 4} textAnchor="end">{format(value)}</text>
          </g>
        ))}
        <polyline className={styles.line} points={points.map(({ value }, index) => `${x(index)},${y(value)}`).join(' ')} />
        {points.map((point, index) => (
          <g key={point.key}>
            <circle className={styles.dot} cx={x(index)} cy={y(point.value)} r="4.5" />
            {index % labelEvery === 0 && <text x={x(index)} y={height - 6} textAnchor="middle">{point.label}</text>}
            <circle className={styles.target} cx={x(index)} cy={y(point.value)} r="14" {...listen(point.description)} />
          </g>
        ))}
      </svg>
      {readout}
    </div>
  )
}

/** Hit rate as a dot, the believable range as a band, and what we expected as a tick. */
export function RecordRanges({ rows, limit }: { rows: RecordRow[]; limit?: number }) {
  const [showAll, setShowAll] = useState(false)
  const shown = limit && !showAll ? rows.slice(0, limit) : rows
  return (
    <div className={styles.chart}>
      <ul className={styles.ranges}>
        {shown.map((row) => (
          <li key={row.label} className={styles.range} title={`${row.label}: ${row.hits} of ${row.picks} hit. Expected ${formatPercent(row.expected)}. True rate probably ${formatPercent(row.low)} to ${formatPercent(row.high)}.`}>
            <span className={styles.rangeName}>{row.label}</span>
            <span className={styles.track} aria-hidden="true">
              <i className={styles.span} style={{ left: `${row.low * 100}%`, width: `${(row.high - row.low) * 100}%` }} />
              {row.expected !== null && <i className={styles.tick} style={{ left: `${row.expected * 100}%` }} />}
              <i className={styles.mark} style={{ left: `${row.hitRate * 100}%` }} />
            </span>
            <span className={styles.rangeValue}><b>{formatPercent(row.hitRate)}</b> <small>{row.hits} of {row.picks}</small></span>
          </li>
        ))}
      </ul>
      <p className={styles.legend}>
        <span><i className={styles.swatchDot} /> Hit rate</span>
        <span><i className={styles.swatchRange} /> Likely range, given few picks</span>
        <span><i className={styles.swatchTick} /> Expected from estimates or odds</span>
      </p>
      {limit !== undefined && rows.length > limit && (
        <div><button type="button" className={ui.button} onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : `Show all ${rows.length}`}</button></div>
      )}
    </div>
  )
}

export interface HeatRow { key: string; label: string; cells: { key: string; value: number | null; text: string; title: string }[] }

/** Below zero is blue, above zero is orange, and the number is always printed. */
export function HeatTable({ columns, rows, corner, fullAt, onSort, sorted }: {
  columns: { key: string; label: string }[]; rows: HeatRow[]; corner: string; fullAt: number
  onSort?: (key: string) => void; sorted?: string
}) {
  const shade = (value: number | null): string => {
    if (value === null) return 'transparent'
    const strength = Math.round(Math.min(Math.abs(value) / fullAt, 1) * 62)
    return `color-mix(in oklab, ${value < 0 ? 'var(--below)' : 'var(--above)'} ${strength}%, var(--raised))`
  }
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- lets keyboards scroll it
    <div className={ui.scroll} tabIndex={0} role="region" aria-label={corner}>
      <table className={styles.heat}>
        <thead>
          <tr>
            <th scope="col">{corner}</th>
            {columns.map((column) => (
              <th key={column.key} scope="col" aria-sort={sorted === column.key ? 'descending' : undefined}>
                {onSort ? <button type="button" onClick={() => onSort(column.key)}>{column.label}{sorted === column.key ? ' ↓' : ''}</button> : column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">{row.label}</th>
              {row.cells.map((cell) => <td key={cell.key} title={cell.title} style={{ background: shade(cell.value) }}>{cell.text}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Multipliers as bars left (hurts) or right (helps) of centre. */
export function FactorBars({ factors }: { factors: { key: string; label: ReactNode; value: number }[] }) {
  const widest = Math.max(0.15, ...factors.map(({ value }) => Math.abs(value - 1)))
  return (
    <ul className={styles.bars}>
      {factors.map(({ key, label, value }) => {
        const width = (Math.abs(value - 1) / widest) * 50
        return (
          <li key={key} className={styles.bar}>
            <span>{label}</span>
            <span className={styles.barTrack} aria-hidden="true">
              <i className={styles.barFill} style={{ width: `${width}%`, left: value < 1 ? `${50 - width}%` : '50%', background: value < 1 ? 'var(--below)' : 'var(--above)', borderRadius: value < 1 ? '4px 0 0 4px' : '0 4px 4px 0' }} />
              <i className={styles.barMiddle} />
            </span>
            <output>{Math.abs(value - 1) < 0.005 ? 'none' : `${value > 1 ? '+' : ''}${Math.round((value - 1) * 100)}%`}</output>
          </li>
        )
      })}
    </ul>
  )
}

export function CalibrationChart({ points }: { points: { chance: number; happened: number; count: number }[] }) {
  const { readout, listen } = useReadout('Hover a dot for the numbers.')
  const size = 300
  const at = (value: number) => 38 + value * (size - 50)
  const up = (value: number) => size - 32 - value * (size - 46)
  return (
    <div className={styles.chart} style={{ maxWidth: 420 }}>
      <svg className={styles.svg} viewBox={`0 0 ${size} ${size}`}>
        {[0, 0.25, 0.5, 0.75, 1].map((value) => (
          <g key={value}>
            <line className={styles.grid} x1={at(0)} x2={at(1)} y1={up(value)} y2={up(value)} />
            <text x={at(0) - 6} y={up(value) + 4} textAnchor="end">{value * 100}%</text>
            <text x={at(value)} y={size - 15} textAnchor="middle">{value * 100}%</text>
          </g>
        ))}
        <text x={at(0.5)} y={size - 1} textAnchor="middle">What we said</text>
        <line className={styles.ideal} x1={at(0)} y1={up(0)} x2={at(1)} y2={up(1)} />
        {points.map((point) => (
          <g key={point.chance}>
            <circle className={styles.dot} cx={at(point.chance)} cy={up(point.happened)} r="5" />
            <circle className={styles.target} cx={at(point.chance)} cy={up(point.happened)} r="13" {...listen(`Said ${formatPercent(point.chance)}, happened ${formatPercent(point.happened)}, over ${point.count.toLocaleString('en-US')} checks`)} />
          </g>
        ))}
      </svg>
      {readout}
      <p className={styles.legend}><span><i className={styles.swatchDot} /> What happened</span><span>Dashed line: perfect</span></p>
    </div>
  )
}
