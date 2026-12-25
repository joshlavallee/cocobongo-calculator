import type { Leg, Ticket } from '../types.ts'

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
  payout: null,
  legs: [leg()],
  ...changes,
})
