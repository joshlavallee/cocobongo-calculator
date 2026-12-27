import { describe, expect, it } from 'vitest'
import { formatOdds, withOddsFormat } from './odds.ts'

describe('writing odds', () => {
  const all = (american: number) => [formatOdds(american, 'american'), formatOdds(american, 'decimal'), formatOdds(american, 'fractional')]
  it('says the same price three ways', () => {
    expect(all(150)).toEqual(['+150', '2.50', '6/4'])
    expect(all(-120)).toEqual(['-120', '1.83', '5/6'])
    expect(all(100)).toEqual(['+100', '2.00', '1/1'])
    expect(all(115)).toEqual(['+115', '2.15', '23/20'])
    expect(all(1200)).toEqual(['+1,200', '13.00', '12/1'])
    expect(all(-2000)).toEqual(['-2,000', '1.05', '1/20'])
  })
  it('stays close to the real price, and handles no price', () => {
    for (let american = -3000; american <= 3000; american += 7) {
      if (Math.abs(american) < 100) continue
      const [won = 0, staked = 1] = formatOdds(american, 'fractional').replace(',', '').split('/').map(Number)
      const value = american > 0 ? american / 100 : 100 / -american
      expect(Math.abs(won / staked / value - 1), String(american)).toBeLessThan(0.13)
    }
    expect(formatOdds(null, 'decimal')).toBe('–')
  })
  it('rewrites ranges', () => { expect(withOddsFormat('-299 to -150', 'decimal')).toBe('1.33 to 1.67') })
})
