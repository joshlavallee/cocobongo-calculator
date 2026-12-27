import { describe, expect, it } from 'vitest'
import { parseInactives } from '../api/espn.ts'
import { leg, ticket } from '../test/fixtures.ts'
import type { Leg } from '../types.ts'
import { alertsFor } from './alerts.ts'
import { eventsToConfirm, lastPick, shortStatus, type LivePick } from './tickets.ts'

const KICKOFF = '2026-12-27T18:00Z'
const NOW = Date.parse('2026-12-27T20:00Z')
const pick = (id: string, changes: Partial<Leg> = {}) => leg({ id, kickoff: KICKOFF, ...changes })
const hit = (id: string) => pick(id, { result: 'hit' })
const nobodyLive = () => null
const live = (states: Record<string, Partial<LivePick>>) => ({ id }: Leg): LivePick | null => (states[id] ? { actual: 0, reached: false, isLost: false, statusText: '', ...states[id] } : null)
const kinds = (legs: Leg[], liveOf: (leg: Leg) => LivePick | null = nobodyLive, out: string[] = [], now = NOW) => alertsFor(ticket({ legs }), liveOf, new Set(out), now).map(({ kind }) => kind)

describe('ticket alerts', () => {
  it('speaks up at one pick away, and not before', () => {
    expect(kinds([hit('a'), pick('b'), pick('c')])).toEqual([])
    expect(kinds([hit('a'), hit('b'), pick('c')])).toEqual(['close'])
    expect(kinds([hit('a'), pick('b'), pick('c')], live({ b: { reached: true } }))).toEqual(['close'])
    expect(kinds([hit('a'), pick('b', { result: 'void' })])).toEqual(['won'])
  })
  it('waits for the final whistle on yards, but not on touchdowns', () => {
    const reached = live({ b: { reached: true } })
    expect(kinds([hit('a'), pick('b')], reached)).toEqual(['won'])
    expect(kinds([hit('a'), pick('b', { market: 'recYds', line: 40 })], reached)).toEqual([])
    expect(kinds([hit('a'), hit('b')])).toEqual(['won'])
  })
  it('announces the miss that killed a ticket, once it is fresh', () => {
    expect(kinds([pick('a', { result: 'miss' }), pick('b')])).toEqual(['lost'])
    expect(kinds([pick('a', { result: 'miss', kickoff: '2026-12-25T18:00Z' }), pick('b', { result: 'miss' })])).toEqual([])
    expect(kinds([pick('a', { market: 'rec', isUnder: true, line: 3 }), pick('b')], live({ a: { isLost: true } }))).toEqual(['lost'])
  })
  it('warns about a player who was ruled out', () => {
    const later = [pick('a', { kickoff: '2026-12-27T21:05Z', eventId: '7' }), pick('b', { kickoff: '2026-12-28T01:20Z', eventId: '8' })]
    expect(eventsToConfirm([ticket({ legs: later })], NOW)).toEqual(['7'])
    expect(kinds(later, nobodyLive, ['a'])).toEqual(['out'])
    expect(parseInactives([{ entries: [{ playerId: 1, valid: false, didNotPlay: true }, { playerId: 2, valid: true, didNotPlay: false }] }])).toEqual(new Set(['1']))
  })
  it('puts a live ticket in a few words', () => {
    const three = [pick('a'), pick('b'), pick('c')]
    const before = Date.parse('2026-12-27T17:00Z')
    expect(shortStatus(three, nobodyLive, before)).toBe('Placed')
    expect(shortStatus(three, live({ a: {} }), NOW)).toBe('In progress')
    expect(shortStatus(three, live({ a: { reached: true } }), NOW)).toBe('1/3 hit')
    expect(lastPick(three, live({ a: { reached: true }, b: { reached: true } }))?.id).toBe('c')
  })
})
