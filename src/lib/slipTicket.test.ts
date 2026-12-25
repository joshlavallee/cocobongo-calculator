import { describe, expect, it } from 'vitest'
import type { Game } from '../types.ts'
import type { NflData, PlayerHistory } from './model/nflFile.ts'
import { buildTicket, parseNotes, planTicket, withGroupTickets } from './slipTicket.ts'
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
    expect(ticket).toMatchObject({ season: 2026, week: 15, stake: 40, quotedPayout: 120, origin: 'group' })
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
    expect(plan('Will Test 60+ rushing yards', '2026 week 14')).toMatchObject({ week: 14, stake: 40 })
    const unknown = plan('Sun Dec 20\nNobody Known: 60+ Rush Yards 1.50\nRush Yards')
    expect(typeof unknown === 'string' ? unknown : buildTicket(unknown, data, undefined)).toContain('Nobody Known')
  })
  it('gives the same ticket every time, and the site can read it', () => {
    const first = build(plan(slip()), [game(false)]).ticket
    expect(build(plan(slip()), [game(false)]).ticket).toEqual(first)
    expect(parseTicket(JSON.parse(JSON.stringify(first)))).toEqual(first)
  })
  it('separates refunds from corrections in notes', () => {
    expect(parseNotes('void: Sam Other\n\nWill Test 60+ rushing yards')).toEqual({ voided: ['Sam Other'], text: 'Will Test 60+ rushing yards' })
  })
  it('counts a ticket once when someone also saved it by hand', () => {
    const { ticket } = build(plan(slip()), [game(false)])
    const own = { ...ticket, id: 'own', origin: 'app' as const }
    const other = { ...own, id: 'other', week: 14 }
    expect(withGroupTickets([own, other], [ticket]).map(({ id }) => id)).toEqual([ticket.id, 'other'])
  })
})
