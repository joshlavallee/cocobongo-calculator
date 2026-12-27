import { describe, expect, it } from 'vitest'
import { leg, ticket } from '../../test/fixtures.ts'
import type { Game, KickoffWeather } from '../../types.ts'
import { breakdown, nearMisses, settledLegs } from '../insights.ts'
import { heatOf, reasonsFor, trackRecord } from '../explain.ts'
import { draftToLeg, findPlayer, parseProp, readSlip } from '../readSlip.ts'
import { DEFAULT_ALGORITHM, parseLeg } from '../validate.ts'
import { alternateLines, chanceAt, FIT, impliedTotals, lineNear, propsForGame, FIT_CAUTION } from './candidates.ts'
import { teamNews } from './absences.ts'
import { groupTilt, recordFrom } from './groupRecord.ts'
import { FULL_STRENGTH, offenceLineup, recentShare } from './lineup.ts'
import type { MarketId } from './markets.ts'
import { MARKET_IDS } from './markets.ts'
import { LINE_KEYS, packPlayers, unpackNfl, type NflFile } from './nflFile.ts'
import { chanceOfReaching, FULLY_LISTED, meanForLine, paceOf, snapTrend, withBooks, type GameLog } from './projection.ts'
import { bestPicks } from './suggest.ts'

const receiver = (yards: number, catches = 5) => LINE_KEYS.map((key) => ({ tg: 8, rc: catches, cy: yards }[key as string] ?? 0))
const file: NflFile = {
  updatedAt: '2026-12-24T00:00:00Z', season: 2026, throughWeek: 15, due: { touchdowns: { games: 0, reached: 0, expected: 0 }, others: { games: 0, reached: 0, expected: 0 } },
  ...packPlayers([
    ['1', 'Will Test Jr.', 'WR', 'AAA', Array.from({ length: 12 }, (_, index) => [2026, index + 4, 'AAA', 'CCC', 1, null, ...receiver(60 + index)])],
    ['2', 'Sam Other', 'WR', 'BBB', Array.from({ length: 12 }, (_, index) => [2026, index + 4, 'BBB', 'CCC', 0, [40, 14, 2, 0], ...receiver(80)])],
  ]),
  regulars: [['90', 'Cory Corner', 'BBB', 'CB', 0.9, 0.95, 0], ['91', 'Gone Guard', 'BBB', 'G', 0.05, 0.9, 9]],
  weekly: [],
  pace: { AAA: 0.05, BBB: -0.05 },
  defences: { AAA: { 'recYds:WR': [1.2, 1, 1] }, BBB: { 'recYds:WR': [1, 1, 1] } },
}
const data = unpackNfl(file)
const team = (abbreviation: string) => ({ id: abbreviation, abbreviation, name: abbreviation, shortName: abbreviation, logo: null, colors: [], score: null })
const game: Game = {
  id: '100', season: 2026, seasonType: 2, week: 16, kickoff: '2026-12-27T18:00Z', state: 'pre', completed: false, statusText: '',
  venue: { id: '3798', name: 'Lambeau', city: null, indoor: false }, home: team('AAA'), away: team('BBB'), overUnder: 44, homeSpread: -4, oddsProvider: null,
}
const storm: KickoffWeather = { temperatureF: 40, windMph: 20, precipitationMm: 3, snow: false, code: 65, rainChance: 90 }
const find = (options: Partial<Parameters<typeof propsForGame>[0]> = {}) =>
  propsForGame({ game, data, bookLines: {}, weather: null, injuries: {}, algorithm: DEFAULT_ALGORITHM, record: new Map(), ...options })
const yards = (props: ReturnType<typeof find>, playerId = '1') => props.find((prop) => prop.player.id === playerId && prop.market === 'recYds')!

