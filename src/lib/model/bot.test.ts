import { describe, expect, it } from 'vitest'
import { botTicket, pickWithVariety, unusualLine } from './bot.ts'
import { FIT, type Prop } from './candidates.ts'
import type { MarketId } from './markets.ts'

const fit = FIT['recYds:WR']!
const prop = (changes: Partial<Prop> & { id?: string } = {}) => ({
  key: changes.id ?? '1', game: { id: changes.id ?? '1', kickoff: '2026-12-27T18:00Z' }, player: { id: '1' }, market: 'recYds', fit, average: 20, own: 40, mean: 45, injury: null, ...changes,
}) as unknown as Prop

describe('bot ticket', () => {
  it('ignores a star having his usual game, however likely', () => {
    expect(unusualLine(fit, 'recYds', 90, 90 * fit.scale)).toBeNull()
  })
  it('likes a small role that has grown, above what the player averages', () => {
    const pick = unusualLine(fit, 'recYds', 20, 45)!
    expect(pick.line).toBeGreaterThan(20)
    expect(pick.usual).toBeLessThan(0.5)
    expect(pick.chance).toBeGreaterThanOrEqual(0.4)
    expect(pick.chance).toBeGreaterThan(pick.usual)
  })
  it('prefers a boost from the game itself to a high sportsbook line, but still fills every game', () => {
    const onlyTheLine = prop({ own: 19, mean: 80 })
    const boosted = prop()
    expect(botTicket([[onlyTheLine, boosted]])[0]?.prop).toBe(boosted)
    expect(botTicket([[onlyTheLine]])[0]?.prop).toBe(onlyTheLine)
  })
  it('needs a healthy player, and a prop it is good at', () => {
    expect(botTicket([[prop()]])).toHaveLength(1)
    expect(botTicket([[prop({ injury: { status: 'Questionable', detail: null } })]])).toEqual([])
    expect(botTicket([[prop({ market: 'passYds' })]])).toEqual([])
    expect(botTicket([])).toEqual([])
  })
  it('takes one pick per game, earliest first', () => {
    const late = prop({ id: '2', game: { id: '2', kickoff: '2026-12-28T18:00Z' } as Prop['game'], mean: 60 })
    expect(botTicket([[late, prop({ id: '2', game: late.game })], [prop()]]).map(({ prop: { game } }) => game.id)).toEqual(['1', '2'])
  })
  it('mixes props, but keeps the best one when there is no other choice', () => {
    const option = (market: MarketId, chance: number) => ({ market, line: 1, chance, usual: 0.2 })
    const mixed = pickWithVariety([[option('td', 0.8), option('rec', 0.5)], [option('td', 0.7), option('rec', 0.5)], [option('td', 0.6)]])
    expect(mixed.map(({ market }) => market)).toEqual(['td', 'rec', 'td'])
  })
})
