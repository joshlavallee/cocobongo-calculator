import { describe, expect, it } from 'vitest'
import { groupByKickoff } from './kickoffs.ts'

describe('grouping by kickoff', () => {
  it('puts games with the same kickoff together, earliest first, and keeps their order', () => {
    const games = [['a', '2026-12-27T21:05Z'], ['b', '2026-12-27T18:00Z'], ['c', '2026-12-27T18:00:00.000Z'], ['d', null], ['e', '2026-12-27T21:25Z']] as const
    expect(groupByKickoff(games, ([, kickoff]) => kickoff).map(({ items }) => items.map(([id]) => id).join(''))).toEqual(['bc', 'a', 'e', 'd'])
  })
})
