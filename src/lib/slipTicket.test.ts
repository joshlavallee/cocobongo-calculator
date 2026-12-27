import { describe, expect, it } from 'vitest'
import type { Game } from '../types.ts'
import type { NflData, PlayerHistory } from './model/nflFile.ts'
import { buildTicket, isSameTicket, parseNotes, planTicket, followMoves } from './slipTicket.ts'
import { parseTicket } from './validate.ts'

const line = { py: 0, pa: 0, cmp: 0, ptd: 0, ry: 85, ra: 20, rtd: 1, rec: 0, tg: 0, recy: 0, rectd: 0, otd: 0 }
const runner = (id: string, name: string, team: string, weeks: number[]) => ({
  id, name, team, position: 'RB', logs: weeks.map((week) => ({ season: 2026, week, team, opponent: 'CCC', home: true, roof: true, weather: null, line })),
}) as unknown as PlayerHistory
const data = { season: 2026, throughWeek: 15, players: [runner('1', 'Will Test', 'AAA', [13, 14, 15]), runner('2', 'Sam Other', 'BBB', [13, 14])] } as unknown as NflData
const game = (completed: boolean) => ({ id: '100', kickoff: '2026-12-20T18:00Z', completed, home: { abbreviation: 'BBB' }, away: { abbreviation: 'DDD' } }) as unknown as Game
const slip = (stake = '40.00') => `Will Test 60+ rushing yards 1.50\nSun Dec 20\nSam Other 60+ rushing yards 2.00\nStake $${stake}\nTo Return $120.00`
const plan = (text: string, name = 'photo', voided: string[] = []) => planTicket({ name, text, voided }, data)
const build = (planned: ReturnType<typeof plan>, games?: Game[]) => {
  if (typeof planned === 'string') throw new Error(planned)
  const built = buildTicket(planned, data, games)
  if (typeof built === 'string') throw new Error(built)
  return built
}

