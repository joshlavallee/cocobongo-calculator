import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { leg, ticket } from '../test/fixtures.ts'
import type { Leg } from '../types.ts'
import { applyFixes, correctionsIn, newCorrections } from './corrections.ts'
import type { DiscordMessage } from './discordTickets.ts'
import { awardsOf, standingsOf } from './leaderboard.ts'
import { pickChance, shareLeft, ticketChance } from './live.ts'
import { allHappen, bothHappen, type Part } from './model/links.ts'
import { LINE_KEYS, NFL_FORMAT, packPlayers, unpackNfl, type NflFile } from './model/nflFile.ts'
import { addSwing, parseSwings } from './swings.ts'
import { parsePersonal, withParlayOdds } from './personalTickets.ts'
import { valueOf, valueOfTicket } from './value.ts'

const part = (changes: Partial<Part>): Part => ({ chance: 0.5, market: 'recYds', position: 'WR', playerId: '1', team: 'AAA', ...changes })
const passer = part({ market: 'passYds', position: 'QB', playerId: '2' })

describe('starting faster', () => {
  it('fetches the history file the code will ask for', () => { expect(readFileSync('index.html', 'utf8')).toContain(`nfl.json?format=${NFL_FORMAT}"`) })
})

describe('linked picks', () => {
  it('raises the chance of picks that help each other, and lowers it for opposites', () => {
    expect(bothHappen(0.5, 0.5, 0)).toBe(0.25)
    // For even picks the exact answer is known: a quarter plus the angle.
    expect(bothHappen(0.5, 0.5, 0.5)).toBeCloseTo(1 / 3, 3)
    expect(allHappen([part({}), passer])).toBeGreaterThan(0.27)
    expect(allHappen([part({ isUnder: true }), passer])).toBeLessThan(0.23)
    expect(allHappen([part({}), part({ playerId: '3', team: 'BBB', market: 'longRush', position: 'RB' })])).toBeCloseTo(0.25, 1)
  })
  it('agrees with itself for three picks, and never flickers', () => {
    const three = [part({}), passer, part({ playerId: '4', position: 'TE' })]
    expect(allHappen(three)).toBe(allHappen(three))
    expect(allHappen(three)).toBeGreaterThan(0.125)
    expect(allHappen([...three, part({ chance: 0 })])).toBe(0)
  })
})

describe('live chances', () => {
  const yards = leg({ market: 'recYds', position: 'WR', line: 60, modelProbability: 0.5, eventId: '1' })
  const at = (actual: number, statusText: string) => pickChance(yards, { actual, reached: actual >= 60, isLost: false, statusText })
  it('reads the clock', () => {
    expect(shareLeft('Halftime')).toBe(0.5)
    expect(shareLeft('7:30 - 3rd')).toBe(0.375)
    expect(shareLeft('End of 1st')).toBe(0.75)
    expect(shareLeft('0:00 - 4th')).toBe(0)
  })
  it('follows the pace', () => {
    expect(at(50, 'Halftime')).toBeGreaterThan(0.7)
    expect(at(5, 'Halftime')).toBeLessThan(0.3)
    expect(at(5, '1:00 - 4th')).toBeLessThan(at(5, 'Halftime'))
    expect(at(60, '1:00 - 4th')).toBeGreaterThan(0.95)
    expect(pickChance({ ...yards, isUnder: true }, { actual: 5, reached: false, isLost: false, statusText: '1:00 - 4th' })).toBeGreaterThan(0.9)
  })
  it('puts a ticket together', () => {
    const apart = [leg({ id: 'a', eventId: '1' }), leg({ id: 'b', eventId: '2', playerId: '2' })]
    expect(ticketChance(apart, () => null)).toBeCloseTo(0.16)
    expect(ticketChance([...apart, leg({ id: 'c', eventId: '3', result: 'miss' })], () => null)).toBe(0)
    expect(ticketChance([apart[0]!, { ...apart[1]!, result: 'void' }], () => null)).toBeCloseTo(0.4)
  })
  it('keeps a short history', () => {
    let points = addSwing([], 100, 0.1)
    points = addSwing(points, 102, 0.1005)
    expect(points).toHaveLength(1)
    for (let minute = 103; minute < 500; minute++) points = addSwing(points, minute, minute % 2 ? 0.1 : 0.3)
    expect(points.length).toBeLessThanOrEqual(150)
    expect(points[0]![0]).toBe(100)
    expect(parseSwings({ a: [[1, 2], ['x', 3]], b: 'no' })).toEqual({ a: [[1, 2]] })
  })
})

