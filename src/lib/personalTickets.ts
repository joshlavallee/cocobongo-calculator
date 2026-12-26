import type { Leg, Ticket } from '../types.ts'
import { amountOf, DONE, hasMark, HELP, isFromDiscord, isTicketPost, newestFirst, pickLines, postedAt, PREFIX, PROBLEM, SITE, ticketId, type DiscordMessage, type ReadPost, type Reply } from './discordTickets.ts'
import { expectedChance } from './model/groupRecord.ts'
import { LEG_MARKETS } from './model/markets.ts'
import { weekLabel, weekNumber } from './season.ts'
import { isSameTicket } from './slipTicket.ts'
import { parseTicket } from './validate.ts'

/** Someone's own ticket. The owner is a scrambled account id: it stays the same when they change their name, and doesn't lead back to them. */
export interface PersonalTicket extends Ticket {
  owner: string
  /** The wager, encrypted: this file is public. Only the bot can open it. Null when it couldn't be read. */
  sealedStake: string | null
}
export interface Member { id: string; name: string }
export interface PersonalFile { members: Member[]; tickets: PersonalTicket[] }

const isKey = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{16}$/.test(value)

export function parsePersonal(value: unknown): PersonalFile & { isDamaged: boolean } {
  const { members, tickets } = (typeof value === 'object' && value !== null ? value : {}) as { members?: unknown; tickets?: unknown }
  const people = (Array.isArray(members) ? members : []).flatMap((entry: Partial<Member> | null) => (isKey(entry?.id) && typeof entry.name === 'string' && entry.name ? [{ id: entry.id, name: entry.name.slice(0, 40) }] : []))
  const own = (Array.isArray(tickets) ? tickets : []).flatMap((entry: Partial<PersonalTicket> | null) => {
    const ticket = parseTicket(entry)
    return ticket && isKey(entry?.owner) ? [{ ...ticket, owner: entry.owner, sealedStake: typeof entry.sealedStake === 'string' && /^[\w-]{40,100}$/.test(entry.sealedStake) ? entry.sealedStake : null }] : []
  })
  return { members: people, tickets: own, isDamaged: !Array.isArray(members) || !Array.isArray(tickets) || people.length < members.length || own.length < tickets.length }
}

/* Who can see the channel. */

interface Overwrite { id: string; allow: string; deny: string }
export interface GuildAccess { id: string; ownerId: string; roles: { id: string; permissions: string }[]; overwrites: Overwrite[] }
const ADMINISTRATOR = 1n << 3n
const VIEW_CHANNEL = 1n << 10n

/** Discord's own order: roles, then the channel's rules for everyone, for the member's roles, and for the member. */
export function canView({ id, ownerId, roles, overwrites }: GuildAccess, member: { userId: string; roles: string[] }): boolean {
  if (member.userId === ownerId) return true
  const own = new Set([id, ...member.roles])
  let allowed = roles.filter((role) => own.has(role.id)).reduce((sum, { permissions }) => sum | BigInt(permissions), 0n)
  if (allowed & ADMINISTRATOR) return true
  const apply = (rules: Overwrite[]) => {
    allowed &= ~rules.reduce((sum, { deny }) => sum | BigInt(deny), 0n)
    allowed |= rules.reduce((sum, { allow }) => sum | BigInt(allow), 0n)
  }
  apply(overwrites.filter((rule) => rule.id === id))
  apply(overwrites.filter((rule) => member.roles.includes(rule.id)))
  apply(overwrites.filter((rule) => rule.id === member.userId))
  return (allowed & VIEW_CHANNEL) !== 0n
}

const sortTickets = (tickets: PersonalTicket[]) => tickets.toSorted((first, second) => first.season - second.season || weekNumber(first) - weekNumber(second) || newestFirst(second.id.slice(PREFIX.length), first.id.slice(PREFIX.length)))

/**
 * Every post is a ticket of its own, however many someone places in a week. A second picture of the same bet is left out.
 * A deleted post takes its ticket with it. Posts older than `since` weren't listed, so theirs stay.
 */