describe('tickets from the folder', () => {
  it('leaves Sunday picks pending when only Thursday has been played', () => {
    const { ticket, warnings } = build(plan(slip()), [game(false)])
    expect(ticket).toMatchObject({ season: 2026, week: 15, payout: 120 })
    expect(ticket.legs.map(({ result, needsReview, eventId }) => [result, needsReview, eventId])).toEqual([['hit', false, null], ['pending', false, '100']])
    expect(warnings).toEqual([])
  })
  it('flags a player without stats, and accepts a refund', () => {
    expect(build(plan(slip()), [game(true)]).ticket.legs[1]).toMatchObject({ result: 'pending', needsReview: true })
    const { ticket, warnings } = build(plan(slip(), 'photo', ['sam other']), [game(true)])
    expect(ticket.legs[1]).toMatchObject({ result: 'void', needsReview: false })
    expect(warnings).toEqual([])
  })
  it('skips personal parlays, undated slips and unknown players', () => {
    expect(plan(slip('5.00'))).toContain('personal')
    expect(plan('Will Test 60+ rushing yards')).toContain('no date')
    expect(plan('Will Test 60+ rushing yards', '2026 week 14')).toMatchObject({ week: 14, payout: null })
    const unknown = plan('Sun Dec 20\nNobody Known: 60+ Rush Yards 1.50\nRush Yards')
    expect(typeof unknown === 'string' ? unknown : buildTicket(unknown, data, undefined)).toContain('Nobody Known')
  })
  it('takes the $5 ticket everyone places after the turns run out, at the value of a $40 one', () => {
    const shared = (stake: string) => `Will Test 60+ rushing yards 1.50\nSun Jan 3\nSam Other 60+ rushing yards 2.00\nStake $${stake}\nTo Return $15.00`
    expect(plan(shared('5.00'))).toMatchObject({ season: 2026, week: 17, payout: 120, warnings: [] })
    expect(plan(shared('5.00').replace('Stake $5.00\n', ''))).toMatchObject({ week: 17, payout: 120, warnings: [expect.stringContaining('$5 is assumed')] })
    expect(plan(shared('40.00').replace('$15.00', '$120.00'))).toMatchObject({ payout: 120, warnings: [] })
    expect(plan(shared('5.00').replace('Sun Jan 3', 'Sun Dec 27'))).toContain('personal')
  })
  it("takes someone's own ticket at any stake, and never scales it", () => {
    const own = (text: string) => planTicket({ name: 'photo', text, voided: [] }, data, { isPersonal: true })
    expect(own(slip('5.00').replace('120.00', '15.00'))).toMatchObject({ stake: 5, payout: 15, warnings: [] })
    expect(own(slip('5.00').replace('Sun Dec 20', 'Sun Jan 3').replace('120.00', '15.00'))).toMatchObject({ week: 17, payout: 15 })
    expect(own(slip('5.00').replace('Stake $5.00\n', ''))).toMatchObject({ stake: null, payout: 120, warnings: [] })
  })
  it('reads a profit boost from the slip or a note, and expects the bigger payout', () => {
    // $40 at 3.00 wins $80, and $120 with half as much again.
    const boosted = slip().replace('$120.00', '$160.00')
    expect(plan(boosted)).toMatchObject({ boost: null, warnings: [expect.stringContaining('boost: 50%')] })
    for (const text of ['50% Profit Boost', 'Profit Boost 50%', 'Profit Boost\n50%']) expect(plan(`${boosted}\n${text}`)).toMatchObject({ boost: 50, payout: 160, warnings: [] })
    const noted = planTicket({ name: 'photo', ...parseNotes('boost: 50%'), text: boosted }, data)
    expect(noted).toMatchObject({ boost: 50, warnings: [] })
    expect(parseTicket(JSON.parse(JSON.stringify(build(noted, [game(false)]).ticket)))?.boost).toBe(50)
    expect(parseNotes('30% profit boost\nTicket week 17')).toEqual({ boost: 30, voided: [], text: 'Ticket week 17' })
    expect(parseNotes('should have used the 50% boost on this')).not.toHaveProperty('boost')
  })
  it('gives the same ticket every time, and the site can read it', () => {
    const first = build(plan(slip()), [game(false)]).ticket
    expect(build(plan(slip()), [game(false)]).ticket).toEqual(first)
    expect(parseTicket(JSON.parse(JSON.stringify(first)))).toEqual(first)
  })
  it('separates refunds from corrections in notes', () => {
    expect(parseNotes('void: Sam Other\n\nWill Test 60+ rushing yards')).toEqual({ voided: ['Sam Other'], text: 'Will Test 60+ rushing yards' })
  })
  it('spots a second picture of the same ticket', () => {
    const { ticket } = build(plan(slip()), [game(false)])
    expect(isSameTicket(ticket, { ...ticket, id: 'other', legs: ticket.legs.toReversed() })).toBe(true)
    expect(isSameTicket(ticket, { ...ticket, week: 14 })).toBe(false)
  })
})

describe('someone who changed teams', () => {
  const moved = { ...data, players: data.players.map((player) => (player.id === '2' ? { ...player, team: 'EEE' } : player)) } as NflData
  const newGame = (completed: boolean) => ({ id: '200', kickoff: '2026-12-27T18:00Z', completed, home: { abbreviation: 'EEE' }, away: { abbreviation: 'FFF' } }) as unknown as Game
  const leg = { id: 'a', playerId: '2', playerName: 'Sam Other', position: 'RB', teamAbbreviation: 'BBB', opponentAbbreviation: 'DDD', eventId: '100', kickoff: '2026-12-26T18:00Z', market: 'td', line: 1, actual: null, odds: 750, modelProbability: null, result: 'void', resultSource: 'auto', needsReview: false } as const
  const ticket = { id: 't', season: 2026, seasonType: 2 as const, week: 16, payout: 100, boost: null, legs: [leg] }
  it("moves a pick refunded on the old team's game to the new one, and opens it again", () => {
    expect(followMoves(ticket, moved, [game(true), newGame(false)]).legs[0]).toMatchObject({ teamAbbreviation: 'EEE', opponentAbbreviation: 'FFF', eventId: '200', result: 'pending', resultSource: null })
  })
  it('leaves finished games, earlier weeks, manual refunds and everyone else alone', () => {
    const manual = { ...ticket, legs: [{ ...leg, resultSource: 'manual' as const }] }
    expect([followMoves(ticket, moved, [newGame(true)]), followMoves({ ...ticket, week: 14 }, moved, [newGame(false)]), followMoves(manual, moved, [newGame(false)]), followMoves(ticket, data, [newGame(false)])]
      .map(({ legs }) => legs[0]!.result)).toEqual(['void', 'void', 'void', 'void'])
  })
})