describe('chances', () => {
  it('never rises as the line does, for every fitted prop', () => {
    for (const [key, fit] of Object.entries(FIT)) {
      const market = key.split(':')[0] as MarketId
      const mean = fit.prior * 2
      const chances = alternateLines(market, mean).map((line) => chanceOfReaching(fit, mean, line))
      expect(chances.every((chance, index) => chance > 0 && chance < 1 && (index === 0 || chance <= chances[index - 1]!)), key).toBe(true)
    }
    expect(Object.keys(FIT).length).toBeGreaterThan(MARKET_IDS.length)
  })
  it('turns a sportsbook line into the projection that makes it even', () => {
    const fit = FIT['recYds:WR']!
    expect(chanceOfReaching(fit, meanForLine(fit, 62.5), 62.5)).toBeCloseTo(0.5, 2)
  })
  it('splits the total by the spread', () => {
    expect(impliedTotals(44, -4)).toEqual({ home: 24, away: 20 })
  })
})

describe('time on the field and pace', () => {
  const logs = (shares: number[]): GameLog[] => shares.map((sn, index) => ({ season: 2026, week: index + 1, team: 'AAA', opponent: 'BBB', home: true, line: { pa: 0, pc: 0, py: 0, pt: 0, ra: 0, ry: 0, rt: 0, tg: 0, rc: 0, cy: 0, ct: 0, ay: 0, lc: 0, lr: 0, sn } }))
  it('rises with a growing role, falls with a shrinking one, and skips games nobody recorded', () => {
    expect(snapTrend(logs([30, 30, 30, 80, 85]), 2026)).toBeGreaterThan(0.1)
    expect(snapTrend(logs([85, 85, 85, 30, 25]), 2026)).toBeLessThan(-0.1)
    expect(snapTrend(logs([0, 0, 0]), 2026)).toBe(0)
    expect(snapTrend(logs([60, 60, 0, 60]), 2026)).toBeCloseTo(snapTrend(logs([60, 60, 60]), 2026), 5)
  })
  it('calls a team typical until it has played', () => {
    expect(paceOf([])).toBe(0)
    expect(paceOf([75, 75, 75])).toBeGreaterThan(0)
  })
})

describe('what the sportsbook gives away', () => {
  const fit = FIT['recYds:WR']!
  const signals = { unlisted: { recYds: 0.6 }, backYards: 0.5 }
  it('cuts players it left out, unless told not to follow it', () => {
    const view = { line: null, isUnlisted: true, yardsGap: null }
    expect(withBooks(fit, 'recYds', 50, 50, view, signals, 0.6).mean).toBeCloseTo(30)
    expect(withBooks(fit, 'recYds', 50, 50, view, signals, 0.6, 0).mean).toBe(50)
  })
  it('only calls someone left out once most of the game is listed', () => {
    const others = (count: number) => Object.fromEntries(Array.from({ length: count }, (_, index) => [`x${index}|recYds`, 40]))
    const few = yards(find({ bookLines: others(3) }))
    const full = yards(find({ bookLines: others(FULLY_LISTED) }))
    expect(few.isUnlisted).toBe(false)
    expect(full.isUnlisted).toBe(true)
    expect(full.mean).toBeLessThan(few.mean)
    expect(reasonsFor(full).some(({ text }) => text.includes('left this player out'))).toBe(true)
  })
})

