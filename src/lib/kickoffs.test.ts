import { describe, expect, it } from 'vitest'
import type { Game } from '../types.ts'
import { groupByDay, groupByKickoff, startsOpen } from './kickoffs.ts'

describe('grouping by kickoff', () => {
  it('puts games with the same kickoff together, earliest first, and keeps their order', () => {
    const games = [['a', '2026-12-27T21:05Z'], ['b', '2026-12-27T18:00Z'], ['c', '2026-12-27T18:00:00.000Z'], ['d', null], ['e', '2026-12-27T21:25Z']] as const
    expect(groupByKickoff(games, ([, kickoff]) => kickoff).map(({ items }) => items.map(([id]) => id).join(''))).toEqual(['bc', 'a', 'e', 'd'])
  })
})

describe('which days start open', () => {
  const day = (date: string, count: number, state: Game['state']) => Array.from({ length: count }, (_, index) => ({ id: `${date}-${index}`, kickoff: `2026-12-${date}T18:00Z`, state }) as Game)
  const open = (...games: Game[][]) => { const days = groupByDay(games.flat()); return days.map((_, index) => startsOpen(days, index)) }
  it('opens the next day up and any big day ahead', () => {
    expect(open(day('24', 1, 'post'), day('26', 2, 'pre'), day('27', 9, 'pre'), day('28', 1, 'pre'))).toEqual([false, true, true, false])
    expect(open(day('27', 9, 'post'), day('28', 1, 'pre'))).toEqual([false, true])
  })
  it('opens every day of a week that is over', () => {
    expect(open(day('24', 1, 'post'), day('27', 9, 'post'))).toEqual([true, true])
  })
})
