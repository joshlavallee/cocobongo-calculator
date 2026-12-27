import type { Ticket } from '../types.ts'
import { pickText } from './botHistory.ts'
import { formatMoney } from './odds.ts'
import { weekLabel, weekNumber } from './season.ts'
import { isSameTicket, parseNotes, type SlipSource } from './slipTicket.ts'

export const SITE = 'https://joshlavallee.github.io/cocobongo-calculator/'
const DISCORD_EPOCH = 1_420_070_400_000
const LARGEST_PICTURE = 15_000_000
export const PREFIX = 'discord-'
export const DONE = '✅'
export const PROBLEM = '⚠️'

/** The parts of Discord's message object that are used. */
export interface DiscordMessage {
  id: string
  content: string
  author: { id?: string; username?: string; global_name?: string | null; bot?: boolean }
  attachments: { url: string; filename: string; size: number }[]
  /** The message this one replies to. */
  message_reference?: { message_id?: string }
  reactions?: { me: boolean; count?: number; emoji: { name: string | null } }[]
}

/** `isRemoved` takes the bot's own mark off again. */
export interface Reply { messageId: string; emoji: string; content: string | null; isRemoved?: boolean }

/** Only files Discord itself hosts, so a post can't send the job anywhere else. */
export const picturesOf = ({ attachments }: DiscordMessage) => attachments.filter(({ url, filename, size }) =>
  /\.(png|jpe?g|webp)$/i.test(filename) && size <= LARGEST_PICTURE && URL.canParse(url) && new URL(url).protocol === 'https:'
  && ['cdn.discordapp.com', 'media.discordapp.net'].includes(new URL(url).hostname))

/** Typed picks start with a line such as "Ticket" or "Ticket week 17", so ordinary chat is left alone. */
const isTyped = ({ content }: DiscordMessage) => /^\W*ticket\b[^\n]*\n\s*\S/i.test(content)
export const isTicketPost = (message: DiscordMessage) => !message.author.bot && (picturesOf(message).length > 0 || isTyped(message))
const plainEmoji = (emoji: string | null) => emoji?.replace('\uFE0F', '')
/** Without an emoji, whether the bot has answered. Its money bag alone isn't an answer. */
export const hasMark = ({ reactions = [] }: DiscordMessage, ...emojis: string[]) =>
  reactions.some((reaction) => reaction.me && (emojis.length > 0 ? emojis : [DONE, PROBLEM]).some((emoji) => plainEmoji(reaction.emoji.name) === plainEmoji(emoji)))

/** Posts the bot hasn't answered yet. */
export const newPosts = (messages: DiscordMessage[]) => messages.filter((message) => isTicketPost(message) && !hasMark(message))

export const ticketId = (messageId: string) => `${PREFIX}${messageId}`
export const isFromDiscord = ({ id }: Ticket) => id.startsWith(PREFIX)
export const newestFirst = (first: string, second: string) => (BigInt(second) > BigInt(first) ? 1 : -1)
export const postedAt = (messageId: string) => Number(BigInt(messageId) >> 22n) + DISCORD_EPOCH

/** Text beside a picture only names the week or refunds a pick. It never replaces what the picture says. */
export function sourceFrom(message: DiscordMessage, pictureText: string): SlipSource {
  const { text, voided, boost } = parseNotes(message.content)
  const [title = '', ...picks] = text.split('\n')
  return { id: ticketId(message.id), name: title, text: pictureText || picks.join('\n'), voided, boost }
}

/** A boost added to a post later still counts, without reading the picture again. */
export function withNotedBoost<Kind extends Ticket>(ticket: Kind, { content }: DiscordMessage): Kind {
  const { boost } = parseNotes(content)
  return boost === undefined ? ticket : { ...ticket, boost }
}

export type ReadPost<Kind extends Ticket = Ticket> = (message: DiscordMessage) => Promise<{ ticket: Kind; warnings: string[] } | string>
const sameWeek = (first: Ticket, second: Ticket) => first.season === second.season && weekNumber(first) === weekNumber(second)

/**
 * One ticket a week: the folder's if it has one, because someone checked it, and otherwise the newest post.
 * A deleted post takes its ticket with it. Posts older than `since` weren't listed, so theirs stay.
 */
export async function mergePosts(folder: Ticket[], published: Ticket[], messages: DiscordMessage[], since: number, read: ReadPost): Promise<{ tickets: Ticket[]; replies: Reply[] }> {
  const kept: Ticket[] = []
  const replies: Reply[] = []
  const posts = messages.filter((message) => isTicketPost(message) && !hasMark(message, PROBLEM)).sort((first, second) => newestFirst(first.id, second.id))
  for (const message of posts) {
    const isNew = !hasMark(message)
    const saved = published.find(({ id }) => id === ticketId(message.id))
    const result = saved ? { ticket: withNotedBoost(saved, message), warnings: [] } : await read(message)
    if (typeof result === 'string') {
      if (isNew) replies.push({ messageId: message.id, emoji: PROBLEM, content: `I couldn't use this ticket: ${result}\n${HELP}` })
      continue
    }
    const { ticket, warnings } = result
    const inFolder = folder.find((other) => sameWeek(other, ticket))
    const newer = kept.find((other) => sameWeek(other, ticket))
    if (!inFolder && !newer) kept.push(ticket)
    if (!isNew) continue
    const current = inFolder ?? newer
    if (!current) replies.push({ messageId: message.id, emoji: DONE, content: readBack(ticket, warnings) })
    else if (isSameTicket(current, ticket)) replies.push({ messageId: message.id, emoji: DONE, content: null })
    else replies.push({ messageId: message.id, emoji: PROBLEM, content: `The site already has a different ${weekLabel(ticket)} ticket, so I left this one out.` })
  }
  const unlisted = published.filter((ticket) => isFromDiscord(ticket) && postedAt(ticket.id.slice(PREFIX.length)) < since
    && ![...folder, ...kept].some((other) => sameWeek(other, ticket)))
  return { tickets: sortTickets([...folder, ...kept, ...unlisted]), replies }
}

/** When Discord can't be reached, what is already published stays. */
export const keepPublished = (folder: Ticket[], published: Ticket[]) =>
  sortTickets([...folder, ...published.filter((ticket) => isFromDiscord(ticket) && !folder.some((other) => sameWeek(other, ticket)))])

const sortTickets = (tickets: Ticket[]) => tickets.toSorted((first, second) => first.season - second.season || weekNumber(first) - weekNumber(second))

export const HELP = 'Post a clearer picture, or type the picks: start with a line that says "Ticket week 17", then one pick per line, such as "Derrick Henry 80+ rushing yards".'

export const amountOf = ({ legs, payout, boost }: Ticket) => `${legs.length} ${legs.length === 1 ? 'pick' : 'picks'}${payout === null ? '' : `, to win ${formatMoney(payout)}`}${boost ? ` with a ${boost}% profit boost 🚀` : ''}`
export const pickLines = ({ legs }: Ticket) => legs.map((leg, index) => `${index + 1}. ${pickText(leg)}`)

/** Everything the site will show, so anyone can spot a misread pick. */
export function readBack(ticket: Ticket, warnings: string[]): string {
  return [
    `**${weekLabel(ticket)} ticket is on the site.** ${amountOf(ticket)}:`,
    ...pickLines(ticket),
    ...warnings.map((warning) => `${PROBLEM} ${warning}`),
    `If a pick is wrong, reply with the right one, such as "pick 2 is 60+ receiving yards". ${SITE}#/tickets`,
  ].join('\n')
}
