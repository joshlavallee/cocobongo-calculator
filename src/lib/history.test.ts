import { describe, expect, it } from 'vitest'
import { parseGameResult, type RawSummary } from '../api/espn.ts'
import { teamColour } from '../components/teamColours.ts'
import { leg, ticket } from '../test/fixtures.ts'
import type { GameResult, Leg } from '../types.ts'
import { botId, legsByStyle, mergeBotPicks, splitByProgress } from './botHistory.ts'
import { shortStatus } from './describe.ts'
import { messageFor } from './discord.ts'
import { botScoreboard, repeatOffenders, replayTicket, settledLegs, ticketSizes } from './insights.ts'
import type { NflData } from './model/nflFile.ts'
import { recapOf } from './recap.ts'
import { isSharedWeek } from './schedule.ts'
import { ticketDeadline, ticketWeeks, weekFromNumber, weekLabel, weekNumber, weekNumberOf } from './season.ts'
import { planTicket } from './slipTicket.ts'
import { gradeLeg, livePick } from './tickets.ts'

const hit = (changes: Partial<Leg> = {}) => leg({ result: 'hit', actual: 1, ...changes })
const miss = (changes: Partial<Leg> = {}) => leg({ result: 'miss', actual: 0, ...changes })
const at = (text: string) => Date.parse(text)

describe('playoff weeks', () => {
  const on = (day: string) => weekNumberOf(at(`${day}T12:00Z`), 2026)
  it('counts on from week 18, as the stats do', () => {
    expect([on('2027-01-10'), on('2027-01-16'), on('2027-01-24'), on('2027-01-31'), on('2027-02-14')]).toEqual([18, 19, 20, 21, 22])
    expect(on('2027-03-01')).toBeNull()
    expect(weekFromNumber(2026, 22)).toEqual({ season: 2026, seasonType: 3, week: 4 })
    expect([weekLabel({ seasonType: 3, week: 1 }), weekLabel({ seasonType: 2, week: 1 })]).toEqual(['Wild Card', 'Week 1'])
    expect(new Date(ticketDeadline(2026, 22)).toISOString()).toBe('2027-02-14T18:00:00.000Z')
  })
  it('turns a shared $5 playoff slip into a $40 ticket for the right round', () => {
    const data = { season: 2026, throughWeek: 18, players: [{ id: '1', name: 'Will Test', team: 'BUF', position: 'RB', logs: [{ season: 2026, week: 18, team: 'BUF' }] }] } as unknown as NflData
    const plan = planTicket({ name: 'photo', text: 'Will Test 60+ rushing yards 1.50\nSun Jan 17\nStake $5.00\nTo Return $7.50', voided: [] }, data)
    expect(plan).toMatchObject({ season: 2026, week: 19, payout: 60 })
    expect(planTicket({ name: 'super bowl', text: 'Will Test 60+ rushing yards 1.50', voided: [] }, data)).toMatchObject({ week: 22 })
    expect(isSharedWeek(2026, 3, 1)).toBe(true)
  })
  it('lists playoff rounds after the regular season', () => {
    const played = ticket({ seasonType: 3, week: 1, legs: [hit()] })
    const weeks = ticketWeeks([played], { season: 2026, seasonType: 3, week: 2 }, at('2027-01-20T12:00Z'))
    expect(weeks).toHaveLength(20)
    expect(weeks[18]).toMatchObject({ label: 'Wild Card', status: 'win' })
    expect(weeks[0]!.tickets).toEqual([])
    expect(weeks[19]!.status).toBe('due')
  })
})

