import { describe, expect, it } from 'vitest'
import { leg, ticket } from '../test/fixtures.ts'
import type { GameResult } from '../types.ts'
import { bankroll, fundHistory, summarise } from './analytics.ts'
import { breakdown, settledLegs } from './insights.ts'
import { combineOdds, decimalToAmerican, expectedValue, parlayProbability, parseAmericanOdds, probabilityToAmerican } from './odds.ts'
import { eventsToGrade, gradeLeg, potentialPayout, ticketNet, ticketResult } from './tickets.ts'

const game = (changes: Partial<GameResult> = {}): GameResult => ({
  eventId: '100',
  completed: true,
  touchdownsByPlayerId: {},
  statsByPlayerId: {},
  sacksByPlayerId: {},
  totalPoints: null,
  playerNames: { '1': 'Test Back' },
  touchdownDescriptions: [],
  ...changes,
})

describe('odds', () => {
  it('reads what people type and rejects impossible odds', () => {
    expect(['350', '+350', ' -120 '].map(parseAmericanOdds)).toEqual([350, 350, -120])
    expect(['1.83', '2.5'].map(parseAmericanOdds)).toEqual([-120, 150])
    expect(['', '50', '+99', 'abc', '1.00', '--200'].map(parseAmericanOdds)).toEqual(Array(6).fill(null))
  })
  it('combines and converts', () => {
    expect(combineOdds([100, 200, -200])).toBeCloseTo(9)
    expect(decimalToAmerican(9)).toBe(800)
    expect(probabilityToAmerican(0.25)).toBe(300)
    expect(probabilityToAmerican(0.75)).toBe(-300)
  })
  it('gives no parlay chance when one leg has no estimate', () => {
    expect(parlayProbability([0.5, 0.4])).toBeCloseTo(0.2)
    expect(parlayProbability([0.5, null])).toBeNull()
  })
  it('has zero value at fair odds', () => {
    expect(expectedValue(0.25, 10, 40)).toBeCloseTo(0)
  })
})

describe('ticket results', () => {
  it('needs every leg, ignores voids, and refunds an all-void ticket', () => {
    const outcome = (...results: ReturnType<typeof leg>['result'][]) =>
      ticketResult(results.map((result) => ({ result })))
    expect(outcome('hit', 'hit')).toBe('win')
    expect(outcome('hit', 'pending')).toBe('pending')
    expect(outcome('miss', 'pending')).toBe('loss')
    expect(outcome('hit', 'void')).toBe('win')
    expect(outcome('void', 'void')).toBe('push')
  })
  it('has no payout until someone enters one', () => {
    const unpriced = ticket({ legs: [leg({ odds: null, result: 'hit' })] })
    expect(potentialPayout(unpriced)).toBeNull()
    expect(ticketNet(unpriced)).toBe(0)
    expect(potentialPayout({ ...unpriced, quotedPayout: 90 })).toBe(90)
  })
  it('drops a void leg from the payout, even with a quoted payout', () => {
    const legs = [leg({ result: 'hit' }), leg({ id: 'leg-2', odds: 300, result: 'void' })]
    expect(potentialPayout(ticket({ legs, quotedPayout: 500 }))).toBeCloseTo(30)
    expect(ticketNet(ticket({ legs }))).toBeCloseTo(20)
  })
})

describe('grading', () => {
  it('marks hits and misses from the box score', () => {
    expect(gradeLeg(leg(), game({ touchdownsByPlayerId: { '1': 2 } })).result).toBe('hit')
    expect(gradeLeg(leg(), game()).result).toBe('miss')
  })
  it('counts a touchdown that only appears in the play text, but not a passing touchdown', () => {
    const recovered = game({ touchdownDescriptions: ['Test Back 0 Yd Fumble Recovery (Kick)'] })
    const threw = game({ touchdownDescriptions: ['Someone Else 4 Yd pass from Test Back (Kick)'] })
    expect(gradeLeg(leg(), recovered).result).toBe('hit')
    expect(gradeLeg(leg(), threw).result).toBe('miss')
  })
  it('waits for the final whistle and flags players with no stats', () => {
    expect(gradeLeg(leg(), game({ completed: false })).result).toBe('pending')
    expect(gradeLeg(leg(), game({ playerNames: {} }))).toMatchObject({ result: 'pending', needsReview: true })
  })
  it('grades yardage lines and keeps the real number', () => {
    const stats = { pa: 0, pc: 0, py: 0, pt: 0, ra: 14, ry: 61, rt: 0, tg: 3, rc: 2, cy: 18, ct: 0 }
    const played = game({ statsByPlayerId: { '1': stats } })
    expect(gradeLeg(leg({ market: 'rushYds', line: 60 }), played)).toMatchObject({ result: 'hit', actual: 61 })
    expect(gradeLeg(leg({ market: 'rushRecYds', line: 80 }), played)).toMatchObject({ result: 'miss', actual: 79 })
    expect(gradeLeg(leg({ market: 'rec', line: 3 }), game())).toMatchObject({ result: 'pending', needsReview: true })
  })
  it('needs two scores for a 2+ touchdown leg', () => {
    expect(gradeLeg(leg({ line: 2 }), game({ touchdownsByPlayerId: { '1': 1 } })).result).toBe('miss')
    expect(gradeLeg(leg({ line: 2 }), game({ touchdownsByPlayerId: { '1': 2 } })).result).toBe('hit')
  })
  it('never overrides a manual result', () => {
    const manual = leg({ result: 'void', resultSource: 'manual' })
    expect(gradeLeg(manual, game({ touchdownsByPlayerId: { '1': 1 } }))).toBe(manual)
  })
  it('checks each started game once', () => {
    const legs = [leg(), leg({ id: 'b' }), leg({ id: 'c', eventId: '200', kickoff: '2027-01-01T18:00Z' })]
    expect(eventsToGrade([ticket({ legs })], Date.parse('2026-12-21T00:00Z'))).toEqual(['100'])
  })
})

describe('analytics', () => {
  const tickets = [
    ticket({ id: 'win', legs: [leg({ result: 'hit' })] }),
    ticket({ id: 'loss', legs: [leg({ result: 'miss', member: 'Andy', odds: 700 })] }),
    ticket({ id: 'open' }),
  ]
  it('leaves pending tickets out of profit', () => {
    expect(summarise(tickets)).toMatchObject({ wins: 1, losses: 1, pending: 1, wagered: 20, net: 10, roi: 0.5 })
  })
  it('groups settled legs', () => {
    const legs = settledLegs(tickets, undefined)
    expect(breakdown(legs, 'member').map((row) => [row.label, row.hits])).toEqual([['Josh', 1], ['Andy', 0]])
    expect(breakdown(legs, 'odds').map((row) => row.label)).toEqual(['+150 to +299', '+600 and longer'])
  })
  it('follows the pot through settled tickets', () => {
    expect(fundHistory(tickets, 100).map(({ balance }) => balance)).toEqual([120, 110])
  })
  it('sets pending stakes aside from the bankroll', () => {
    expect(bankroll(tickets, 100)).toEqual({ balance: 100, atRisk: 10, couldReturn: 30 })
  })
})