describe('prices and the leaderboard', () => {
  const settled = (result: Leg['result'], changes: Partial<Leg> = {}) => leg({ result, ...changes })
  it('judges a price, not the result', () => {
    expect(valueOf(settled('miss', { odds: 200, modelProbability: 0.4 }))).toMatchObject({ price: 'good' })
    expect(valueOf(settled('hit', { odds: -200, modelProbability: 0.5 }))).toMatchObject({ price: 'bad' })
    expect(valueOf(settled('hit', { odds: null }))).toBeNull()
  })
  it('judges a parlay by its one price', () => {
    const own = { ...ticket({ payout: 60, legs: ['a', 'b'].map((id) => leg({ id, playerId: id, eventId: id, odds: null, modelProbability: 0.5 })) }), owner: '1'.repeat(16), sealedStake: null, isDonation: false }
    const priced = withParlayOdds(own, 10)
    expect(priced.parlayOdds).toBe(500)
    expect(valueOfTicket(priced)).toMatchObject({ price: 'good', back: 1.5 })
    // Taking 10% on each of two picks is normal.
    expect(valueOfTicket({ ...own, parlayOdds: 224 })).toMatchObject({ price: 'fair' })
    expect(valueOfTicket({ ...own, parlayOdds: 150 })).toMatchObject({ price: 'bad' })
    expect(parsePersonal({ members: [], tickets: [priced] }).tickets[0]!.parlayOdds).toBe(500)
    expect(withParlayOdds(own, null).parlayOdds).toBeUndefined()
    expect(withParlayOdds({ ...own, legs: own.legs.map((pick) => ({ ...pick, odds: 100 })) }, 10).parlayOdds).toBeUndefined()
  })
  it('ranks by beating the odds, not by playing safe', () => {
    const own = (name: string, hits: number, chance: number, personalPayout = 100) => ({ name, isGroup: false, ticket: ticket({ payout: personalPayout, legs: Array.from({ length: 6 }, (_, index) => settled(index < hits ? 'hit' : 'miss', { id: `${name}${index}`, modelProbability: chance })) }) })
    const placed = [own('Safe', 4, 0.8), own('Brave', 3, 0.3), own('Close', 5, 0.8, 900)]
    expect(standingsOf(placed).map(({ name }) => name)).toEqual(['Brave', 'Close', 'Safe'])
    const awards = awardsOf(placed, () => true)
    expect(awards).toMatchObject({ longShot: { name: 'Brave' }, worstBeat: { name: 'Close' }, loyalist: { picks: 6 } })
  })
})

describe('fixing a pick by replying', () => {
  const line = LINE_KEYS.map((key) => ({ tg: 8, rc: 5, cy: 60 }[key as string] ?? 0))
  const file: NflFile = {
    updatedAt: '', season: 2026, throughWeek: 15, due: { touchdowns: { games: 0, reached: 0, expected: 0 }, others: { games: 0, reached: 0, expected: 0 } }, weekly: [], defences: {}, pace: {}, regulars: [],
    ...packPlayers([['1', 'Will Tester', 'WR', 'AAA', Array.from({ length: 6 }, (_, index) => [2026, index + 4, 'AAA', 'CCC', 1, null, ...line])], ['2', 'Sam Otherman', 'WR', 'AAA', Array.from({ length: 6 }, (_, index) => [2026, index + 4, 'AAA', 'CCC', 1, null, ...line])]]),
  }
  const data = unpackNfl(file)
  const message = (id: string, content: string, changes: Partial<DiscordMessage> = {}): DiscordMessage => ({ id, content, author: { id: '9' }, attachments: [], ...changes })
  const messages = [
    message('1', 'Ticket week 16\nWill Tester 40+ receiving yards'),
    message('2', 'It is on the site', { author: { bot: true }, message_reference: { message_id: '1' } }),
    message('3', 'pick 1 is 60+ receiving yards', { message_reference: { message_id: '2' } }),
    message('4', 'nice pick', { message_reference: { message_id: '1' } }),
    message('5', 'Pick 2: Sam Otherman 5+ receptions', { message_reference: { message_id: '1' }, reactions: [{ me: true, emoji: { name: '✅' } }] }),
  ]
  it('finds replies to the ticket or to the bot', () => {
    expect(correctionsIn(messages).map(({ postId, fixes }) => [postId, fixes[0]!.pick])).toEqual([['1', 1], ['1', 2]])
    expect(newCorrections(messages)).toHaveLength(1)
  })
  it('changes the prop, or the player too', () => {
    const own = ticket({ week: 16, legs: [leg({ playerName: 'Will Tester', market: 'recYds', line: 40 }), leg({ id: 'leg-2', playerName: 'Will Tester' })] })
    const fixed = applyFixes(own, [{ pick: 1, text: '60+ receiving yards' }, { pick: 2, text: 'Sam Otherman 5+ receptions' }], data, [])
    expect(typeof fixed === 'string' ? fixed : fixed.ticket.legs.map(({ playerName, market, line: needed }) => [playerName, market, needed])).toEqual([['Will Tester', 'recYds', 60], ['Sam Otherman', 'rec', 5]])
    expect(applyFixes(own, [{ pick: 9, text: '60+ receiving yards' }], data, [])).toContain('no pick 9')
    expect(applyFixes(own, [{ pick: 1, text: 'wrong' }], data, [])).toContain("couldn't read")
  })
  it('puts older games back in order', () => {
    const older = packPlayers([['1', 'Will Tester', 'WR', 'AAA', [[2025, 3, 'AAA', 'DDD', 0, 0, ...line]]]])
    expect(unpackNfl(file, { games: older.games, players: older.players.map(([id, , , , logs]) => [id, logs]) }).byId.get('1')!.logs.map(({ season }) => season)).toEqual([2025, 2026, 2026, 2026, 2026, 2026, 2026])
  })
})
