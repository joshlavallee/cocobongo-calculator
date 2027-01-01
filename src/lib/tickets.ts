import type { GameResult, Leg, LegResult, Ticket, TicketResult } from '../types.ts'
import { leftBeforeHalf, type Exit } from './exits.ts'
import { isModelled, isWon, MARKETS } from './model/markets.ts'
import { boostedReturn, combineOdds } from './odds.ts'

/** Void legs drop out, as they do at a sportsbook. One miss loses the ticket. */
export function ticketResult(legs: Pick<Leg, 'result'>[]): TicketResult {
  if (legs.some((leg) => leg.result === 'miss')) return 'loss'
  if (legs.some((leg) => leg.result === 'pending')) return 'pending'
  return legs.some((leg) => leg.result === 'hit') ? 'win' : 'push'
}

/** The group's bet is the same every week, so only what a win pays is recorded. */
export const GROUP_STAKE = 40

/** What the ticket pays if every remaining leg hits. A refunded leg takes its price out of the slip's payout. */
export function ticketPayout({ legs, payout, boost }: Pick<Ticket, 'legs' | 'payout' | 'boost'>): number | null {
  const live = legs.filter((leg) => leg.result !== 'void')
  if (live.length === legs.length) return payout
  const odds = live.flatMap((leg) => leg.odds ?? [])
  return odds.length === live.length ? boostedReturn(GROUP_STAKE * combineOdds(odds), GROUP_STAKE, boost) : null
}

/** The same for someone's own ticket, whose stake is never shown: each refunded leg's price is divided out of the payout. A boost makes that impossible. */
export function personalPayout({ legs, payout, boost }: Pick<Ticket, 'legs' | 'payout' | 'boost'>): number | null {
  const refunded = legs.filter((leg) => leg.result === 'void')
  if (payout === null || refunded.length === 0) return payout
  const odds = refunded.flatMap((leg) => leg.odds ?? [])
  return !boost && refunded.length < legs.length && odds.length === refunded.length ? payout / combineOdds(odds) : null
}

/**
 * Grades one leg. Manual choices always win. A player with no recorded stats is
 * left for review: if they were inactive, most sportsbooks void the leg.
 */
export function gradeLeg(leg: Leg, game: GameResult): Leg {
  if (leg.resultSource === 'manual') return leg
  if (leg.eventId !== game.eventId) return leg
  const settle = (result: LegResult, needsReview = false, actual: number | null = null): Leg => ({
    ...leg,
    result,
    actual,
    needsReview,
    resultSource: result === 'pending' ? null : 'auto',
  })
  if (!game.completed) return settle('pending')
  if (leg.market === 'total' ? game.totalPoints === null : leg.market !== 'sacks' && leg.playerId === null) return leg
  const actual = countIn(leg, game)
  return actual === null ? settle('pending', true) : settle(isWon(leg, actual) ? 'hit' : 'miss', false, actual)
}

/** What a pick has reached in this game's box score so far. Null when the player isn't in it. */
function countIn(leg: Leg, game: GameResult): number | null {
  if (leg.market === 'total') return game.totalPoints
  if (leg.market === 'sacks') {
    // Defenders aren't in the player list, so they are found by name in the box score.
    const defender = Object.keys(game.playerNames).find((id) => game.playerNames[id] === leg.playerName)
    return defender === undefined ? null : (game.sacksByPlayerId[defender] ?? 0)
  }
  if (leg.playerId === null) return null
  if (leg.market !== 'td') {
    const stats = game.statsByPlayerId[leg.playerId]
    return stats ? MARKETS[leg.market].value(stats) : null
  }
  const recorded = game.touchdownsByPlayerId[leg.playerId] ?? 0
  const described =
    // Fumble returns and blocked kicks appear only in the play text, which starts with the scorer.
    game.touchdownDescriptions.filter((description) => description.startsWith(`${leg.playerName} `)).length
  const touchdowns = Math.max(recorded, described)
  return touchdowns === 0 && !(leg.playerId in game.playerNames) ? null : touchdowns
}

/** A pick whose game is being played. Nothing is settled until it ends: yards can still be lost. */
export interface LivePick {
  actual: number
  reached: boolean
  /** An under whose number has already been passed. An under that is still fine only hits when the game ends. */
  isLost: boolean
  statusText: string
}

export function livePick(leg: Leg, games: GameResult[]): LivePick | null {
  const game = games.find(({ eventId, state }) => eventId === leg.eventId && state === 'in')
  if (!game || leg.result !== 'pending') return null
  const actual = countIn(leg, game) ?? 0
  const isPast = actual >= leg.line
  return { actual, reached: isPast && !leg.isUnder, isLost: isPast && leg.isUnder === true, statusText: game.statusText }
}

/** The games being played. One that couldn't be checked this time stays as it last was, or its picks would look like they hadn't started. */
export const gamesInPlay = (checked: GameResult[], before: GameResult[]): GameResult[] =>
  [...checked, ...before.filter(({ eventId }) => !checked.some((game) => game.eventId === eventId))].filter(({ state }) => state === 'in')

