import type { ReactNode } from 'react'
import { BumBadge, VerdictTable } from '../components/Bums.tsx'
import bumStyles from '../components/Bums.module.css'
import { DueReason } from '../components/Due.tsx'
import { CalibrationChart, GameBars, HeatTable, LossBars, RecordRanges, SizeTable } from '../components/charts.tsx'
import { HeatGrid, HeatLegend } from '../components/HeatGrid.tsx'
import { EXAMPLE_PROPS } from '../lib/exampleProps.ts'
import { likelyRange, SAFE_CHANCE, type RecordRow } from '../lib/insights.ts'
import { LESSONS, type LessonId } from '../lib/lessons.ts'
import styles from './PlaybookPage.module.css'
import ui from '../ui.module.css'

/* Every number on this page is made up, except the counts in the table of what makes a bum, and picked so each chart shows the thing it teaches. */

const LINE = 60
const GAMES = [72, 41, 65, 88, 38, 61, 94, 55, 67, 73]

const EXAMPLE_DUE = { line: 40, reached: 6, cold: [{ week: 9, opponent: 'AAA', value: 22, excuses: ['tough defence'] }, { week: 10, opponent: 'BBB', value: 31, excuses: [] }, { week: 11, opponent: 'CCC', value: 18, excuses: ['different quarterback', 'strong wind'] }] }

const HEAT_COLUMNS = [20, 30, 40, 50, 60, 70, 80, 90, 100]

const signed = (change: number) => `${change > 0 ? '+' : ''}${Math.round(change * 100)}%`
const heatRow = (label: string, columns: { key: string; label: string }[], changes: (number | null)[]) => ({
  key: label, label,
  cells: columns.map(({ key, label: column }, index) => {
    const value = changes[index] ?? null
    return { key, value, text: value === null ? 'too few' : signed(value), title: `${label}, ${column}: ${value === null ? 'too few games' : signed(value)}` }
  }),
})
const DEFENCE_COLUMNS = [{ key: 'wr', label: 'WR rec yds' }, { key: 'te', label: 'TE rec yds' }, { key: 'rb', label: 'RB rush yds' }]
const EFFECT_COLUMNS = [{ key: 'pass', label: 'Pass yds' }, { key: 'wr', label: 'WR rec yds' }, { key: 'rb', label: 'RB rush yds' }]

const record = (label: string, hits: number, picks: number, expected: number): RecordRow => ({ label, hits, picks, hitRate: hits / picks, expected, ...likelyRange(hits, picks) })

const CALIBRATION = [
  { chance: 0.1, happened: 0.11, count: 900 }, { chance: 0.3, happened: 0.31, count: 1200 }, { chance: 0.5, happened: 0.49, count: 1100 },
  { chance: 0.7, happened: 0.6, count: 800 }, { chance: 0.9, happened: 0.91, count: 500 },
]

const WON = [6, 4, 2, 1, 1, 0, 0]
const SIZES = WON.map((won, index) => ({ picks: index + 1, atOurRate: 0.4 ** (index + 1), atSafeRate: SAFE_CHANCE ** (index + 1), tickets: 10, won }))

