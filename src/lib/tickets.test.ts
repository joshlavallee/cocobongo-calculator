import { parseWhoPlayed } from '../api/espn.ts'
import { describe, expect, it } from 'vitest'
import { leg, ticket } from '../test/fixtures.ts'
import type { GameResult } from '../types.ts'
import type { Exit } from './exits.ts'
import { breakdown, settledLegs } from './insights.ts'
import { emptyLine } from './model/markets.ts'
import { combineOdds, decimalToAmerican, parseAmericanOdds } from './odds.ts'
import { eventsToGrade, eventsToReview, gamesInPlay, gradeLeg, keepResults, livePick, personalPayout, progressOf, refundEarlyExits, settleByRoster, ticketPayout, ticketResult } from './tickets.ts'

const game = (changes: Partial<GameResult> = {}): GameResult => ({
  eventId: '100',
  completed: true, state: 'post', statusText: 'Final',
  touchdownsByPlayerId: {},
  statsByPlayerId: {},
  sacksByPlayerId: {},
  totalPoints: null,
  playerNames: { '1': 'Test Back' },
  touchdownDescriptions: [],
  scoring: [],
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
  it('uses the payout on the slip', () => {
    expect(ticketPayout(ticket({ payout: 500 }))).toBe(500)
    expect(ticketPayout(ticket())).toBeNull()
  })
  it('takes a refunded pick out of the payout, when the other prices are known', () => {
    const refunded = leg({ id: 'leg-2', odds: 300, result: 'void' })
    expect(ticketPayout(ticket({ legs: [leg({ result: 'hit' }), refunded], payout: 500 }))).toBeCloseTo(120)
    expect(ticketPayout(ticket({ legs: [leg({ odds: null }), refunded], payout: 500 }))).toBeNull()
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
    const stats = { pa: 0, pc: 0, py: 0, pt: 0, ra: 14, ry: 61, rt: 0, tg: 3, rc: 2, cy: 18, ct: 0, ay: 0, lc: 0, lr: 0 }
    const played = game({ statsByPlayerId: { '1': stats } })
    expect(gradeLeg(leg({ market: 'rushYds', line: 60 }), played)).toMatchObject({ result: 'hit', actual: 61 })
    expect(gradeLeg(leg({ market: 'rushRecYds', line: 80 }), played)).toMatchObject({ result: 'miss', actual: 79 })
    expect(gradeLeg(leg({ market: 'rec', line: 3 }), game())).toMatchObject({ result: 'pending', needsReview: true })
  })
  it('wins an under by staying below the line, and never before the game ends', () => {
    const at = (ry: number, changes = {}) => game({ statsByPlayerId: { '1': { ...emptyLine(), ry, lr: 9 } }, ...changes })
    const under = leg({ market: 'rushYds', line: 60, isUnder: true })
    expect([at(59), at(60)].map((played) => gradeLeg(under, played).result)).toEqual(['hit', 'miss'])
    expect(gradeLeg(leg({ market: 'longRush', line: 10 }), at(59))).toMatchObject({ result: 'miss', actual: 9 })
    expect(gradeLeg(leg({ line: 1, isUnder: true }), game()).result).toBe('hit')
    const playing = { completed: false, state: 'in' } as const
    expect(livePick(under, [at(20, playing)])).toMatchObject({ reached: false, isLost: false })
    expect(livePick(under, [at(60, playing)])).toMatchObject({ reached: false, isLost: true })
    expect(progressOf([under], (pick) => livePick(pick, [at(60, playing)]), 0)).toMatchObject({ hits: 0, playing: 0, missed: 1 })
  })
  it('settles an under on someone who played without a stat, or left hurt early', () => {
    const quiet = ticket({ legs: [leg({ market: 'rec', line: 3, isUnder: true, needsReview: true })] })
    expect(settleByRoster(quiet, new Map([['100', new Map([['1', true]])]])).legs[0]).toMatchObject({ result: 'hit', actual: 0 })
    const exit: Exit = { isNoted: true, quarter: 1, clock: '9:00', injury: 'Knee', snaps: 0.2 }
    const settled = (result: 'hit' | 'miss') => refundEarlyExits(ticket({ legs: [leg({ market: 'rec', line: 3, isUnder: true, result, resultSource: 'auto' })] }), () => exit).legs[0]!.result
    expect([settled('hit'), settled('miss')]).toEqual(['void', 'miss'])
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

describe('games in play', () => {
  const [first, second] = ['100', '200'].map((eventId) => game({ eventId, completed: false, state: 'in', statusText: '8:22 - 3rd' })) as [GameResult, GameResult]
  it("keeps a game that couldn't be checked this time", () => {
    const newer = { ...first, statusText: '7:10 - 3rd' }
    expect(gamesInPlay([newer], [first, second])).toEqual([newer, second])
  })
  it('drops a game that ended', () => {
    expect(gamesInPlay([game()], [first, second])).toEqual([second])
  })
})

describe('hit rates', () => {
  it('groups settled picks and leaves pending ones out', () => {
    const tickets = [ticket({ legs: [leg({ result: 'hit' }), leg({ result: 'miss', odds: 700 }), leg({ result: 'miss', odds: -150 }), leg()] })]
    const rows = breakdown(settledLegs(tickets, undefined), 'odds').map(({ label, hits, picks }) => [label, hits, picks])
    expect(rows).toEqual([['+150 to +299', 1, 1], ['+600 and longer', 0, 1], ['-299 to -150', 0, 1]])
  })
})

describe("the payout on someone's own ticket", () => {
  it('leaves the payout out when a boosted ticket has a refund', () => {
    expect(personalPayout({ legs: [leg({ odds: 200, result: 'hit' }), leg({ odds: 100, result: 'void' })], payout: 60, boost: 50 })).toBeNull()
  })
  it('takes a refunded pick out without knowing the stake', () => {
    // $10 at 3.00 and 2.00 pays $60, and $30 once the second is refunded.
    const legs = (result: 'void' | 'hit') => [leg({ odds: 200, result: 'hit' }), leg({ odds: 100, result })]
    expect(personalPayout({ legs: legs('hit'), payout: 60 })).toBe(60)
    expect(personalPayout({ legs: legs('void'), payout: 60 })).toBeCloseTo(30)
    expect(personalPayout({ legs: [leg({ result: 'hit' }), leg({ odds: null, result: 'void' })], payout: 60 })).toBeNull()
  })
})

describe('players without a stat', () => {
  const unsure = leg({ eventId: '100', playerId: '1', needsReview: true })
  const played = (valid: boolean, didNotPlay: boolean) => new Map([['100', parseWhoPlayed([{ entries: [{ playerId: 1, valid, didNotPlay }, { playerId: 2, valid: true, didNotPlay: false }] }])]])
  const settled = (...from: Parameters<typeof played>) => settleByRoster(ticket({ legs: [unsure] }), played(...from)).legs[0]
  it('counts anyone who got on the field, and refunds anyone who did not', () => {
    expect(eventsToReview([ticket({ legs: [unsure, leg()] })])).toEqual(['100'])
    expect(settled(true, false)).toMatchObject({ result: 'miss', actual: 0, needsReview: false })
    expect(settled(false, true)).toMatchObject({ result: 'void', needsReview: false })
    expect(settled(false, false)).toMatchObject({ result: 'void', needsReview: false })
  })
  it('stays unsure while the rosters are empty', () => {
    expect(parseWhoPlayed([{ entries: [{ playerId: 1, valid: false }] }]).size).toBe(0)
    expect(settleByRoster(ticket({ legs: [unsure] }), new Map()).legs[0]).toEqual(unsure)
  })
  it('refunds a miss by someone hurt and gone before halftime, and nothing else', () => {
    const exit = { isNoted: true, quarter: 2, clock: '4:00', injury: 'Knee', snaps: 0.3 }
    const after = (changes: Partial<typeof exit>, result: 'miss' | 'hit' = 'miss') =>
      refundEarlyExits(ticket({ legs: [leg({ playerId: '1', result, resultSource: 'auto', actual: 0 })] }), () => ({ ...exit, ...changes })).legs[0]!.result
    expect([after({}), after({ quarter: 3 }), after({ isNoted: false }), after({ snaps: 0.9 }), after({}, 'hit')]).toEqual(['void', 'miss', 'miss', 'miss', 'hit'])
  })
})

describe('a newer copy of the tickets', () => {
  it('keeps results the page already worked out, unless the pick changed', () => {
    const shown = [ticket({ legs: [leg({ result: 'hit', actual: 80, resultSource: 'auto' })] })]
    const after = (changes: Parameters<typeof leg>[0]) => keepResults([ticket({ legs: [leg({ result: 'pending', actual: null, resultSource: null, ...changes })] })], shown)[0]!.legs[0]!.result
    expect([after({}), after({ line: 99 }), after({ id: 'other' }), after({ eventId: 'moved' }), after({ result: 'void' })]).toEqual(['hit', 'pending', 'pending', 'pending', 'void'])
  })

  it('counts live hits, and tells picks being played from ones yet to start', () => {
    const now = Date.parse('2026-12-27T19:00Z')
    const pending = { result: 'pending', actual: null, resultSource: null, kickoff: '2026-12-27T18:00Z' } as const
    const legs = [leg({ id: 'settled', result: 'hit' }), leg({ ...pending, id: 'there' }), leg({ ...pending, id: 'playing' }), leg({ ...pending, id: 'unseen' }), leg({ ...pending, id: 'later', kickoff: '2026-12-27T21:05Z' }), leg({ id: 'missed', result: 'miss' })]
    const liveOf = ({ id }: { id: string }) => (id === 'there' || id === 'playing' ? { actual: 0, reached: id === 'there', isLost: false, statusText: '2:00 - 2nd' } : null)
    expect(progressOf(legs, liveOf, now)).toEqual({ hits: 2, playing: 2, missed: 1, notStarted: 1, refunded: 0 })
  })
})
