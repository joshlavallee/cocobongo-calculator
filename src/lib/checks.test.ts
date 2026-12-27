import { describe, expect, it } from 'vitest'
import { latestCheck, nextCheck, parseCheck, triggerOf, type Check } from './checks.ts'

const at = (time: string) => Date.parse(`2026-12-${time}:00Z`)
const check = (time: string, trigger: Check['trigger'] = 'auto'): Check => ({ at: `2026-12-${time}:00Z`, trigger })
const next = (games: Parameters<typeof nextCheck>[0], last: Check | null, now: string) => {
  const { at: time, isLate } = nextCheck(games, last, at(now))
  return [new Date(time).toISOString().slice(8, 16), isLate]
}

describe('checks for new tickets', () => {
  const sunday = [{ kickoff: '2026-12-27T18:00Z', completed: false }]
  it('knows a scheduled run from one someone started', () => {
    expect([triggerOf('schedule', 'someone'), triggerOf('workflow_dispatch', 'github-actions[bot]'), triggerOf('workflow_dispatch', 'someone'), triggerOf('push', 'someone'), triggerOf(undefined, undefined)])
      .toEqual(['auto', 'auto', 'manual', 'update', 'manual'])
  })
  it('shows the newest check and ignores anything unreadable', () => {
    expect(latestCheck([check('27T15:00'), null, check('27T15:55', 'update')])).toEqual(check('27T15:55', 'update'))
    expect([parseCheck(null), parseCheck({ at: 'soon', trigger: 'auto' }), parseCheck({ at: '2026-12-27T15:00:00Z', trigger: 'other' })]).toEqual([null, null, null])
  })
  it('looks every 10 minutes around games, and says when one is late', () => {
    expect(next(sunday, check('27T17:20'), '27T17:22')).toEqual(['27T17:30', false])
    expect(next(sunday, check('27T17:20'), '27T17:45')).toEqual(['27T17:30', true])
    expect(next(sunday, check('27T13:00'), '27T17:03')).toEqual(['27T17:00', false])
  })
  it('otherwise waits for the next game, the Sunday call or the morning update, whichever is first', () => {
    expect(next(sunday, check('27T15:55'), '27T16:00')).toEqual(['27T17:00', false])
    expect(next(sunday, null, '27T13:30')).toEqual(['27T15:00', false])
    expect(next([], check('29T13:00'), '29T14:00')).toEqual(['30T13:00', false])
  })
  it('skips the mornings outside the season', () => {
    expect(new Date(nextCheck([], null, Date.parse('2027-06-01T14:00:00Z')).at).toISOString().slice(0, 10)).toBe('2027-06-06')
  })
})