/** How to read each chart on the site, next to a working copy of it. */
export default function PlaybookPage({ section }: { section: string | undefined }) {
  return (
    <div className={ui.stack}>
      <div>
        <h2>Playbook</h2>
        <p className={ui.muted}>How to read the charts. The examples are working copies with made-up numbers, so hover or tap to try them.</p>
      </div>

      <PageHeading href="#/">This Week</PageHeading>
      <Lesson id="heat" isTarget={section === 'heat'}>
        <HeatGrid
          corner="Receiving yards" caption="Example: percent chance of reaching each line" columns={HEAT_COLUMNS}
          rows={EXAMPLE_PROPS.map((prop) => ({ prop, label: prop.player.name, detail: `averages ${prop.average.toFixed(0)}` }))}
        />
        <HeatLegend />
      </Lesson>
      <Lesson id="due" isTarget={section === 'due'}>
        <DueReason market="recYds" due={EXAMPLE_DUE} />
      </Lesson>

      <PageHeading href="#/research">Research</PageHeading>
      <Lesson id="reliable" isTarget={section === 'reliable'}>
        <GameBars
          line={LINE} resting="Reached 60+ in 7 of the last 10. Hover a bar for details."
          bars={GAMES.map((yards, index) => ({ key: String(index), label: `W${index + 1}`, value: yards, description: `Week ${index + 1}: ${yards} receiving yards` }))}
        />
      </Lesson>
      <Lesson id="defences" isTarget={section === 'defences'}>
        <HeatTable
          corner="Defence" fullAt={0.3} columns={DEFENCE_COLUMNS}
          rows={[heatRow('Team A', DEFENCE_COLUMNS, [0.24, -0.06, -0.18]), heatRow('Team B', DEFENCE_COLUMNS, [0.03, 0.19, 0.08]), heatRow('Team C', DEFENCE_COLUMNS, [-0.21, -0.12, 0.02])]}
        />
      </Lesson>
      <Lesson id="effects" isTarget={section === 'effects'}>
        <HeatTable
          corner="What happened" fullAt={0.25} columns={EFFECT_COLUMNS}
          rows={[heatRow('Strong wind', EFFECT_COLUMNS, [-0.12, -0.09, 0.03]), heatRow('Lead back out', EFFECT_COLUMNS, [0.01, 0.02, 0.22]), heatRow('Snow', EFFECT_COLUMNS, [-0.15, null, 0.06])]}
        />
      </Lesson>

      <PageHeading href="#/bums">Bums & Bans</PageHeading>
      <Lesson id="bums" isTarget={section === 'bums'} rules={<VerdictTable />}>
        <ul className={bumStyles.examples}>
          <li><b>Player A</b> <BumBadge status="bum" isOurs burnedUs /> our pick, and it cost us</li>
          <li><b>Player B</b> <BumBadge status="banned" isOurs burnedUs={false} /> our pick, in other games</li>
          <li><b>Player C</b> <BumBadge status="bum" isOurs={false} burnedUs={false} /> never picked</li>
          <li><b>Player D</b> <BumBadge status="banned" isOurs={false} burnedUs={false} /> never picked</li>
        </ul>
      </Lesson>

      <PageHeading href="#/stats">Insight</PageHeading>
      <Lesson id="ranges" isTarget={section === 'ranges'}>
        <RecordRanges rows={[record('Touchdowns', 12, 40, 0.32), record('Receptions', 14, 18, 0.6), record('Rushing yards', 3, 4, 0.58)]} />
      </Lesson>
      <Lesson id="sizes" isTarget={section === 'sizes'}>
        <SizeTable rate={0.4} usual={7} rows={SIZES} />
      </Lesson>
      <Lesson id="losses" isTarget={section === 'losses'}>
        <LossBars counts={[{ misses: 1, tickets: 1 }, { misses: 2, tickets: 2 }, { misses: 3, tickets: 3 }, { misses: 4, tickets: 6 }]} />
      </Lesson>

      <PageHeading href="#/model">Our Model</PageHeading>
      <Lesson id="trust" isTarget={section === 'trust'}>
        <CalibrationChart points={CALIBRATION} />
      </Lesson>
      <Lesson id="books" isTarget={section === 'books'}>
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- lets keyboards scroll it */}
        <div className={ui.scroll} tabIndex={0} role="region" aria-label="Example errors against sportsbook lines">
          <table>
            <thead><tr><th scope="col">Prop</th><th scope="col">Ours</th><th scope="col">Books</th><th scope="col">Blended</th><th scope="col">Lean</th></tr></thead>
            <tbody>
              <tr><th scope="row">Receiving yards</th><td>0.640</td><td>0.612</td><td>0.608</td><td>70%</td></tr>
              <tr><th scope="row">Rushing yards</th><td>0.598</td><td>0.601</td><td>0.590</td><td>40%</td></tr>
            </tbody>
          </table>
        </div>
      </Lesson>
    </div>
  )
}

function PageHeading({ href, children }: { href: string; children: string }) {
  return <div className={ui.between}><h3 className={styles.page}>On the {children} page</h3><a href={href}>Open {children}</a></div>
}

/** Runs once, when a link from another page asks for this lesson. */
const scrollToLesson = (section: HTMLElement | null) => section?.scrollIntoView()

function Lesson({ id, isTarget, rules, children }: { id: LessonId; isTarget: boolean; /** Real information, so it stays out of the example box. */ rules?: ReactNode; children: ReactNode }) {
  const { title, question, points, takeaway } = LESSONS[id]
  return (
    <section className={`${ui.card} ${styles.lesson}`} data-target={isTarget} ref={isTarget ? scrollToLesson : undefined}>
      <div>
        <h4>{title}</h4>
        <p className={ui.muted}>{question}</p>
      </div>
      <div className={ui.stack} style={{ alignContent: 'start' }}>
        <div className={styles.example}>
          <span className={styles.label}>Example</span>
          {children}
        </div>
        {rules}
      </div>
      <div className={styles.guide}>
        <h5>How to read it</h5>
        <ul>{points.map(([part, meaning]) => <li key={part}><b>{part}</b> {meaning}</li>)}</ul>
        <div className={styles.takeaway}><h5>What this one tells us</h5><p>{takeaway}</p></div>
      </div>
    </section>
  )
}
