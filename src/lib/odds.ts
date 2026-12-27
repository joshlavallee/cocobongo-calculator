/**
 * Accepts American odds ("350", "+350", "-120") or decimal ones ("1.83"), which bet365 often shows.
 * American odds are never between -100 and +100, and only decimal odds have a point.
 */
export function parseAmericanOdds(text: string): number | null {
  const decimal = /^\d{1,4}\.\d{1,3}$/.exec(text.trim())
  if (decimal) return Number(decimal[0]) >= 1.01 ? decimalToAmerican(Number(decimal[0])) : null
  const match = /^([+-]?)(\d{3,6})$/.exec(text.trim())
  if (!match) return null
  const value = Number(match[2]) * (match[1] === '-' ? -1 : 1)
  return Math.abs(value) >= 100 ? value : null
}

export function americanToDecimal(american: number): number {
  return american > 0 ? 1 + american / 100 : 1 + 100 / -american
}

export function decimalToAmerican(decimal: number): number {
  return decimal >= 2 ? Math.round((decimal - 1) * 100) : Math.round(-100 / (decimal - 1))
}

export function impliedProbability(american: number): number {
  return 1 / americanToDecimal(american)
}

export function combineOdds(americanOdds: number[]): number {
  return americanOdds.reduce((product, american) => product * americanToDecimal(american), 1)
}

export function formatAmerican(american: number | null): string {
  if (american === null) return '–'
  return american > 0 ? `+${american.toLocaleString('en-US')}` : american.toLocaleString('en-US')
}

export const ODDS_FORMATS = ['american', 'decimal', 'fractional'] as const
export type OddsFormat = (typeof ODDS_FORMATS)[number]

/** The fractions sportsbooks print, shortest price first. */
const FRACTIONS = '1/100 1/50 1/40 1/33 1/28 1/25 1/20 1/16 1/14 1/12 1/10 1/9 1/8 1/7 1/6 1/5 2/9 1/4 2/7 3/10 1/3 4/11 2/5 4/9 1/2 8/15 4/7 8/13 4/6 8/11 4/5 5/6 9/10 10/11 1/1 11/10 6/5 5/4 11/8 7/5 6/4 8/5 13/8 7/4 9/5 15/8 2/1 11/5 9/4 12/5 5/2 13/5 11/4 3/1 10/3 7/2 4/1 9/2 5/1 11/2 6/1 13/2 7/1 15/2 8/1 17/2 9/1 19/2'
  .split(' ').map((text) => { const [won = 0, staked = 1] = text.split('/').map(Number); return { text, value: won / staked } })

/** Exact when it's a round price such as 23/20, and otherwise the nearest fraction a sportsbook would print. */
function toFraction(american: number): string {
  const value = americanToDecimal(american) - 1
  const nearest = FRACTIONS.reduce((best, fraction) => (Math.abs(Math.log(fraction.value / value)) < Math.abs(Math.log(best.value / value)) ? fraction : best))
  if (Math.abs(nearest.value - value) < 0.001) return nearest.text
  if (value >= 9.75) return `${Math.round(value).toLocaleString('en-US')}/1`
  const twentieths = value * 20
  return value > 1 && Math.abs(twentieths - Math.round(twentieths)) < 0.001 ? `${Math.round(twentieths)}/20` : nearest.text
}

/** Rounded up to a price a sportsbook could show, so typing it back in is never a hair short. */
export function formatAtLeast(decimal: number, format: OddsFormat): string {
  const winnings = decimal - 1
  const up = (value: number) => Math.ceil(value - 1e-9)
  if (format === 'decimal') return (up(decimal * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  if (format === 'fractional') return FRACTIONS.find(({ value }) => value >= winnings - 1e-9)?.text ?? `${up(winnings).toLocaleString('en-US')}/1`
  return formatAmerican(winnings > 100 / 101 ? up(Math.max(1, winnings) * 100) : up(-100 / winnings))
}

/** Decimal odds from a price typed in any style: "+150", "-120", "2.50", "6/4" or "evens". Null if it isn't a price. */
export function parsePrice(text: string, format: OddsFormat): number | null {
  const typed = text.trim().replace(/[\u2212\u2013]/g, '-').replace(/,/g, '')
  if (/^ev(en|ens)?$/i.test(typed)) return 2
  const [, won, staked] = /^(\d{1,4})\s*\/\s*(\d{1,4})$/.exec(typed) ?? []
  if (won && staked) return Number(won) > 0 && Number(staked) > 0 ? 1 + Number(won) / Number(staked) : null
  if (!/^[+-]?\d{1,6}(\.\d{1,3})?$/.test(typed)) return null
  const value = Number(typed)
  // Without a sign, 2.5 can only be decimal, and 150 is American unless the site is showing decimals.
  const isDecimal = /^\d/.test(typed) && (typed.includes('.') || Math.abs(value) < 100 || format === 'decimal')
  if (isDecimal) return value >= 1.01 ? value : null
  return Math.abs(value) >= 100 ? americanToDecimal(value) : null
}

export function formatOdds(american: number | null, format: OddsFormat): string {
  if (american === null || format === 'american') return formatAmerican(american)
  return format === 'decimal' ? americanToDecimal(american).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : toFraction(american)
}

/** Rewrites every American price in a label such as "-299 to -150". */
export const withOddsFormat = (label: string, format: OddsFormat) => label.replace(/[+-]\d{3,}/g, (price) => formatOdds(Number(price), format))

export function formatMoney(amount: number): string {
  const text = Math.abs(amount).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return `${amount < 0 ? '-' : ''}$${text}`
}

export function formatPercent(probability: number | null): string {
  if (probability === null) return '–'
  const percent = probability * 100
  if (percent === 0) return '0%'
  if (percent > 0 && percent < 0.1) return '<0.1%'
  return `${percent.toFixed(percent < 10 ? 1 : 0)}%`
}

/** A profit boost raises the winnings, not the wager that comes back with them. */
export const boostedReturn = (total: number, stake: number, boost: number | null | undefined) => total + (total - stake) * ((boost ?? 0) / 100)
