import { describe, expect, it } from 'vitest'
import { leg } from '../test/fixtures.ts'
import type { Evidence } from './bums.ts'
import type { Exit } from './exits.ts'
import type { KeyPlay } from './keyPlays.ts'
import { missReason } from './misses.ts'

const play = (changes: Partial<KeyPlay>): KeyPlay => ({ kind: 'defended', endZone: true, yards: 5, by: null, ...changes })
const evidence = (plays: KeyPlay[], reasons: string[] = []) => new Map<string, Evidence>([['leg-1', { reasons, plays, isCharted: true }]])
const none = { exits: new Map<string, Exit>(), evidence: new Map<string, Evidence>() }
const missed = (changes = {}) => leg({ result: 'miss', actual: 0, ...changes })

describe('why a pick missed', () => {
  it('puts an injury first', () => {
    const exits = new Map<string, Exit>([['leg-1', { isNoted: true, quarter: 1, clock: '9:00', injury: 'Knee', snaps: 0.2 }]])
    expect(missReason(missed(), { exits, evidence: evidence([play({})]) })).toBe('hurt')
  })
  it('calls a chance at the goal line robbed, but not a drop somewhere else', () => {
    expect(missReason(missed(), { ...none, evidence: evidence([play({})]) })).toBe('robbed')
    expect(missReason(missed(), { ...none, evidence: evidence([play({ kind: 'drop', endZone: false })]) })).toBe('quiet')
  })
  it('needs drops to cover the gap on catches', () => {
    const catches = missed({ market: 'rec', line: 10, actual: 4 })
    const drops = [play({ kind: 'drop', endZone: false })]
    expect(missReason(catches, { ...none, evidence: evidence(drops, ['Caught 4']) })).toBe('robbed')
    expect(missReason(catches, { ...none, evidence: evidence(drops) })).toBe('quiet')
  })
  it('tells a near miss from a quiet game and a long shot', () => {
    expect(missReason(missed({ market: 'recYds', line: 50, actual: 40 }), none)).toBe('close')
    expect(missReason(missed({ market: 'recYds', line: 50, actual: 39 }), none)).toBe('quiet')
    expect(missReason(missed({ modelProbability: 0.2 }), none)).toBe('unlikely')
  })
})
