import { describe, expect, it } from 'vitest'
import { formatAtLeast, ODDS_FORMATS, parsePrice } from './odds.ts'
import { goodFrom, judgePrice } from './value.ts'

describe('parsePrice', () => {
  it('reads every style of price', () => {
    expect(['+150', '150', '2.50', '6/4', '-200', '\u2212200', 'evens', '+1,200'].map((text) => parsePrice(text, 'american'))).toEqual([2.5, 2.5, 2.5, 2.5, 1.5, 1.5, 2, 13])
  })
  it('goes by the style on screen when a number could be either', () => {
    expect([parsePrice('150', 'decimal'), parsePrice('150', 'fractional'), parsePrice('3', 'american')]).toEqual([150, 2.5, 3])
  })
  it('refuses what is not a price', () => {
    expect(['', 'abc', '+50', '-3', '0/4', '4/0', '1', '0.5'].map((text) => parsePrice(text, 'american'))).toEqual(Array(8).fill(null))
  })
})

describe('the price to look for', () => {
  it('is good when typed back in, and one step lower is not', () => {
    for (let percent = 2; percent <= 97; percent++) {
      const chance = percent / 100
      for (const format of ODDS_FORMATS) expect([percent, format, judgePrice(chance, parsePrice(formatAtLeast(goodFrom(chance), format), format)!).price]).toEqual([percent, format, 'good'])
    }
    expect([formatAtLeast(goodFrom(0.5), 'american'), judgePrice(0.5, parsePrice('+109', 'american')!).price]).toEqual(['+110', 'fair'])
  })
  it('calls a price bad when most of the value is gone', () => {
    expect([judgePrice(0.5, 1.6).price, judgePrice(0.5, 1.9).price, judgePrice(0.5, 2.2).price]).toEqual(['bad', 'fair', 'good'])
  })
})