describe('picks for a game', () => {
  it('lowers receivers in a storm, unless weather is turned off', () => {
    expect(yards(find({ weather: storm })).mean).toBeLessThan(yards(find()).mean * 0.95)
    expect(yards(find({ weather: storm, algorithm: { ...DEFAULT_ALGORITHM, weather: 0 } })).factors.weather).toBe(1)
  })
  it('moves toward the sportsbook line by the chosen amount', () => {
    const bookLines = { '1|recYds': 95.5 }
    const blended = yards(find({ bookLines }))
    expect(blended.mean).toBeGreaterThan(blended.own)
    expect(yards(find({ bookLines, algorithm: { ...DEFAULT_ALGORITHM, books: 0 } })).mean).toBeCloseTo(blended.own)
  })
  it('rates the opponent, so the away receiver faces the softer defence', () => {
    expect(yards(find(), '2').defenceRank).toBe(1)
    expect(yards(find(), '2').factors.matchup).toBeGreaterThan(yards(find(), '1').factors.matchup)
  })
  it('leaves out players who are ruled out, but keeps questionable ones', () => {
    expect(yards(find({ injuries: { 1: { status: 'Out', detail: null } } }))).toBeUndefined()
    expect(yards(find({ injuries: { 1: { status: 'Questionable', detail: null } } })).injury?.status).toBe('Questionable')
  })
  it('never uses games from the week being projected or later', () => {
    expect(yards(find({ game: { ...game, week: 8 }, data: { ...data, throughWeek: 7 } })).average).toBeLessThan(yards(find()).average)
  })
})

describe('who is missing', () => {
  const cornerOut = { 90: { status: 'Out', detail: null } }
  it('lifts top receivers when a corner is out, and says so', () => {
    const lifted = yards(find({ injuries: cornerOut }))
    expect(lifted.mean).toBeGreaterThan(yards(find()).mean)
    expect(reasonsFor(lifted).find(({ id }) => id === 'defenders')?.text).toContain('BBB without Cory Corner (CB), which helps the top two')
    expect(yards(find({ injuries: cornerOut, algorithm: { ...DEFAULT_ALGORITHM, defenders: 0 } })).factors.defenders).toBe(1)
  })
  it('ignores absences the recent past already reflects', () => {
    const news = teamNews(data, 'BBB', game, {})
    expect(news.out).toEqual([])
    expect(news.missing.blockers).toBeLessThan(0.1)
  })
  it('hands an absent back\'s carries to the others, and takes them away when he returns', () => {
    const back = (id: string, carries: (number | null)[], isOut = false) => ({ id, position: 'RB' as const, targets: carries.map((value) => value && 1), carries, attempts: carries.map((value) => value && 0), isOut })
    const starterOut = offenceLineup([back('lead', [20, 20, 20], true), back('backup', [5, 5, 5])])
    expect(starterOut.get('backup')?.carriesGone).toBeCloseTo(0.8)
    expect(starterOut.has('lead')).toBe(false)
    const starterBack = offenceLineup([back('lead', [20, 20, null]), back('backup', [5, 5, 18])])
    expect(starterBack.get('backup')?.carriesGone).toBeLessThan(0)
  })
  it('treats a full-strength team as no change', () => {
    expect(recentShare([10, 10, 10])).toEqual({ usual: expect.closeTo(10), playing: expect.closeTo(10) })
    expect(yards(find()).lineup).toMatchObject({ ...FULL_STRENGTH, receiverRank: 1, corners: expect.closeTo(-0.05), blockers: 0 })
  })
  it('gives equal percentages the same heat', () => {
    expect(heatOf(0.6451).label).toBe('Likely')
    expect(heatOf(0.6549).label).toBe('Likely')
    expect(heatOf(0.644).label).toBe('Better than even')
    expect(heatOf(0).label).toBe('Long shot')
  })
  it('counts how often a line was reached in similar games', () => {
    expect(trackRecord(yards(find()), 65)).toEqual(['7 of last 10', '7 of 12 at home'])
  })
})

describe('best pick in each game', () => {
  const games = [find(), find({ game: { ...game, id: '200' } })]
  it('takes one pick from each game, near the chosen risk', () => {
    const picks = bestPicks(games, 'balanced', new Set(MARKET_IDS))
    expect(picks.map(({ prop }) => prop.game.id)).toEqual(['100', '200'])
    expect(picks.every(({ prop, line, chance }) => Math.abs(chance - 0.65) <= 0.13 && Math.abs(chanceAt(prop, line) - chance - FIT_CAUTION.balanced) < 1e-9)).toBe(true)
  })
  it('respects the props the group wants', () => {
    const picks = bestPicks(games, 'balanced', new Set<MarketId>(['rec']))
    expect(picks.length).toBeGreaterThan(0)
    expect(picks.every(({ prop }) => prop.market === 'rec')).toBe(true)
    expect(lineNear(yards(games[0]!), 1.2)).toBeNull()
  })
})

