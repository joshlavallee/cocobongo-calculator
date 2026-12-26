import { describe, expect, it } from 'vitest'
import { watchOpensAt } from './watchTimes.ts'

const at = (time: string) => Date.parse(`2026-12-${time}:00Z`)
const game = (time: string, completed = false) => ({ kickoff: `2026-12-${time}Z`, completed })
/** Whether tickets are being looked for at that time. */
const isOpen = (games: ReturnType<typeof game>[], time: string) => { const opensAt = watchOpensAt(games, at(time)); return opensAt !== null && opensAt <= at(time) }

describe('when to look for tickets', () => {
  it('opens an hour before kickoff, on any day', () => {
    expect([isOpen([game('24T01:15')], '24T00:14'), isOpen([game('24T01:15')], '24T00:15')]).toEqual([false, true])
  })
  it('stays open until the last game ends, overtime included', () => {
    const sunday = (lateIsOver: boolean) => [game('27T18:00', true), game('27T21:25', lateIsOver)]
    expect([isOpen(sunday(false), '28T01:30'), isOpen(sunday(true), '28T01:30')]).toEqual([true, false])
  })
  it('closes between games that are far apart, and says when it opens again', () => {
    const games = [game('26T21:30', true), game('27T18:00')]
    expect(isOpen(games, '27T10:00')).toBe(false)
    expect(watchOpensAt(games, at('27T10:00'))).toBe(at('27T17:00'))
  })
  it('gives up on a postponed game and rests when none are left', () => {
    expect(isOpen([game('27T18:00')], '28T00:01')).toBe(false)
    expect(watchOpensAt([game('27T18:00', true)], at('28T12:00'))).toBeNull()
  })
})
