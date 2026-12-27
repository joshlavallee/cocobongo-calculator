import type { Leg, Ticket } from '../types.ts'
import { amountOf, DONE, hasMark, HELP, isFromDiscord, isTicketPost, newestFirst, pickLines, postedAt, PREFIX, PROBLEM, SITE, ticketId, withNotedBoost, type DiscordMessage, type ReadPost, type Reply } from './discordTickets.ts'
import { expectedChance } from './model/groupRecord.ts'
import { propLabel } from './insights.ts'
import { decimalToAmerican } from './odds.ts'
import { weekLabel, weekNumber } from './season.ts'
import { isSameTicket } from './slipTicket.ts'
import { parseTicket } from './validate.ts'

/** Someone's own ticket. The owner is a scrambled account id: it stays the same when they change their name, and doesn't lead back to them. */
export interface PersonalTicket extends Ticket {
  owner: string
  /** The wager, encrypted: this file is public. Only the bot can open it. Null when it couldn't be read. */
  sealedStake: string | null
  /** Entered in the shared $5 pool: if one wins, everyone who entered splits it. */
  isDonation: boolean
}
export interface Member { id: string; name: string }
export interface PersonalFile { members: Member[]; tickets: PersonalTicket[] }

const isKey = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{16}$/.test(value)

const isPrice = (value: unknown): value is number => Number.isInteger(value) && Math.abs(value as number) >= 100

export function parsePersonal(value: unknown): PersonalFile & { isDamaged: boolean } {
  const { members, tickets } = (typeof value === 'object' && value !== null ? value : {}) as { members?: unknown; tickets?: unknown }
  const people = (Array.isArray(members) ? members : []).flatMap((entry: Partial<Member> | null) => (isKey(entry?.id) && typeof entry.name === 'string' && entry.name ? [{ id: entry.id, name: entry.name.slice(0, 40) }] : []))
  const own = (Array.isArray(tickets) ? tickets : []).flatMap((entry: Partial<PersonalTicket> | null) => {
    const ticket = parseTicket(entry)
    return ticket && isKey(entry?.owner) ? [{ ...ticket, owner: entry.owner, sealedStake: typeof entry.sealedStake === 'string' && /^[\w-]{40,100}$/.test(entry.sealedStake) ? entry.sealedStake : null, isDonation: entry.isDonation === true, ...(isPrice(entry.parlayOdds) && { parlayOdds: entry.parlayOdds }) }] : []
  })
  return { members: people, tickets: own, isDamaged: !Array.isArray(members) || !Array.isArray(tickets) || people.length < members.length || own.length < tickets.length }
}

/** Bet365 prints one price for a Same Game Parlay and none for its picks. The payout and the wager give it back, boost included. */
export function withParlayOdds(ticket: PersonalTicket, stake: number | null): PersonalTicket {
  const rest = { ...ticket }
  delete rest.parlayOdds
  const { legs, payout } = ticket
  if (stake === null || !(stake > 0) || payout === null || payout <= stake || legs.length < 2 || legs.some(({ odds }) => odds !== null)) return rest
  const price = decimalToAmerican(payout / stake)
  return isPrice(price) ? { ...rest, parlayOdds: price } : rest
}

/* The shared $5 pool. */

