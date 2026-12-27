import type { Game, Leg, Ticket, WeekRef } from '../types.ts'
import { lineText } from './describe.ts'
import { BOT_STYLE_IDS, type BotPick, type BotStyle } from './model/bot.ts'

const hasStarted = ({ kickoff }: Leg, now: number) => kickoff !== null && Date.parse(kickoff) <= now
/** Best Bet came first, so its ids don't name a style. */
export const botId = ({ season, seasonType, week }: WeekRef, style: BotStyle = 'best') => `bot-${style === 'best' ? '' : `${style}-`}${season}-${seasonType}-${week}`

export type StyleLegs = Record<BotStyle, Leg[]>
/** One week's saved picks for every style. */
export const legsByStyle = (tickets: Ticket[], ref: WeekRef): StyleLegs =>
  Object.fromEntries(BOT_STYLE_IDS.map((style) => [style, tickets.find(({ id }) => id === botId(ref, style))?.legs ?? []])) as unknown as StyleLegs

export const legFromPick = ({ prop, line, chance }: BotPick): Leg => ({
  id: `bot-${prop.game.id}`, playerId: prop.player.id, playerName: prop.player.name, position: prop.player.position,
  teamAbbreviation: prop.player.team, opponentAbbreviation: prop.opponent.abbreviation, eventId: prop.game.id, kickoff: prop.game.kickoff,
  market: prop.market, line, actual: null, odds: null, modelProbability: Number(chance.toFixed(3)),
  result: 'pending', resultSource: null, needsReview: false,
})

/**
 * Adds this week's picks to the saved ones. A pick can change until its game kicks off, and never after,
 * so the bot can't pick with hindsight. Where two histories disagree about a started game, the first one wins.
 */
export function mergeBotPicks(histories: Ticket[][], current: WeekRef, fresh: Leg[], now: number, style: BotStyle = 'best'): Ticket[] {
  const merged = new Map<string, Ticket>()
  for (const ticket of histories.flat()) {
    const known = merged.get(ticket.id)
    const added = ticket.legs.filter(({ eventId }) => !known?.legs.some((leg) => leg.eventId === eventId))
    merged.set(ticket.id, { ...ticket, legs: [...(known?.legs ?? []), ...added] })
  }
  const id = botId(current, style)
  const locked = (merged.get(id)?.legs ?? []).filter((leg) => hasStarted(leg, now))
  const open = fresh.filter((leg) => !hasStarted(leg, now) && !locked.some(({ eventId }) => eventId === leg.eventId))
  const legs = [...locked, ...open].sort((first, second) => (first.kickoff ?? '').localeCompare(second.kickoff ?? ''))
  merged.delete(id)
  if (legs.length > 0) merged.set(id, { id, ...current, payout: null, legs })
  return [...merged.values()]
}

/** "Emanuel Wilson, 90+ rushing & receiving yards" */
export const pickText = ({ playerName, market, line, isUnder }: Leg) => `${playerName}, ${market === 'td' && line === 1 ? (isUnder ? 'no touchdown' : 'anytime touchdown') : lineText(market, line, isUnder)}`

/** Picks whose games have kicked off, split into those still being played and those that are over. */
export function splitByProgress(started: Leg[], games: Pick<Game, 'id' | 'state'>[]): { playing: Leg[]; complete: Leg[] } {
  const stateOf = new Map(games.map(({ id, state }) => [id, state]))
  const isOver = ({ eventId, result }: Leg) => { const state = stateOf.get(eventId ?? ''); return state ? state === 'post' : result !== 'pending' }
  return { playing: started.filter((leg) => !isOver(leg)), complete: started.filter(isOver) }
}
