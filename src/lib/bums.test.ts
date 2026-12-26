import { describe, expect, it } from 'vitest'
import { leg, ticket } from '../test/fixtures.ts'
import { judge, offencesIn, packGame, pickOffences, playText, standingOf, unpackBums, type BumGame, type BumPlayer } from './bums.ts'
import { keyPlaysOn, type KeyPlay, type PlayKind } from './keyPlays.ts'

const pass = { play_type: 'pass', posteam: 'AAA', yardline_100: '8', air_yards: '10', yards_gained: '0', receiver_player_id: 'wr', complete_pass: '0' }
const run = { play_type: 'run', posteam: 'AAA', yardline_100: '3', yards_gained: '1', rusher_player_id: 'rb' }
const kindsOn = (row: Record<string, string>, charting?: Record<string, string>) => keyPlaysOn(row, charting).map(({ play }) => play.kind)

describe('whose fault a play was', () => {
  it('blames drops and easy catches, not bad throws or good defence', () => {
    expect(kindsOn(pass, { is_drop: 'TRUE', is_catchable_ball: 'TRUE' })).toEqual(['drop'])
    expect(kindsOn(pass, { is_drop: 'FALSE', is_catchable_ball: 'TRUE', is_contested_ball: 'FALSE' })).toEqual(['missed'])
    expect(kindsOn(pass, { is_catchable_ball: 'TRUE', is_contested_ball: 'TRUE' })).toEqual(['contested'])
    expect(kindsOn(pass, { is_catchable_ball: 'FALSE' })).toEqual(['offTarget'])
    expect(keyPlaysOn({ ...pass, pass_defense_1_player_id: 'cb', pass_defense_1_player_name: 'K.Nixon' }, { is_catchable_ball: 'TRUE' })[0]?.play).toMatchObject({ kind: 'defended', by: 'K.Nixon' })
    expect(kindsOn(pass)).toEqual(['uncharted'])
  })
  it('keeps drops short of the end zone, and nothing else from there', () => {
    expect(keyPlaysOn({ ...pass, air_yards: '4' }, { is_drop: 'TRUE' })[0]?.play).toMatchObject({ kind: 'drop', endZone: false, yards: 4 })
    expect(kindsOn({ ...pass, air_yards: '4' }, { is_catchable_ball: 'FALSE' })).toEqual([])
  })
  it('counts carries from inside the 5 that did not score', () => {
    expect(kindsOn(run)).toEqual(['stuffed'])
    expect(kindsOn({ ...run, yardline_100: '5' })).toEqual(['stuffed'])
    expect(kindsOn({ ...run, yardline_100: '6' })).toEqual([])
    expect(kindsOn({ ...run, td_player_id: 'rb' })).toEqual([])
  })
  it('ignores penalties, kneel-downs, two-point tries and bad snaps', () => {
    const changes: Record<string, string>[] = [{ play_type: 'no_play' }, { qb_kneel: '1' }, { two_point_attempt: '1' }, { aborted_play: '1' }]
    expect(changes.flatMap((change) => kindsOn({ ...run, ...change }))).toEqual([])
  })
  it('counts a fumble where it happened, once, and only when the other team got it', () => {
    const lost = { ...run, fumbled_1_player_id: 'rb', fumbled_1_team: 'AAA', fumble_recovery_1_team: 'BBB', fumble_lost: '1' }
    expect(kindsOn(lost)).toEqual(['fumble'])
    expect(kindsOn({ ...lost, yardline_100: '37', yards_gained: '36' })).toEqual(['fumble'])
    expect(kindsOn({ ...lost, yardline_100: '60' })).toEqual([])
    expect(kindsOn({ ...lost, fumble_recovery_1_team: 'AAA', fumble_lost: '0' })).toEqual(['stuffed'])
  })
})