describe('group record', () => {
  const picks = (count: number, result: 'hit' | 'miss') => recordFrom([ticket({ legs: Array.from({ length: count }, (_, index) => leg({ id: String(index), result, modelProbability: 0.5 })) })])
  const pick = { market: 'td', position: 'RB', playerId: '1' } as const
  it('leans gently at first, more with evidence, and never far', () => {
    expect(groupTilt(new Map(), pick)).toBe(0)
    expect(groupTilt(picks(1, 'hit'), pick)).toBeLessThan(0.09)
    expect(groupTilt(picks(3, 'miss'), pick)).toBeLessThan(groupTilt(picks(1, 'miss'), pick))
    expect(groupTilt(picks(500, 'hit'), pick)).toBe(0.12)
  })
})

describe('past tickets', () => {
  it('reads the ways people write props', () => {
    expect(parseProp('80+ rushing yards')).toEqual({ market: 'rushYds', line: 80 })
    expect(parseProp('over 24.5 rec yds')).toEqual({ market: 'recYds', line: 25 })
    expect(parseProp('5+ receptions')).toEqual({ market: 'rec', line: 5 })
    expect(parseProp('90+ rush + rec yds')).toEqual({ market: 'rushRecYds', line: 90 })
    expect(parseProp('90+ rushing & receiving yards')).toEqual({ market: 'rushRecYds', line: 90 })
    expect(parseProp('2+ passing TDs')).toEqual({ market: 'passTds', line: 2 })
    expect(parseProp('Anytime TD')).toEqual({ market: 'td', line: 1 })
    expect(parseProp('under 40.5 rushing yards')).toEqual({ market: 'rushYds', line: 41, isUnder: true })
    expect(parseProp('U 4.5 receptions 1.83')).toEqual({ market: 'rec', line: 5, isUnder: true })
    expect(parseProp('Under 0.5 anytime touchdowns')).toEqual({ market: 'td', line: 1, isUnder: true })
    expect(parseProp('Over 1.5 touchdowns')).toEqual({ market: 'td', line: 2 })
    expect(parseProp('Over 59.5 Receiving Yards Over/Under')).toEqual({ market: 'recYds', line: 60 })
    expect(parseProp('Over 24.5 Longest Reception')).toEqual({ market: 'longRec', line: 25 })
    expect(parseProp('under 14.5 longest rush')).toEqual({ market: 'longRush', line: 15, isUnder: true })
    expect(parseProp('Over 35.5 Longest Passing Completion')).toBeNull()
  })
  it('finds players without suffixes or by surname', () => {
    expect(findPlayer(data, 'will test', 2026, 10)?.id).toBe('1')
    expect(findPlayer(data, 'Other', 2026, 10)?.id).toBe('2')
    expect(findPlayer(data, 'Nobody', 2026, 10)).toBeNull()
  })
  it('reads typed picks and grades them from that week', () => {
    const { drafts } = readSlip('andy, Will Test, 60+ receiving yards, -120\nSam Other, over 80.5 rec yds', data, 2026, 10)
    const [hit, miss] = drafts.map((draft) => draftToLeg(draft, data, undefined, 2026, 10))
    expect(hit).toMatchObject({ result: 'hit', actual: 66, odds: -120, opponentAbbreviation: 'CCC' })
    expect(miss).toMatchObject({ result: 'miss', actual: 80, line: 81, odds: null })
    expect(hit?.modelProbability).toBeGreaterThan(0.3)
  })
  it('reads a slip with misread letters, split lines, prices and totals', () => {
    const slip = readSlip(`2 Leg Parlay  +264
Wi1l Test 60+
Player Receiving Yards - Milestones
AAA @ CCC  Sun 1:00 PM   1.83
Sam Other
Over 4.5
Player Receptions
BBB @ CCC   2.00
Stake      To Return
$40.00     $1,146.40`, data, 2026, 10)
    expect(slip.drafts.map(({ playerText, market, line, odds }) => [playerText, market, line, odds])).toEqual([['Will Test Jr.', 'recYds', 60, -120], ['Sam Other', 'rec', 5, 100]])
    expect(slip).toMatchObject({ stake: 40, payout: 1146.4, problems: [] })
  })
  it('keeps each line with its own player when the selection is printed above the name', () => {
    const slip = readSlip(`Same Game Parlay+
80+ 1.72
Will Test
Player Receiving Yards - Milestones
Over 4.5 1.83
Sam Other
Player Receptions
Stake To Return`, data, 2026, 10)
    expect(slip.drafts.map(({ playerText, market, line, odds }) => [playerText, market, line, odds])).toEqual([['Will Test Jr.', 'recYds', 80, -139], ['Sam Other', 'rec', 5, -120]])
  })
  it('skips repeats from overlapping pictures and flags what it cannot use', () => {
    const slip = readSlip('Will Test 60+ receiving yards\n\f60+\nWill Test\nReceiving yards\n\fWill Test\n\fSam Other under 70.5 receiving yards', data, 2026, 10)
    expect(slip.drafts.map(({ playerText, line, isUnder }) => [playerText, line, isUnder])).toEqual([['Will Test Jr.', 60, undefined], ['Sam Other', 71, true]])
    expect(readSlip('Will Test 30+ longest completion', data, 2026, 10).problems).toEqual([expect.stringContaining("couldn't read")])
  })
  it('grades an under from that week, with the chance turned around', () => {
    const [over, under] = readSlip('Will Test over 65.5 receiving yards\n\fWill Test\nUnder 65.5 1.90\nReceiving Yards', data, 2026, 10).drafts.map((draft) => draftToLeg(draft, data, undefined, 2026, 10)!)
    expect([over!.result, under!.result]).toEqual(['hit', 'miss'])
    expect(over!.modelProbability! + under!.modelProbability!).toBeCloseTo(1)
    expect(under).toMatchObject({ line: 66, isUnder: true, odds: -111 })
    expect(parseLeg(JSON.parse(JSON.stringify(under)))).toMatchObject({ line: 66, isUnder: true })
  })
  it('leaves an unplayed week for the automatic check', () => {
    const [draft] = readSlip('Will Test anytime touchdown scorer', data, 2026, 16).drafts
    expect(draftToLeg(draft!, data, [game], 2026, 16)).toMatchObject({ result: 'pending', eventId: '100', opponentAbbreviation: 'BBB', needsReview: false, line: 1 })
  })
  it('knows the conditions of settled picks and how close misses were', () => {
    const missed = leg({ playerId: '2', market: 'recYds', line: 100, actual: 80, result: 'miss' })
    const legs = settledLegs([ticket({ week: 10, legs: [missed] })], data)
    expect(legs[0]?.log?.weather?.precipitationMm).toBe(2)
    expect(nearMisses(legs)[0]?.share).toBeCloseTo(0.8)
  })
})

describe('home or away', () => {
  it("uses the team's game when the player has no stats, and says so when a pick has no side", () => {
    const pick = (changes: Parameters<typeof leg>[0]) => leg({ result: 'miss', ...changes })
    const legs = settledLegs([ticket({ week: 10, legs: [pick({ playerId: 'nobody', teamAbbreviation: 'BBB' }), pick({ playerId: null, teamAbbreviation: null, market: 'total' })] })], data)
    expect(breakdown(legs, 'venue').map(({ label }) => label).sort()).toEqual(['Away', 'Game total or defender'])
  })
})
