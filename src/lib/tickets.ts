import type { GameResult, Leg, LegResult, Ticket, TicketResult } from '../types.ts'
import { isModelled, MARKETS } from './model/markets.ts'
import { combineOdds } from './odds.ts'

/** Void legs drop out, as they do at a sportsbook. One miss loses the ticket. */
export function ticketResult(legs: Pick<Leg, 'result'>[]): TicketResult {
  if (legs.some((leg) => leg.result === 'miss')) return 'loss'
  if (legs.some((leg) => leg.result === 'pending')) return 'pending'
  return legs.some((leg) => leg.result === 'hit') ? 'win' : 'push'
}

/** What the ticket pays if every remaining leg hits, stake included. Null when no price was recorded. */
export function potentialPayout(ticket: Pick<Ticket, 'legs' | 'stake' | 'quotedPayout'>): number | null {
  const live = ticket.legs.filter((leg) => leg.result !== 'void')
  if (live.length === ticket.legs.length && ticket.quotedPayout !== null) return ticket.quotedPayout
  const odds = live.flatMap((leg) => leg.odds ?? [])
  return odds.length === live.length ? ticket.stake * combineOdds(odds) : null
}

/** Real money put in. Bonus bets cost nothing. */
export const cashStake = (ticket: Pick<Ticket, 'stake' | 'isBonus'>) => (ticket.isBonus ? 0 : ticket.stake)

export function ticketNet(ticket: Ticket): number {
  const result = ticketResult(ticket.legs)
  if (result === 'win') return (potentialPayout(ticket) ?? cashStake(ticket)) - cashStake(ticket)
  return result === 'loss' ? 0 - cashStake(ticket) : 0
}

/**
 * Grades one leg. Manual choices always win. A player with no recorded stats is
 * left for review: if they were inactive, most sportsbooks void the leg.
 */
export function gradeLeg(leg: Leg, game: GameResult): Leg {
  if (leg.resultSource === 'manual' || leg.resultSource === 'imported') return leg
  if (leg.eventId !== game.eventId) return leg
  const settle = (result: LegResult, needsReview = false, actual: number | null = null): Leg => ({
    ...leg,
    result,
    actual,
    needsReview,
    resultSource: result === 'pending' ? null : 'auto',
  })
  if (!game.completed) return settle('pending')
  if (leg.market === 'total') return game.totalPoints === null ? leg : settle(game.totalPoints >= leg.line ? 'hit' : 'miss', false, game.totalPoints)
  if (leg.market === 'sacks') {
    // Defenders aren't in the player list, so they are found by name in the box score.
    const defender = Object.keys(game.playerNames).find((id) => game.playerNames[id] === leg.playerName)
    if (defender === undefined) return settle('pending', true)
    const sacks = game.sacksByPlayerId[defender] ?? 0
    return settle(sacks >= leg.line ? 'hit' : 'miss', false, sacks)
  }
  if (leg.playerId === null) return leg
  if (leg.market !== 'td') {
    const stats = game.statsByPlayerId[leg.playerId]
    if (!stats) return settle('pending', true)
    const actual = MARKETS[leg.market].value(stats)
    return settle(actual >= leg.line ? 'hit' : 'miss', false, actual)
  }
  const recorded = game.touchdownsByPlayerId[leg.playerId] ?? 0
  const described =
    // Fumble returns and blocked kicks appear only in the play text, which starts with the scorer.
    game.touchdownDescriptions.filter((description) => description.startsWith(`${leg.playerName} `)).length
  const touchdowns = Math.max(recorded, described)
  if (touchdowns === 0 && !(leg.playerId in game.playerNames)) return settle('pending', true)
  return settle(touchdowns >= leg.line ? 'hit' : 'miss', false, touchdowns)
}

export function gradeTicket(ticket: Ticket, games: GameResult[]): Ticket {
  return {
    ...ticket,
    legs: ticket.legs.map((leg) => {
      const game = games.find((candidate) => candidate.eventId === leg.eventId)
      return game ? gradeLeg(leg, game) : leg
    }),
  }
}

/** Games worth checking: kicked off, with at least one leg still waiting on an automatic result. */
export function eventsToGrade(tickets: Ticket[], now: number): string[] {
  const waiting = tickets
    .flatMap((ticket) => ticket.legs)
    .filter(
      (leg) =>
        leg.result === 'pending' &&
        leg.resultSource === null &&
        !leg.needsReview &&
        (leg.playerId !== null || !isModelled(leg.market)) &&
        leg.eventId !== null &&
        leg.kickoff !== null &&
        Date.parse(leg.kickoff) <= now,
    )
    .map((leg) => leg.eventId as string)
  return [...new Set(waiting)].sort()
}