const play = (kind: PlayKind, changes: Partial<KeyPlay> = {}): KeyPlay => ({ kind, endZone: true, yards: 5, by: null, ...changes })
const game = (week: number, changes: Partial<BumGame> = {}): BumGame => ({ season: 2026, week, opponent: 'BBB', touchdowns: 0, catches: 0, receivingYards: 0, rushingYards: 0, plays: [], ...changes })
const carry = play('stuffed', { endZone: false, yards: 2 })
const player = (...games: BumGame[]): BumPlayer => ({ id: '1', name: 'Test Back', position: 'RB', team: 'AAA', games })
const bad = (week: number) => game(week, { plays: [play('drop')] })
const good = (week: number) => game(week, { touchdowns: 1 })

describe('offences', () => {
  it('needs two carries from inside the 5, and forgives them after a touchdown', () => {
    expect(offencesIn(game(1, { plays: [carry] }))).toEqual([])
    expect(offencesIn(game(1, { plays: [carry, carry] }))).toEqual(['2 carries from inside the 5, no touchdown'])
    expect(offencesIn(game(1, { touchdowns: 1, plays: [carry, carry] }))).toEqual([])
  })
  it("doesn't count targets that weren't the player's fault, or drops short of the end zone", () => {
    expect(offencesIn(game(1, { plays: [play('defended'), play('offTarget'), play('contested'), play('uncharted'), play('drop', { endZone: false })] }))).toEqual([])
  })
  it('blames a missed catches pick on drops only when they cover the gap', () => {
    const drops = Array.from({ length: 3 }, () => play('drop', { endZone: false }))
    const missed = leg({ market: 'rec', line: 5, result: 'miss' })
    expect(pickOffences(missed, game(1, { catches: 4, plays: drops }))).toEqual(['Caught 4 and dropped 3, needing 5'])
    expect(pickOffences(missed, game(1, { catches: 1, plays: drops }))).toEqual([])
    expect(pickOffences({ ...missed, result: 'hit' }, game(1, { catches: 5, plays: drops }))).toEqual([])
  })
  it('adds the air yards of drops to a missed yardage pick', () => {
    const missed = leg({ market: 'recYds', line: 60, result: 'miss' })
    const dropped = (yards: number) => game(1, { receivingYards: 45, plays: [play('drop', { endZone: false, yards })] })
    expect(pickOffences(missed, dropped(20))).toHaveLength(1)
    expect(pickOffences(missed, dropped(10))).toEqual([])
    expect(pickOffences({ ...missed, market: 'rushYds' }, dropped(90))).toEqual([])
  })
  it('blames a drop for a missed two-touchdown pick', () => {
    expect(pickOffences(leg({ line: 2, result: 'miss' }), game(1, { touchdowns: 1, plays: [play('drop')] }))).toEqual(['Dropped a touchdown'])
  })
})

describe('bums and bans', () => {
  const statusAfter = (...games: BumGame[]) => { const { status, toGo } = standingOf(player(...games), 2026, []); return `${status} ${toGo}` }
  it('makes one offence a bum, and a second before a good game a ban', () => {
    expect(statusAfter(bad(1))).toBe('bum 1')
    expect(statusAfter(bad(1), game(2), bad(3))).toBe('banned 2')
    expect(statusAfter(bad(1), good(2), bad(3))).toBe('bum 1')
  })
  it('clears a bum after one touchdown game and a ban after two', () => {
    expect(statusAfter(bad(1), good(2))).toBe('clear 0')
    expect(statusAfter(bad(1), bad(2), good(3))).toBe('banned 1')
    expect(statusAfter(bad(1), bad(2), good(3), good(5))).toBe('clear 0')
    expect(statusAfter(bad(1), bad(2), good(3), bad(4), good(5))).toBe('banned 1')
  })
  it('works through weeks in order, and starts each season clear', () => {
    expect(statusAfter(good(2), bad(1))).toBe('clear 0')
    expect(statusAfter({ ...bad(18), season: 2025 }, bad(1))).toBe('bum 1')
  })
  it('lets a player clear a catches pick by reaching that line', () => {
    const missed = { week: 1, leg: leg({ market: 'rec', line: 5, result: 'miss' }) }
    const first = game(1, { catches: 4, plays: [play('drop', { endZone: false })] })
    expect(standingOf(player(first, game(2, { catches: 4 })), 2026, [missed]).status).toBe('bum')
    expect(standingOf(player(first, game(2, { catches: 5 })), 2026, [missed]).status).toBe('clear')
  })
})

