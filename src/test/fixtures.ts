import { DEFAULT_ALGORITHM, DEFAULT_BUY_IN } from '../lib/validate.ts'
import type { AppData, Leg, Ticket } from '../types.ts'

export const leg = (changes: Partial<Leg> = {}): Leg => ({
  id: 'leg-1',
  playerId: '1',
  playerName: 'Test Back',
  position: 'RB',
  teamAbbreviation: 'AAA',
  opponentAbbreviation: 'BBB',
  eventId: '100',
  kickoff: '2026-12-20T18:00Z',
  market: 'td',
  line: 1,
  actual: null,
  odds: 200,
  modelProbability: 0.4,
  member: 'Josh',
  result: 'pending',
  resultSource: null,
  needsReview: false,
  ...changes,
})

export const ticket = (changes: Partial<Ticket> = {}): Ticket => ({
  id: 'ticket-1',
  season: 2026,
  seasonType: 2,
  week: 15,
  createdAt: '2026-12-20T12:00:00.000Z',
  stake: 10,
  isBonus: false,
  quotedPayout: null,
  contributors: [],
  boxed: [],
  origin: 'app',
  legs: [leg()],
  ...changes,
})

export const appData = (changes: Partial<AppData> = {}): AppData => ({
  version: 1,
  tickets: [],
  members: ['Josh', 'Fortin'],
  rotation: {},
  startingBankroll: 0,
  tripGoal: null,
  buyIn: DEFAULT_BUY_IN,
  algorithm: DEFAULT_ALGORITHM,
  ...changes,
})
