import type { Leg, Ticket } from '../types.ts'
import { closeness } from './insights.ts'
import { LEG_MARKETS } from './model/markets.ts'
import { formatPercent } from './odds.ts'
import { weekNumber } from './season.ts'

const listed = (names: string[]) => (names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)
const surname = ({ playerName, market }: Leg) => (market === 'total' ? `the ${playerName} total` : playerName)
/** Below this many picks a habit isn't one yet. */
const HABIT = 10

function results({ legs }: Ticket): string {
  const hits = legs.filter(({ result }) => result === 'hit')
  const settled = legs.filter(({ result }) => result === 'hit' || result === 'miss').length
  if (hits.length === 0) return `None of the ${settled} picks hit.`
  if (hits.length === settled) return `All ${settled} picks hit!`
  return hits.length <= 4 ? `${hits.length} of ${settled} picks hit: ${listed(hits.map(surname))}.` : `${hits.length} of ${settled} picks hit.`
}

function misses({ legs }: Ticket): string | null {
  const missed = legs.filter(({ result }) => result === 'miss')
  if (missed.length === 0) return null
  if (missed.length === 1) return `Only ${surname(missed[0]!)} let us down.`
  const closest = missed.filter(({ market, actual }) => market !== 'td' && market !== 'sacks' && actual !== null)
    .map((leg) => ({ leg, share: closeness(leg, leg.actual!) }))
    .sort((first, second) => second.share - first.share)[0]?.leg
  if (closest) return `The closest miss was ${surname(closest)}, ${closest.isUnder ? `${closest.actual! - closest.line + 0.5} over` : `${closest.line - closest.actual!} short of`} ${closest.isUnder ? closest.line - 0.5 : closest.line} ${LEG_MARKETS[closest.market].unit}.`
  return missed.every(({ market, isUnder }) => market === 'td' && !isUnder) ? `All ${missed.length} misses were players who didn't score.` : null
}

/** What this ticket has in common with the ones before it. */
function habit(ticket: Ticket, tickets: Ticket[]): string | null {
  const soFar = tickets.filter((other) => other.season === ticket.season && weekNumber(other) <= weekNumber(ticket)).flatMap(({ legs }) => legs)
    .filter(({ result }) => result === 'hit' || result === 'miss')
  const again = ticket.legs.filter((leg) => leg.result === 'miss' && leg.playerId !== null).flatMap((leg) => {
    const picks = soFar.filter(({ playerId }) => playerId === leg.playerId)
    return picks.length >= 2 && picks.every(({ result }) => result === 'miss') ? [{ leg, times: picks.length }] : []
  }).sort((first, second) => second.times - first.times)[0]
  if (again) return `That's ${again.times} misses from ${again.times} picks on ${again.leg.playerName} this season.`
  const isScorer = ({ market, isUnder }: Leg) => market === 'td' && !isUnder
  const touchdowns = soFar.filter(isScorer)
  const own = ticket.legs.filter(isScorer).length
  if (touchdowns.length < HABIT || own < ticket.legs.length / 2) return null
  const rate = touchdowns.filter(({ result }) => result === 'hit').length / touchdowns.length
  return `${own === ticket.legs.length ? 'Every pick was a touchdown' : `${own} of the ${ticket.legs.length} picks were touchdowns`}, and those had hit ${formatPercent(rate)} of the time by then.`
}

/** Two or three sentences on a finished ticket. Empty while anything is still being played. */
export function recapOf(ticket: Ticket, tickets: Ticket[]): string {
  if (ticket.legs.some(({ result }) => result === 'pending') || ticket.legs.every(({ result }) => result === 'void')) return ''
  return [results(ticket), misses(ticket), habit(ticket, tickets)].filter(Boolean).join(' ')
}