describe('live picks', () => {
  const summary = (state: 'in' | 'post', yards: string): RawSummary => ({
    header: { id: '100', competitions: [{ date: '', status: { type: { completed: state === 'post', state, shortDetail: '8:22 - 3rd' } } }] },
    boxscore: { players: [{ team: { id: '1' }, statistics: [{ name: 'rushing', keys: ['rushingAttempts', 'rushingYards', 'rushingTouchdowns'], athletes: [{ athlete: { id: '1', displayName: 'Test Back' }, stats: ['9', yards, '0'] }] }] }] },
  })
  const pick = leg({ market: 'rushYds', line: 60 })
  it('shows progress without settling, because yards can be lost', () => {
    const game = parseGameResult(summary('in', '64'))
    expect(livePick(pick, [game])).toEqual({ actual: 64, reached: true, isLost: false, statusText: '8:22 - 3rd' })
    expect(gradeLeg(pick, game).result).toBe('pending')
    expect(livePick(leg({ ...pick, playerId: '9' }), [game])).toMatchObject({ actual: 0, reached: false })
  })
  it('hands over to the final result', () => {
    const game: GameResult = parseGameResult(summary('post', '58'))
    expect(livePick(pick, [game])).toBeNull()
    expect(gradeLeg(pick, game)).toMatchObject({ result: 'miss', actual: 58 })
  })
})

describe('bot history', () => {
  const week = { season: 2026, seasonType: 2, week: 16 }
  const early = leg({ id: 'a', eventId: '1', kickoff: '2026-12-25T18:00Z', playerName: 'Early' })
  const late = leg({ id: 'b', eventId: '2', kickoff: '2026-12-27T18:00Z', playerName: 'Late' })
  const saved = mergeBotPicks([], week, [early, late], at('2026-12-25T06:00Z'))
  it('never changes or adds a pick after kickoff', () => {
    const changed = [{ ...early, playerName: 'Hindsight' }, { ...late, playerName: 'Better' }, leg({ id: 'c', eventId: '3', kickoff: '2026-12-25T18:00Z', playerName: 'Too late' })]
    const [after] = mergeBotPicks([saved], week, changed, at('2026-12-26T13:00Z'))
    expect(after!.legs.map(({ playerName }) => playerName)).toEqual(['Early', 'Better'])
  })
  it('prefers the published picks to an old local copy, and keeps other weeks', () => {
    const stale = saved.map((entry) => ({ ...entry, legs: [{ ...early, playerName: 'Stale' }] }))
    const next = mergeBotPicks([saved, stale], { ...week, week: 17 }, [], at('2026-12-30T13:00Z'))
    expect(next).toHaveLength(1)
    expect(next[0]!.legs.map(({ playerName }) => playerName)).toEqual(['Early', 'Late'])
  })
  it('keeps each style apart, and locks its picks too', () => {
    const td = mergeBotPicks([], week, [early], at('2026-12-25T06:00Z'), 'td')
    expect([botId(week), td[0]!.id]).toEqual(['bot-2026-2-16', 'bot-td-2026-2-16'])
    const [after] = mergeBotPicks([td], week, [{ ...early, playerName: 'Hindsight' }, late], at('2026-12-26T13:00Z'), 'td')
    const picks = legsByStyle([...saved, after!], week)
    expect([picks.best.length, picks.td.map(({ playerName }) => playerName), picks.mongo]).toEqual([2, ['Early', 'Late'], []])
  })
  it('scores only the weeks both of us have', () => {
    const board = botScoreboard([ticket({ week: 16, legs: [hit(), miss()] }), ticket({ week: 15, legs: [hit()] })], [ticket({ id: 'bot', week: 16, legs: [hit({ modelProbability: 0.6 }), leg()] })])
    expect(board.ours).toMatchObject({ hits: 1, picks: 2 })
    expect(board.bots).toMatchObject({ hits: 1, picks: 1, expected: 0.6 })
    expect(board.weeks).toHaveLength(1)
  })
  it('posts results for the week just played, though next week is already picked', () => {
    const bot = [ticket({ week: 16, legs: [hit({ kickoff: '2026-12-29T01:15Z' })] }), ticket({ week: 17, legs: [leg({ kickoff: '2027-01-03T18:00Z' })] })]
    const tuesday = messageFor([ticket({ week: 16, legs: [hit(), miss()] })], bot, at('2026-12-29T13:00Z'))
    expect(tuesday).toContain('Week 16 results')
    expect(tuesday).toContain('1 of 2 picks hit')
    expect(messageFor([], bot, at('2027-01-03T13:00Z'))).toContain('Week 17')
    expect(messageFor([], bot, at('2026-12-30T13:00Z'))).toBeNull()
  })
})

