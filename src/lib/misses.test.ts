import { describe, expect, it } from 'vitest'
import { leg } from '../test/fixtures.ts'
import type { Evidence } from './bums.ts'
import type { Exit } from './exits.ts'
import type { KeyPlay } from './keyPlays.ts'
import { missExplanation, missReason } from './misses.ts'

const play = (changes: Partial<KeyPlay>): KeyPlay => ({ kind: 'defended', endZone: true, yards: 5, by: null, ...changes })
const evidence = (plays: KeyPlay[], reasons: string[] = []) => new Map<string, Evidence>([['leg-1', { reasons, plays, isCharted: true }]])
const none = { exits: new Map<string, Exit>(), evidence: new Map<string, Evidence>(), waiting: new Set<string>() }
const missed = (changes = {}) => leg({ result: 'miss', actual: 0, ...changes })

describe('why a pick missed', () => {
  it('puts an injury first', () => {
    const exits = new Map<string, Exit>([['leg-1', { isNoted: true, quarter: 1, clock: '9:00', injury: 'Knee', snaps: 0.2 }]])
    expect(missReason(missed(), { ...none, exits, evidence: evidence([play({})]) })).toBe('hurt')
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
  it('never blames an injury or drops for a missed under', () => {
    const under = (actual: number) => missed({ market: 'recYds', line: 60, isUnder: true, actual })
    const exits = new Map<string, Exit>([['leg-1', { isNoted: true, quarter: 3, clock: '9:00', injury: 'Knee', snaps: 0.6 }]])
    expect([under(63), under(120)].map((pick) => missReason(pick, { ...none, exits }))).toEqual(['close', 'passed'])
    expect(missExplanation(under(63), 'close')).toContain('Finished with 63, and it had to stay under 59.5.')
  })
  it('waits for the plays only on touchdowns, where a chance could still turn up', () => {
    const waiting = new Set(['leg-1'])
    expect(missReason(missed(), { ...none, waiting })).toBe('waiting')
    expect(missReason(missed({ market: 'recYds', line: 50, actual: 45 }), { ...none, waiting })).toBe('close')
    expect(missReason(missed({ market: 'rec', line: 8, actual: 6 }), { ...none, waiting })).toBe('quiet')
  })
  it("explains itself with the pick's own numbers", () => {
    expect(missExplanation(missed({ market: 'rushRecYds', line: 80, actual: 36, modelProbability: 0.49 }), 'quiet')).toEqual([
      'A fair pick that never got going.', 'Finished with 36 of the 80 rushing & receiving yards needed.', 'We gave this a 49% chance before the game.',
    ])
  })
})
