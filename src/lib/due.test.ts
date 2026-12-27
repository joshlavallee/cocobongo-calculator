import { describe, expect, it } from 'vitest'
import { dueFor } from './due.ts'
import type { StatLine } from './model/markets.ts'
import type { GameLog } from './model/projection.ts'

const empty: StatLine = { pa: 0, pc: 0, py: 0, pt: 0, ra: 0, ry: 0, rt: 0, tg: 0, rc: 0, cy: 0, ct: 0, ay: 0, lc: 0, lr: 0 }
const games = (yards: number[], change: (index: number) => Partial<StatLine> = () => ({})): GameLog[] =>
  yards.map((cy, index) => ({ season: 2026, week: index + 1, team: 'AAA', opponent: 'BBB', home: true, line: { ...empty, cy, tg: 7, ...change(index) } }))
const spot = { defence: 1.1, backupQb: false }
const slump = [40, 45, 38, 50, 42, 41, 20, 11, 25]

describe('due', () => {
  it('spots a steady player who has gone quiet', () => {
    expect(dueFor(games(slump), 2026, 'recYds', spot)).toMatchObject({ line: 33, reached: 6, cold: [{ week: 7, value: 20 }, { week: 8, value: 11 }, { week: 9, value: 25 }] })
  })
  it('leaves out one good game, unsteady players and short histories', () => {
    expect(dueFor(games([...slump.slice(0, 8), 60]), 2026, 'recYds', spot)).toBeNull()
    expect(dueFor(games([90, 10, 80, 5, 70, 12, 20, 11, 9]), 2026, 'recYds', spot)).toBeNull()
    expect(dueFor(games(slump.slice(1)), 2026, 'recYds', spot)).toBeNull()
  })
  it('leaves out a lost role, a tough defence and a backup quarterback', () => {
    expect(dueFor(games(slump, (index) => ({ tg: index < 6 ? 8 : 3 })), 2026, 'recYds', spot)).toBeNull()
    expect(dueFor(games(slump), 2026, 'recYds', { ...spot, defence: 0.9 })).toBeNull()
    expect(dueFor(games(slump), 2026, 'recYds', { ...spot, backupQb: true })).toBeNull()
  })
  it('counts scoring in half the games as steady for touchdowns', () => {
    const scored = (weeks: number[]) => games(slump, (index) => ({ ct: weeks.includes(index) ? 1 : 0 }))
    expect(dueFor(scored([0, 2, 5]), 2026, 'td', spot)).toMatchObject({ line: 1, reached: 3 })
    expect(dueFor(scored([0, 2]), 2026, 'td', spot)).toBeNull()
  })
})
