import type { LegMarket, StatLine } from './lib/model/markets.ts'
import type { Weather } from './lib/model/projection.ts'

export type Position = 'QB' | 'RB' | 'WR' | 'TE'
export type LegResult = 'pending' | 'hit' | 'miss' | 'void'
export type TicketResult = 'pending' | 'win' | 'loss' | 'push'

export interface WeekRef {
  season: number
  /** ESPN season type: 2 = regular season, 3 = postseason. */
  seasonType: number
  week: number
}

export interface CalendarWeek extends WeekRef {
  label: string
  startDate: string
  endDate: string
}

export interface GameTeam {
  id: string
  abbreviation: string
  name: string
  shortName: string
  logo: string | null
  score: number | null
}

export interface Venue {
  id: string
  name: string
  city: string | null
  indoor: boolean
}

export interface Game extends WeekRef {
  id: string
  kickoff: string
  state: 'pre' | 'in' | 'post'
  completed: boolean
  statusText: string
  venue: Venue | null
  home: GameTeam
  away: GameTeam
  overUnder: number | null
  /** Negative when the home team is favoured. */
  homeSpread: number | null
  oddsProvider: string | null
}

export interface Injury {
  status: string
  detail: string | null
}

export type InjuryReport = Record<string, Injury>

export interface KickoffWeather extends Weather {
  /** WMO weather code at kickoff, for the icon. */
  code: number | null
  /** Chance of rain or snow, 0 to 100. */
  rainChance: number | null
}

export interface GameResult {
  eventId: string
  completed: boolean
  /** Rushing, receiving, return and defensive touchdowns. Passing touchdowns never count. */
  touchdownsByPlayerId: Record<string, number>
  statsByPlayerId: Record<string, StatLine>
  sacksByPlayerId: Record<string, number>
  /** Both teams together. */
  totalPoints: number | null
  playerNames: Record<string, string>
  touchdownDescriptions: string[]
}

export interface Leg {
  id: string
  playerId: string | null
  playerName: string
  position: Position | null
  teamAbbreviation: string | null
  opponentAbbreviation: string | null
  eventId: string | null
  kickoff: string | null
  market: LegMarket
  /** What the player must reach: 60 means "60+", the same as "over 59.5". */
  line: number
  /** What the player finished with, once graded. */
  actual: number | null
  /** Null when only the whole ticket was priced. */
  odds: number | null
  modelProbability: number | null
  member: string | null
  result: LegResult
  resultSource: 'auto' | 'manual' | 'imported' | null
  /** True when the game is over but the player has no recorded stats, so it may be void. */
  needsReview: boolean
}

export interface Ticket extends WeekRef {
  id: string
  createdAt: string
  stake: number
  /** Placed with bonus bets: losing costs nothing, and the payout leaves the stake out. */
  isBonus: boolean
  /** What the sportsbook says a win pays, when it differs from the multiplied odds. */
  quotedPayout: number | null
  /** Who put money in. The stake is split evenly between them. */
  contributors: string[]
  /** Games skipped on purpose, such as "HOU at PHI". */
  boxed: string[]
  /** Group tickets ship with the site, so they can't be changed in the browser. */
  origin: 'app' | 'shared' | 'sample' | 'group'
  legs: Leg[]
}

/** How strongly each part of the algorithm counts. 1 is what the back-test found best. */
export interface Algorithm {
  form: number
  matchup: number
  /** Teammates who are out or back. */
  teammates: number
  /** Opposing starters who are out. */
  defenders: number
  scoring: number
  weather: number
  venue: number
  /** Leaning on the sportsbook's own line. */
  books: number
  /** Leaning on the group's own record. */
  group: number
}

export interface AppData {
  version: 1
  tickets: Ticket[]
  members: string[]
  /** Overrides per season and week. An empty string means "nobody". */
  rotation: Record<string, Record<string, string>>
  startingBankroll: number
  tripGoal: number | null
  /** What each person puts in per week. */
  buyIn: number
  algorithm: Algorithm
}
