import type { Leg, Ticket } from '../types.ts'
import { expectedChance } from './model/groupRecord.ts'
import type { Member, PersonalTicket } from './personalTickets.ts'
import { placerFor } from './schedule.ts'
import { ticketResult } from './tickets.ts'
import { tallyValue } from './value.ts'

export interface Placed { name: string; ticket: Ticket; isGroup: boolean }

/** Everyone's own tickets, and the group's under whoever placed it. */
export const placedBy = (group: Ticket[], personal: PersonalTicket[], members: Member[], season: number): Placed[] => [
  ...group.flatMap((ticket) => { const name = placerFor(ticket.season, ticket.seasonType, ticket.week); return name ? [{ name, ticket, isGroup: true }] : [] }),
  ...personal.flatMap((ticket) => { const name = members.find(({ id }) => id === ticket.owner)?.name; return name ? [{ name, ticket, isGroup: false }] : [] }),
].filter(({ ticket }) => ticket.season === season)

export interface Row { name: string; tickets: number; won: number; hits: number; picks: number; expected: number; averageBack: number | null }

/** Fewer settled picks than this says nothing yet. */
export const RANKED_AFTER = 5
/** Hits beyond what the picks' own chances called for, per pick. It lets someone who picks long shots compete with someone who plays safe. */
export const beyondExpected = ({ hits, expected, picks }: Row) => (picks === 0 ? 0 : (hits - expected) / picks)

export function standingsOf(placed: Placed[]): Row[] {
  return [...Map.groupBy(placed, ({ name }) => name)].map(([name, own]) => {
    const legs = own.flatMap(({ ticket }) => ticket.legs)
    const settled = legs.flatMap((leg) => { const chance = expectedChance(leg); return chance !== null && (leg.result === 'hit' || leg.result === 'miss') ? [{ leg, chance }] : [] })
    return {
      name, tickets: own.length, won: own.filter(({ ticket }) => ticketResult(ticket.legs) === 'win').length,
      hits: settled.filter(({ leg }) => leg.result === 'hit').length, picks: settled.length, expected: settled.reduce((sum, { chance }) => sum + chance, 0), averageBack: tallyValue(own.map(({ ticket }) => ticket)).averageBack,
    }
  }).sort((first, second) => Number(second.picks >= RANKED_AFTER) - Number(first.picks >= RANKED_AFTER) || beyondExpected(second) - beyondExpected(first) || second.picks - first.picks)
}

export interface Awards {
  longShot: { name: string; leg: Leg; chance: number } | null
  /** Lost by a single pick, with the most money on the line. */
  worstBeat: { name: string; ticket: Ticket; miss: Leg } | null
  loyalist: { name: string; playerName: string; picks: number } | null
}

const highest = <Item>(items: Item[], worth: (item: Item) => number) => items.reduce<Item | null>((best, item) => (best === null || worth(item) > worth(best) ? item : best), null)

export function awardsOf(placed: Placed[], isBum: (playerId: string) => boolean): Awards {
  const legs = placed.flatMap(({ name, ticket }) => ticket.legs.map((leg) => ({ name, leg })))
  const beats = placed.flatMap(({ name, ticket }) => {
    const misses = ticket.legs.filter(({ result }) => result === 'miss')
    const isOver = ticket.legs.every(({ result }) => result !== 'pending')
    // Losing a one or two pick ticket by one pick isn't much of a story.
    return isOver && misses.length === 1 && ticket.legs.length >= 3 ? [{ name, ticket, miss: misses[0]! }] : []
  })
  const loyal = [...Map.groupBy(legs.filter(({ leg }) => leg.playerId !== null && isBum(leg.playerId)), ({ name, leg }) => `${name}|${leg.playerId}`).values()]
    .map((picks) => ({ name: picks[0]!.name, playerName: picks[0]!.leg.playerName, picks: picks.length }))
  return {
    longShot: highest(legs.flatMap(({ name, leg }) => { const chance = expectedChance(leg); return leg.result === 'hit' && chance !== null ? [{ name, leg, chance }] : [] }), ({ chance }) => -chance),
    worstBeat: highest(beats, ({ ticket }) => ticket.payout ?? 0),
    loyalist: highest(loyal.filter(({ picks }) => picks >= 2), ({ picks }) => picks),
  }
}
