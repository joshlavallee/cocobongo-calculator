import type { Leg, Ticket } from '../types.ts'
import { pickText } from './botHistory.ts'
import { formatMoney } from './odds.ts'
import { lastPick, ticketResult, type LivePick } from './tickets.ts'

/** What the bot says about a ticket while games are on. Each goes out once: its emoji on the post is the note that it did. */
export type AlertKind = 'close' | 'won' | 'lost' | 'out'
export const ALERT_MARKS: Record<AlertKind, string> = { close: '🔥', won: '🎉', lost: '💀', out: '🚑' }
export interface Alert { kind: AlertKind; text: string }

/** Longer than a game. A ticket that died before that is old news. */
const RECENT = 5 * 3_600_000
/** A box score never takes these back. Yards can still be lost. */
const STAYS = new Set<Leg['market']>(['td', 'passTds', 'rec', 'cmp', 'longRec', 'longRush', 'sacks', 'total'])

/** What is worth saying now, most final first. `ruledOut` holds the pick ids of players who won't play. */
export function alertsFor(ticket: Ticket, liveOf: (leg: Leg) => LivePick | null, ruledOut: ReadonlySet<string>, now: number): Alert[] {
  const { legs, payout } = ticket
  const amount = payout === null ? '' : ` for ${formatMoney(payout)}`
  const missed = legs.filter((leg) => leg.result === 'miss' || (liveOf(leg)?.isLost === true && STAYS.has(leg.market)))
  if (missed.length > 0) {
    // The first miss is what killed it, so later ones say nothing new.
    const first = missed.toSorted((one, other) => Date.parse(one.kickoff ?? '') - Date.parse(other.kickoff ?? ''))[0]!
    return first.kickoff !== null && now - Date.parse(first.kickoff) < RECENT ? [{ kind: 'lost', text: `This one's dead${amount}. ${first.playerName} let it down: ${pickText(first)}.` }] : []
  }
  const isSafe = (leg: Leg) => leg.result === 'hit' || (liveOf(leg)?.reached === true && STAYS.has(leg.market))
  const counted = legs.filter(({ result }) => result !== 'void')
  if (ticketResult(legs) === 'win' || (counted.length > 0 && counted.every(isSafe))) {
    const newest = Math.max(...counted.map(({ kickoff }) => Date.parse(kickoff ?? '') || 0))
    return now - newest < RECENT ? [{ kind: 'won', text: `**Every pick hit!** That's a winner${amount}.` }] : []
  }
  const out = legs.filter(({ id, result }) => result === 'pending' && ruledOut.has(id))
  const last = lastPick(legs, liveOf)
  return [
    ...(out.length > 0 ? [{ kind: 'out' as const, text: `${out.map(({ playerName }) => playerName).join(' and ')} ${out.length === 1 ? "isn't" : "aren't"} playing today, so check this ticket in Bet365. A player who never gets on the field is usually a refund.` }] : []),
    ...(last && !ruledOut.has(last.id) ? [{ kind: 'close' as const, text: `**One pick away**${amount}! All that's left is ${pickText(last)}.` }] : []),
  ]
}
