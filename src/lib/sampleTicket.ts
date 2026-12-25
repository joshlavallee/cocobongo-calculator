import type { Leg, Ticket } from '../types.ts'

/**
 * The one entry in the original betsHistory.json. It looks like placeholder
 * data, so it is offered as an import and never counted unless someone adds it.
 */
const leg = (playerName: string, odds: number, scored: boolean): Leg => ({
  id: `sample-${playerName}`,
  playerId: null,
  playerName,
  position: null,
  teamAbbreviation: null,
  opponentAbbreviation: null,
  eventId: null,
  kickoff: null,
  market: 'td',
  line: 1,
  actual: null,
  odds,
  modelProbability: null,
  member: null,
  result: scored ? 'hit' : 'miss',
  resultSource: 'imported',
  needsReview: false,
})

export const SAMPLE_TICKET: Ticket = {
  id: 'parlay-week13-2025',
  season: 2025,
  seasonType: 2,
  week: 13,
  createdAt: '2025-11-30T18:00:00.000Z',
  stake: 10,
  isBonus: false,
  quotedPayout: null,
  contributors: [],
  boxed: [],
  origin: 'sample',
  legs: [
    leg('Patrick Mahomes', 1200, false),
    leg('Christian McCaffrey', 350, true),
    leg('CeeDee Lamb', 400, false),
  ],
}