describe('looking back', () => {
  it('sums up a week: hits, the closest miss, and a habit', () => {
    const now = ticket({ week: 12, legs: [hit({ playerId: '2', playerName: 'Ann' }), miss({ market: 'recYds', line: 60, actual: 52, playerName: 'Bob' })] })
    expect(recapOf(now, [now])).toBe('1 of 2 picks hit: Ann. Only Bob let us down.')
    const worse = ticket({ week: 12, legs: [...now.legs, miss({ playerId: '3', playerName: 'Cam' })] })
    const before = ticket({ week: 11, legs: [miss({ playerId: '3', playerName: 'Cam' })] })
    expect(recapOf(worse, [worse, before])).toContain("The closest miss was Bob, 8 short of 60 receiving yards. That's 2 misses from 2 picks on Cam this season.")
    expect(recapOf(ticket(), [])).toBe('')
  })
  it('names players and teams we keep missing on', () => {
    const [players, teams] = repeatOffenders(settledLegs([ticket({ legs: [miss(), miss(), miss({ playerName: 'Once' }), miss({ playerName: 'Twice' })] })], undefined))
    expect(players!.rows.map(({ label }) => label)).toEqual(['Test Back'])
    expect(teams!.rows.map(({ label }) => label)).toEqual(['AAA'])
  })
  it('counts past tickets that would have won at each size', () => {
    const sizes = ticketSizes([ticket({ legs: [hit({ modelProbability: 0.7 }), miss({ modelProbability: 0.2 }), hit({ modelProbability: 0.5 })] })], 0.5, 4)
    expect(sizes.map(({ won, tickets }) => [won, tickets])).toEqual([[1, 1], [1, 1], [0, 1], [0, 0]])
    expect(sizes[2]!.atOurRate).toBe(0.125)
  })
  it('replays touchdowns as a safe line, using only earlier games', () => {
    const game = (week: number, yards: number) => ({ season: 2026, week, team: 'AAA', opponent: 'BBB', home: true, roof: true, weather: null, line: { pa: 0, pc: 0, py: 0, pt: 0, ra: 15, ry: yards, rt: 0, tg: 0, rc: 0, cy: 0, ct: 0, ay: 0 } })
    const player = { id: '1', name: 'Test Back', position: 'RB', team: 'AAA', logs: [...Array.from({ length: 12 }, (_, index) => game(index + 1, 80)), game(15, 95)] }
    const data = { byId: new Map([['1', player]]) } as unknown as NflData
    const { legs, swapped } = replayTicket(ticket({ legs: [miss(), hit({ playerId: null, market: 'total' })] }), data, 'rushYds')
    expect(swapped).toBe(1)
    expect(legs[0]).toMatchObject({ market: 'rushYds', actual: 95, result: 'hit' })
    expect(legs[0]!.modelProbability).toBeGreaterThanOrEqual(0.6)
    expect(legs[1]!.market).toBe('total')
  })
  it('uses a team\'s second colour when the first is nearly black', () => {
    expect([teamColour({ colors: ['000000', 'ffb612'] }), teamColour({ colors: ['e31837', 'ffb612'] }), teamColour({ colors: [] })]).toEqual(['#ffb612', '#e31837', 'transparent'])
  })
  it('shortens injury statuses, but not other notes', () => {
    expect(['Questionable', 'Out', 'Doubtful', 'Probable', 'Injured Reserve', 'Missed last 4 games'].map(shortStatus)).toEqual(['Q', 'O', 'D', 'E', 'IR', null])
  })
  it('knows a ticket by its week number', () => expect(weekNumber({ seasonType: 3, week: 1 })).toBe(19))
})

describe("the bot's started picks", () => {
  it('counts a pick as complete only when its game is over', () => {
    const started = [leg({ eventId: 'over' }), leg({ eventId: 'live', result: 'hit' }), leg({ eventId: 'gone', result: 'miss' }), leg({ eventId: 'gone', result: 'pending' })]
    const { playing, complete } = splitByProgress(started, [{ id: 'over', state: 'post' }, { id: 'live', state: 'in' }])
    expect([playing, complete]).toEqual([[started[1], started[3]], [started[0], started[2]]])
  })
})
