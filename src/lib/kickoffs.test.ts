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
  const game = (date: string, state: Game['state']) => ({ id: date, kickoff: `2026-12-${date}T18:00Z`, state }) as Game
  const open = (now: string, ...games: Game[]) => groupByDay(games).map((day) => startsOpen(day, Date.parse(now)))
  it('opens only today, before and after its games', () => {
    expect(open('2026-12-26T16:00Z', game('24', 'post'), game('26', 'pre'), game('27', 'pre'))).toEqual([false, true, false])
    expect(open('2026-12-26T23:00Z', game('24', 'post'), game('26', 'post'), game('27', 'pre'))).toEqual([false, true, false])
  })
  it('opens nothing on a day without games, unless one is still being played', () => {
    expect(open('2026-12-29T18:00Z', game('27', 'post'), game('28', 'post'))).toEqual([false, false])
    expect(open('2026-12-28T18:00Z', game('27', 'in'))).toEqual([true])
  })
})