export const MONEY_BAG = '💰'
const POOL_STAKE = 5
/** "donation" or a money bag beside the picture, but not "not a donation". */
export const saysDonation = ({ content }: DiscordMessage) => content.includes(MONEY_BAG) || /(?<!\b(?:no|not|not an?|isn'?t an?)\s+(?:shared\s+)?)\bdonations?\b/i.test(content)
/** Anyone but the bot put a money bag on it. Friends can enter a ticket for whoever posted it. */
export const hasMoneyBag = ({ reactions = [] }: DiscordMessage) => reactions.some(({ me, count = 0, emoji }) => emoji.name === MONEY_BAG && count > (me ? 1 : 0))
/** Only a ticket known to be $5 can enter. At any other wager, a money bag or the word means nothing. */
export const canDonate = (stake: number | null) => stake === POOL_STAKE

/** Whether a saved ticket should change because its post was edited or got a money bag since. */
export const isOutOfDate = (ticket: PersonalTicket, message: DiscordMessage, isDonation: boolean) =>
  ticket.isDonation !== isDonation || withNotedBoost(ticket, message).boost !== ticket.boost

/* Who is in the channel. */

/** A channel's own rule for one role or one member. The server's id stands for everyone. */
export interface ChannelRule { id: string; allow: string; deny: string }
const VIEW_CHANNEL = 1n << 10n
const has = (permissions: string) => (BigInt(permissions) & VIEW_CHANNEL) !== 0n

/**
 * Whether a private channel was shared with this member, by name or through a role.
 * The server's owner and administrators can open every channel, which doesn't make them part of this one.
 */
export function isInChannel(guildId: string, rules: ChannelRule[], member: { userId: string; roles: string[] }): boolean {
  const own = rules.find(({ id }) => id === member.userId)
  if (own && has(own.allow)) return true
  if (own && has(own.deny)) return false
  const isPrivate = rules.some(({ id, deny }) => id === guildId && has(deny))
  return !isPrivate || rules.some(({ id, allow }) => id !== guildId && member.roles.includes(id) && has(allow))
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
    const result = saved ? { ticket: withNotedBoost(saved, message), warnings: [] } : await read(message)
    if (typeof result === 'string') {
      if (isNew) replies.push({ messageId: message.id, emoji: PROBLEM, content: `${plain(owner.name)}, I couldn't use this ticket: ${result}\n${HELP}` })
      continue
    }
    const ticket = { ...result.ticket, owner: owner.id }
    const isCopy = kept.some((other) => other.owner === ticket.owner && isSameTicket(other, ticket))
    if (!isCopy) kept.push(ticket)
    // The bot's own money bag follows the words in the post. Whoever adds one by hand doesn't need a second.
    const isTagged = hasMark(message, MONEY_BAG)
    const shouldTag = ticket.isDonation && !isCopy && saysDonation(message)
    if (shouldTag !== isTagged) replies.push({ messageId: message.id, emoji: MONEY_BAG, content: null, ...(isTagged && { isRemoved: true }) })
    if (isNew) replies.push({ messageId: message.id, emoji: DONE, content: isCopy ? `${plain(owner.name)}, this one is already on the site.` : readBackTo(owner, ticket, result.warnings) })
  }
  const unlisted = published.filter((ticket) => isFromDiscord(ticket) && postedAt(ticket.id.slice(PREFIX.length)) < since)
  return { tickets: sortTickets([...unlisted, ...kept]), replies }
}

/** Names are free text, so nothing in one may change how the message looks. */
const plain = (name: string) => name.replace(/[\\*_~`|>#[\]()<@:-]/g, '\\$&')

export const readBackTo = ({ id, name }: Member, ticket: PersonalTicket, warnings: string[]) => [
  `**${plain(name)}, your ${weekLabel(ticket)} ticket is uploaded.** ${amountOf(ticket)}:`,
  ...pickLines(ticket),
  ...(ticket.isDonation ? [`${MONEY_BAG} It counts as your shared $5.`] : []),
  ...warnings.map((warning) => `${PROBLEM} ${warning}`),
  `If a pick is wrong, reply with the right one, such as "pick 2 is 60+ receiving yards". Your tickets and stats: ${SITE}#/personal/${id}`,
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
    touchdownShare: legs.filter(({ market, isUnder }) => market === 'td' && !isUnder).length / legs.length,
    averageChance: chances.length === 0 ? null : chances.reduce((sum, chance) => sum + chance, 0) / chances.length,
    favourites: {
      prop: favourite(legs, propLabel),
      player: favourite(legs, ({ market, playerName }) => (market === 'total' ? null : playerName)),
      team: favourite(legs, ({ teamAbbreviation }) => teamAbbreviation),
    },
  }
}
