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