export async function mergePersonal(
  published: PersonalTicket[], messages: DiscordMessage[], since: number, read: ReadPost<PersonalTicket>, ownerOf: (message: DiscordMessage) => Member,
): Promise<{ tickets: PersonalTicket[]; replies: Reply[] }> {
  const kept: PersonalTicket[] = []
  const replies: Reply[] = []
  const posts = messages.filter((message) => isTicketPost(message) && !hasMark(message, PROBLEM)).sort((first, second) => newestFirst(second.id, first.id))
  for (const message of posts) {
    const isNew = !hasMark(message)
    const owner = ownerOf(message)
    const saved = published.find(({ id }) => id === ticketId(message.id))
    const result = saved ? { ticket: saved, warnings: [] } : await read(message)
    if (typeof result === 'string') {
      if (isNew) replies.push({ messageId: message.id, emoji: PROBLEM, content: `${plain(owner.name)}, I couldn't use this ticket: ${result}\n${HELP}` })
      continue
    }
    const ticket = { ...result.ticket, owner: owner.id }
    const isCopy = kept.some((other) => other.owner === ticket.owner && isSameTicket(other, ticket))
    if (!isCopy) kept.push(ticket)
    if (isNew) replies.push({ messageId: message.id, emoji: DONE, content: isCopy ? `${plain(owner.name)}, this one is already on the site.` : readBackTo(owner, ticket, result.warnings) })
  }
  const unlisted = published.filter((ticket) => isFromDiscord(ticket) && postedAt(ticket.id.slice(PREFIX.length)) < since)
  return { tickets: sortTickets([...unlisted, ...kept]), replies }
}

/** Names are free text, so nothing in one may change how the message looks. */
const plain = (name: string) => name.replace(/[\\*_~`|>#[\]()<@:-]/g, '\\$&')

export const readBackTo = ({ id, name }: Member, ticket: Ticket, warnings: string[]) => [
  `**${plain(name)}, your ${weekLabel(ticket)} ticket is uploaded.** ${amountOf(ticket)}:`,
  ...pickLines(ticket),
  ...warnings.map((warning) => `${PROBLEM} ${warning}`),
  `If a pick is wrong, delete your post and post a clearer picture. Your tickets and stats: ${SITE}#/personal/${id}`,
].join('\n')

/* What someone tends to pick. */

export interface Habits {
  picks: number
  picksPerTicket: number
  touchdownShare: number
  /** What our estimates, or failing that the odds, gave the average pick. */
  averageChance: number | null
  favourites: { prop: Favourite | null; player: Favourite | null; team: Favourite | null }
}
interface Favourite { label: string; picks: number }

/** The most picked, once it has been picked twice. */
function favourite(legs: Leg[], labelOf: (leg: Leg) => string | null): Favourite | null {
  const [top] = [...Map.groupBy(legs.filter((leg) => labelOf(leg) !== null), (leg) => labelOf(leg)!)].sort(([, first], [, second]) => second.length - first.length)
  return top && top[1].length >= 2 ? { label: top[0], picks: top[1].length } : null
}

/** Counts picks still to be played too: a habit doesn't depend on the result. */
export function habitsOf(tickets: Ticket[]): Habits | null {
  const legs = tickets.flatMap((ticket) => ticket.legs)
  if (legs.length === 0) return null
  const chances = legs.flatMap((leg) => expectedChance(leg) ?? [])
  return {
    picks: legs.length,
    picksPerTicket: legs.length / tickets.length,
    touchdownShare: legs.filter(({ market }) => market === 'td').length / legs.length,
    averageChance: chances.length === 0 ? null : chances.reduce((sum, chance) => sum + chance, 0) / chances.length,
    favourites: {
      prop: favourite(legs, ({ market }) => LEG_MARKETS[market].label),
      player: favourite(legs, ({ market, playerName }) => (market === 'total' ? null : playerName)),
      team: favourite(legs, ({ teamAbbreviation }) => teamAbbreviation),
    },
  }
}
