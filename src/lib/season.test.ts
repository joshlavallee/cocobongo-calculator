import { describe, expect, it } from 'vitest'
import { leg, ticket } from '../test/fixtures.ts'
import type { Game, GameResult } from '../types.ts'
import type { NflData, PlayerHistory } from './model/nflFile.ts'
import { draftToLeg, pricesMatchPayout, pricesOf, readSlip } from './readSlip.ts'
import { saferProps, settledLegs } from './insights.ts'
import { parseScoreboard } from '../api/espn.ts'
import { ticketDeadline, ticketWeeks } from './season.ts'
import { settleBySnaps } from './slipTicket.ts'
import { gradeLeg } from './tickets.ts'

// Text exactly as read from the group's own slips.
const WEEK_11 = `Sun 22 Nov 09:50 bet365
© Ja'Kobi Lane: 5+ Receptions +400
Receptions i
«»
Q1 15:00 1 2 Half 3 4 T [>
+> BAL Ravens 0 0 0
CAR Panthers 0 0 0
© Jalen Carter - Yes +120
To Record a Sack
0.5
«»
Q1 15:00 1 2 Half 3 4 T [3]
@ PIT Steelers 0 0 0
# PHI Eagles 0 0 0
© Over48.5 -111
Total
Q1 15:00 1 2 Half 3 4 T [>
* TB Buccaneers 0 (4) 0
¥* DET Lions 0 0 0
© Tony Pollard: 80+ Rush Yards +125
Rush Yds
79.5
«»
Q1 15:00 1 2 Half 3 4 T [>
@ TEN Titans 0 0 0
Yr DAL Cowboys 0 [1] 0
Wager To Return
$40.00 $4,703.00`
const WEEK_14 = `Sun 13 Dec 11:58 bet365
© Saquon Barkley 1.95
Anytime TD Scorer
Q1 15:00 1 2 Half 3 4 T J
5) IND Colts 0 0 0
#' PHI Eagles 0 0 0
oO SAME GAME PARLAY 3.90
o Carnell Tate to Score a TD
Anytime TD Scorer
0 Amon-Ra St.Brown to Score a TD
Anytime TD Scorer
Q1 15:00 1 2 Half 3 4 T >)
@ TEN Titans 0 0 0
v/* DET Lions 0 0 0
Wager To Return
$40.00 $304.20`
const NET_RETURN = `Sun 11 Oct 10:29 bet365
© Tony Pollard +220
Anytime TD Scorer
‘7 HOU Texans Sun Oct 11
@® TEN Titans 12:00 PM
Wager Net Return
$40.00 $88.00
$40.00 Bonus Bets`

const person = (name: string, team: string) => ({ id: name, name, team, position: 'WR', logs: [] }) as unknown as PlayerHistory
const league = {
  season: 2026, throughWeek: 15,
  players: [person("Ja'Kobi Lane", 'BAL'), person('Tony Pollard', 'TEN'), person('Saquon Barkley', 'PHI'), person('Carnell Tate', 'TEN'), person('Amon-Ra St. Brown', 'DET')],
} as unknown as NflData
const read = (text: string) => readSlip(text, league, 2026, 11)
const result = (changes: Partial<GameResult>): GameResult => ({
  eventId: '100', completed: true, state: 'post', statusText: 'Final', touchdownsByPlayerId: {}, statsByPlayerId: {}, sacksByPlayerId: {}, totalPoints: null, playerNames: {}, touchdownDescriptions: [], scoring: [], ...changes,
})

describe('unusual bets on real slips', () => {
  it('keeps sacks and game totals apart from the players around them', () => {
    expect(read(WEEK_11).drafts.map(({ playerText, market, line, odds }) => [playerText, market, line, odds])).toEqual([
      ["Ja'Kobi Lane", 'rec', 5, 400], ['Jalen Carter', 'sacks', 0.5, 120], ['TB at DET', 'total', 49, -111], ['Tony Pollard', 'rushYds', 80, 125],
    ])
  })
  it('counts a same game parlay as one price', () => {
    const { drafts, stake, payout } = read(WEEK_14)
    expect(drafts.map(({ playerText, odds, sameGame }) => [playerText, odds, sameGame?.odds ?? null])).toEqual([
      ['Saquon Barkley', -105, null], ['Carnell Tate', null, 290], ['Amon-Ra St.Brown', null, 290],
    ])
    expect(pricesOf(drafts)).toEqual([-105, 290])
    expect(pricesMatchPayout(pricesOf(drafts), stake!, payout)).toBe(true)
  })
  it('reads the payout when the slip calls it a net return', () => {
    expect(read(NET_RETURN)).toMatchObject({ stake: 40, payout: 88 })
  })
  it('grades sacks and totals from the box score', () => {
    const games = [['1', 'PIT', 'PHI'], ['100', 'TB', 'DET']].map(([id, away, home]) => ({ id, kickoff: '2026-11-22T18:00Z', completed: true, away: { abbreviation: away }, home: { abbreviation: home } })) as unknown as Game[]
    const [, carter, total] = read(WEEK_11).drafts.map((draft) => draftToLeg(draft, league, games, 2026, 11))
    expect([carter?.eventId, total?.eventId]).toEqual(['1', '100'])
    expect(gradeLeg(total!, result({ totalPoints: 52 }))).toMatchObject({ result: 'hit', actual: 52 })
    expect(gradeLeg(total!, result({ totalPoints: 48 }))).toMatchObject({ result: 'miss' })
    const names = { playerNames: { '9': 'Jalen Carter' } }
    expect(gradeLeg(carter!, result({ eventId: '1', ...names, sacksByPlayerId: { '9': 0.5 } }))).toMatchObject({ result: 'hit', actual: 0.5 })
    expect(gradeLeg(carter!, result({ eventId: '1', ...names }))).toMatchObject({ result: 'miss', actual: 0 })
    expect(gradeLeg(carter!, result({ eventId: '1' }))).toMatchObject({ result: 'pending', needsReview: true })
  })
})

