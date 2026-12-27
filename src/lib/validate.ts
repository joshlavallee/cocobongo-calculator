import type { Algorithm, Leg, Position, Ticket } from '../types.ts'
import { LEG_MARKET_IDS } from './model/markets.ts'

/* Downloaded and saved data is checked field by field before use. */

type Fields = Record<string, unknown>

const asFields = (value: unknown): Fields | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Fields) : null
const text = (value: unknown, maxLength = 80): string | null =>
  typeof value === 'string' && value.length > 0 ? value.slice(0, maxLength) : null
const number = (value: unknown, min: number, max: number): number | null =>
  typeof value === 'number' && value >= min && value <= max ? value : null
const oneOf = <Option extends string>(value: unknown, options: readonly Option[]): Option | null =>
  options.find((option) => option === value) ?? null
const date = (value: unknown): string | null =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null
const digits = (value: unknown): string | null =>
  typeof value === 'string' && /^\d{1,12}$/.test(value) ? value : null

const POSITIONS: readonly Position[] = ['QB', 'RB', 'WR', 'TE']

export const DEFAULT_ALGORITHM: Algorithm = { form: 1, matchup: 1, teammates: 1, defenders: 1, scoring: 1, weather: 1, venue: 1, books: 1, group: 1 }

export function parseAlgorithm(value: unknown): Algorithm {
  const fields = asFields(value) ?? {}
  return Object.fromEntries(
    Object.entries(DEFAULT_ALGORITHM).map(([part, usual]) => [part, number(fields[part], 0, 2) ?? usual]),
  ) as unknown as Algorithm
}

export function parseLeg(value: unknown): Leg | null {
  const fields = asFields(value)
  if (!fields) return null
  const playerName = text(fields.playerName)
  const price = number(fields.odds, -999_999, 999_999)
  const odds = price !== null && Math.abs(price) >= 100 ? price : null
  if (!playerName) return null
  return {
    id: text(fields.id) ?? crypto.randomUUID(),
    playerId: digits(fields.playerId),
    playerName,
    position: oneOf(fields.position, POSITIONS),
    teamAbbreviation: text(fields.teamAbbreviation, 5),
    opponentAbbreviation: text(fields.opponentAbbreviation, 5),
    eventId: digits(fields.eventId),
    kickoff: date(fields.kickoff),
    // Tickets saved before other props existed were all "1 or more touchdowns".
    market: oneOf(fields.market, LEG_MARKET_IDS) ?? 'td',
    line: number(fields.line, 0.5, 1000) ?? 1,
    ...(fields.isUnder === true && { isUnder: true }),
    actual: number(fields.actual, -200, 1000),
    odds,
    modelProbability: number(fields.modelProbability, 0, 1),
    result: oneOf(fields.result, ['pending', 'hit', 'miss', 'void']) ?? 'pending',
    resultSource: oneOf(fields.resultSource, ['auto', 'manual']),
    needsReview: fields.needsReview === true,
  }
}

export function parseTicket(value: unknown): Ticket | null {
  const fields = asFields(value)
  if (!fields || !Array.isArray(fields.legs)) return null
  const legs = fields.legs.slice(0, 25).map(parseLeg)
  const season = number(fields.season, 2000, 2100)
  const week = number(fields.week, 0, 25)
  if (legs.length === 0 || legs.includes(null)) return null
  if (season === null || week === null) return null
  return {
    id: text(fields.id) ?? crypto.randomUUID(),
    season,
    seasonType: number(fields.seasonType, 1, 4) ?? 2,
    week,
    payout: number(fields.payout, 0, 1_000_000_000),
    ...(fields.boost !== undefined && { boost: number(fields.boost, 1, 500) }),
    legs: legs as Leg[],
  }
}