/** Where a ticket stands right now. A pick that is already there counts as hit, and an under already passed as missed, even while the game is on. */
export function progressOf(legs: Leg[], liveOf: (leg: Leg) => LivePick | null, now: number) {
  const isHit = (leg: Leg) => leg.result === 'hit' || liveOf(leg)?.reached === true
  const isMissed = (leg: Leg) => leg.result === 'miss' || liveOf(leg)?.isLost === true
  const waiting = legs.filter((leg) => leg.result === 'pending' && !isHit(leg) && !isMissed(leg))
  const notStarted = waiting.filter((leg) => !liveOf(leg) && (leg.kickoff === null || Date.parse(leg.kickoff) > now)).length
  return { hits: legs.filter(isHit).length, playing: waiting.length - notStarted, missed: legs.filter(isMissed).length, notStarted, refunded: legs.filter(({ result }) => result === 'void').length }
}

/** The only pick still open once every other one is in. Null when there is more to wait for, or a miss. Refunds don't count. */
export function lastPick(legs: Leg[], liveOf: (leg: Leg) => LivePick | null): Leg | null {
  const counted = legs.filter(({ result }) => result !== 'void')
  const open = counted.filter((leg) => leg.result !== 'hit' && liveOf(leg)?.reached !== true)
  const [last] = open
  return counted.length > 1 && open.length === 1 && last?.result === 'pending' && liveOf(last)?.isLost !== true ? last : null
}

/** A few words on a ticket: "Won", "3/6 hit", or "In progress" until the first pick is settled either way. */
export function shortStatus(legs: Leg[], liveOf: (leg: Leg) => LivePick | null, now: number): string {
  const result = ticketResult(legs)
  if (result === 'win') return 'Won'
  if (result === 'push') return 'Refunded'
  const { hits, playing, missed, refunded } = progressOf(legs, liveOf, now)
  if (hits + missed > 0) return `${hits}/${legs.length - refunded} hit`
  return playing > 0 ? 'In progress' : 'Placed'
}

export function gradeTicket<Kind extends Ticket>(ticket: Kind, games: GameResult[]): Kind {
  return {
    ...ticket,
    legs: ticket.legs.map((leg) => {
      const game = games.find((candidate) => candidate.eventId === leg.eventId)
      return game ? gradeLeg(leg, game) : leg
    }),
  }
}

/** Results worked out on the page stay when a newer copy of the tickets doesn't have them yet. */
export function keepResults<Kind extends Ticket>(next: Kind[], shown: Kind[]): Kind[] {
  const known = new Map(shown.flatMap(({ legs }) => legs).map((leg) => [leg.id, leg]))
  return next.map((ticket) => ({
    ...ticket,
    legs: ticket.legs.map((leg): Leg => {
      const before = known.get(leg.id)
      const isSame = before?.playerName === leg.playerName && before.eventId === leg.eventId && before.market === leg.market && before.line === leg.line && before.isUnder === leg.isUnder
      return before && isSame && leg.result === 'pending' && before.result !== 'pending'
        ? { ...leg, result: before.result, actual: before.actual, resultSource: before.resultSource, needsReview: before.needsReview } : leg
    }),
  }))
}

/** Finished games with a pick on someone the box score doesn't mention. */
export const eventsToReview = (tickets: Ticket[]): string[] =>
  [...new Set(tickets.flatMap(({ legs }) => legs.flatMap(({ needsReview, eventId, playerId }) => (needsReview && playerId !== null && eventId !== null ? [eventId] : []))))].sort()

/** One snap of any kind keeps a bet alive, so playing without a stat counts as zero: a miss, or a hit for an under. Never getting on the field is a refund. */
export function settleByRoster<Kind extends Ticket>(ticket: Kind, playedIn: Map<string, Map<string, boolean>>): Kind {
  return {
    ...ticket,
    legs: ticket.legs.map((leg): Leg => {
      const played = leg.needsReview && leg.eventId !== null && leg.playerId !== null ? playedIn.get(leg.eventId)?.get(leg.playerId) : undefined
      if (played === undefined) return leg
      return played ? { ...leg, result: isWon(leg, 0) ? 'hit' : 'miss', actual: 0, resultSource: 'auto', needsReview: false } : { ...leg, result: 'void', resultSource: 'auto', needsReview: false }
    }),
  }
}

/** The one exception: someone hurt and gone before halftime is a refund, even though they played. A result the injury didn't decide stands: a pick that had already hit, or an under already passed. */
export function refundEarlyExits<Kind extends Ticket>(ticket: Kind, exitOf: (playerId: string) => Exit | undefined): Kind {
  return {
    ...ticket,
    legs: ticket.legs.map((leg): Leg => {
      const exit = leg.result === (leg.isUnder ? 'hit' : 'miss') && leg.resultSource === 'auto' && leg.playerId !== null ? exitOf(leg.playerId) : undefined
      return exit && leftBeforeHalf(exit) ? { ...leg, result: 'void' } : leg
    }),
  }
}

/** From two hours before kickoff, when teams name who won't play, until the game starts. */
const NAMED = 2 * 3_600_000
export const eventsToConfirm = (tickets: Ticket[], now: number): string[] =>
  [...new Set(tickets.flatMap(({ legs }) => legs.flatMap(({ result, playerId, eventId, kickoff }) => {
    const ahead = kickoff === null ? 0 : Date.parse(kickoff) - now
    return result === 'pending' && playerId !== null && eventId !== null && ahead > 0 && ahead <= NAMED ? [eventId] : []
  })))].sort()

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