describe('players without stats', () => {
  const quiet = ticket({ legs: [leg({ needsReview: true })] })
  const settled = (snaps: number | null) => settleBySnaps(quiet, () => snaps)
  it('misses when they played, refunds when they sat out, and waits when unknown', () => {
    expect(settled(33)).toMatchObject({ ticket: { legs: [{ result: 'miss', actual: 0, needsReview: false }] }, warnings: [] })
    expect(settled(0).ticket.legs[0]).toMatchObject({ result: 'void', needsReview: false })
    expect(settled(null)).toMatchObject({ ticket: { legs: [{ result: 'pending', needsReview: true }] }, warnings: [expect.stringContaining('void:')] })
  })
})

describe('weeks with and without a ticket', () => {
  const group = ticket({ week: 2, legs: [leg({ result: 'hit' }), leg({ result: 'miss' }), leg({ result: 'void' })] })
  const statuses = (current: { seasonType: number; week: number }, now: number) =>
    ticketWeeks([group], { season: 2026, ...current }, now).map(({ status }) => status)
  it('calls a week missing only once Sunday kickoff has passed', () => {
    expect(new Date(ticketDeadline(2026, 15)).toISOString()).toBe('2026-12-20T18:00:00.000Z')
    expect(statuses({ seasonType: 2, week: 3 }, ticketDeadline(2026, 3) - 1)).toEqual(['missing', 'loss', 'due'])
    expect(statuses({ seasonType: 2, week: 3 }, ticketDeadline(2026, 3))).toEqual(['missing', 'loss', 'missing'])
    expect(statuses({ seasonType: 1, week: 3 }, 0)).toEqual([])
    expect(statuses({ seasonType: 3, week: 1 }, ticketDeadline(2027, 1))).toHaveLength(19)
  })
  it('leaves refunds out of the hit count', () => {
    expect(ticketWeeks([group], { season: 2026, seasonType: 2, week: 2 }, 0)[1]).toMatchObject({ hits: 1, settled: 2 })
  })
})

describe('yards instead of touchdowns', () => {
  const line = { pa: 0, pc: 0, py: 0, pt: 0, ra: 0, ry: 0, rt: 0, tg: 8, rc: 6, cy: 80, ct: 0 }
  const log = (week: number) => ({ season: 2026, week, team: 'AAA', opponent: 'BBB', home: true, roof: true, weather: null, line })
  const receiver = (logs: ReturnType<typeof log>[]) => ({ byId: new Map([['1', { id: '1', name: 'Test Back', team: 'AAA', position: 'WR', logs }]]) }) as unknown as NflData
  const tickets = [6, 7, 8, 9, 10].map((week) => ticket({ week, legs: [leg({ position: 'WR', result: 'miss', actual: 0 })] }))
  const rate = (data: NflData) => saferProps(settledLegs(tickets, data), data).find(({ label }) => label === 'Receptions')
  it('scores the same players, and counts a game without stats as a miss', () => {
    const early = [1, 2, 3, 4, 5].map(log)
    expect(rate(receiver([...early, ...[6, 7, 8, 9, 10].map(log)]))).toMatchObject({ picks: 5, hits: 5 })
    expect(rate(receiver([...early, ...[6, 7, 8, 9].map(log)]))).toMatchObject({ picks: 5, hits: 4 })
  })
})

describe('the current week', () => {
  const entries = [16, 17].map((week) => ({ label: `Week ${week}`, value: String(week), startDate: '', endDate: week === 16 ? '2026-12-30T07:59Z' : '2027-01-06T07:59Z' }))
  const scoreboard = (state: 'in' | 'post') => ({
    season: { type: 2, year: 2026 }, week: { number: 16 }, leagues: [{ season: { year: 2026 }, calendar: [{ value: '2', entries }] }],
    events: [{
      id: '1', date: '2026-12-29T01:15Z', season: { year: 2026, type: 2 }, week: { number: 16 }, status: { type: { state, completed: state === 'post' } },
      competitions: [{ competitors: ['home', 'away'].map((homeAway) => ({ homeAway, score: '7', team: { id: homeAway, abbreviation: homeAway, displayName: homeAway } })) }],
    }],
  }) as unknown as Parameters<typeof parseScoreboard>[0]
  const weekAt = (state: 'in' | 'post', time: string) => parseScoreboard(scoreboard(state), Date.parse(time)).current.week
  it('moves on early on Tuesday, but only once every game is over', () => {
    expect(weekAt('post', '2026-12-29T06:00Z')).toBe(16)
    expect(weekAt('post', '2026-12-29T09:00Z')).toBe(17)
    expect(weekAt('in', '2026-12-29T09:00Z')).toBe(16)
  })
})