describe('our tickets', () => {
  const file = (...games: BumGame[]) => ({ updatedAt: '', season: 2026, chartedThrough: 15, exits: new Map(), players: [player(...games)] })
  const missed = ticket({ week: 3, legs: [leg({ result: 'miss' })] })
  it('marks who burned us, even after making up for it', () => {
    const { byId, evidence } = judge(file(bad(3), good(4)), [missed])
    expect(byId.get('1')).toMatchObject({ status: 'clear', isOurs: true, burns: [{ week: 3, burnedUs: true }] })
    expect(evidence.get('leg-1')?.reasons).toEqual(['Dropped a touchdown'])
  })
  it('tells a pick of ours that never burned us from a stranger', () => {
    expect(judge(file(bad(5)), [missed]).byId.get('1')).toMatchObject({ status: 'bum', isOurs: true, burns: [] })
    expect(judge(file(bad(5)), []).byId.get('1')).toMatchObject({ status: 'bum', isOurs: false })
  })
  it('says when drops are still being charted', () => {
    const late = ticket({ week: 16, legs: [leg({ result: 'miss' })] })
    expect(judge(file(game(16, { plays: [play('uncharted')] })), [late]).evidence.get('leg-1')).toMatchObject({ reasons: [], isCharted: false })
  })
  it("explains the bot's misses without calling them ours", () => {
    const { byId, evidence } = judge(file(bad(3)), [], [missed])
    expect(evidence.get('leg-1')?.reasons).toEqual(['Dropped a touchdown'])
    expect(byId.get('1')).toMatchObject({ isOurs: false, burns: [] })
  })
  it("waits for a game whose plays aren't published", () => {
    const pick = (week: number, team: string) => ticket({ week, legs: [leg({ result: 'miss', teamAbbreviation: team })] })
    const { opponent } = bad(3)
    expect(judge(file(bad(3)), [pick(3, opponent)]).waiting.size).toBe(0)
    expect(judge(file(bad(3)), [pick(4, opponent)]).waiting.size).toBe(1)
  })
  it('counts playoff tickets by the stats week', () => {
    const wildCard = ticket({ seasonType: 3, week: 1, legs: [leg({ result: 'miss' })] })
    expect(judge(file(bad(19)), [wildCard]).byId.get('1')?.burns).toHaveLength(1)
  })
})

describe('the downloaded file', () => {
  it('comes back as it was saved', () => {
    const saved = game(3, { touchdowns: 1, plays: [play('defended', { by: 'K.Nixon' }), carry] })
    const { players } = unpackBums({ updatedAt: '', season: 2026, chartedThrough: 3, players: [['1', 'Test Back', 'RB', 'AAA', [packGame(saved)]]] })
    expect(players[0]?.games).toEqual([saved])
  })
  it('reads plays out in plain words', () => {
    expect([play('defended', { by: 'K.Nixon' }), carry, play('drop', { endZone: false, yards: 1 })].map(playText)).toEqual([
      'End zone pass: broken up by K.Nixon', 'Carry from the 2: stopped', 'Dropped a pass 1 yard downfield',
    ])
  })
  it('says when a missed pick left the game hurt, and leaves hits alone', () => {
    const exit = { isNoted: true, quarter: 2, clock: '05:00', injury: 'Knee', snaps: 0.3 }
    const hurt = { updatedAt: '', season: 2026, chartedThrough: 16, players: [], exits: new Map([['1|2026|3', exit]]) }
    const pick = (result: 'hit' | 'miss') => ticket({ week: 3, legs: [leg({ id: result, result })] })
    expect(judge(hurt, [pick('miss'), pick('hit')]).exits).toEqual(new Map([['miss', exit]]))
  })
})
