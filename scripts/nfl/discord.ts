import { createHmac } from 'node:crypto'
import type { DiscordMessage } from '../../src/lib/discordTickets.ts'
import { openStake, sealStake } from './seal.ts'
import { isInChannel, type ChannelRule } from '../../src/lib/personalTickets.ts'
import type { DiscordAccount } from '../../src/lib/schedule.ts'

const API = 'https://discord.com/api/v10'
const PAGE = 100
const token = process.env.DISCORD_BOT_TOKEN
/** Channel ids aren't secret. The token is. */
export const ticketsChannel = token ? process.env.DISCORD_TICKETS_CHANNEL || null : null
export const personalChannel = token ? process.env.DISCORD_PERSONAL_CHANNEL || null : null
export const updatesChannel = token ? process.env.DISCORD_UPDATES_CHANNEL || null : null
export const postsChannel = token ? process.env.DISCORD_POSTS_CHANNEL || null : null
/** Far enough back for a whole season. */
export const SEASON_MS = 200 * 86_400_000

async function call(path: string, method = 'GET', body?: unknown): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(`${API}${path}`, {
      method, signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Bot ${token}`, 'User-Agent': 'DiscordBot (https://github.com/joshlavallee/cocobongo-calculator, 1.0)', ...(body !== undefined && { 'Content-Type': 'application/json' }) },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    if (response.ok) return response
    if (response.status !== 429 || attempt === 4) throw new Error(`Discord refused ${method} (${response.status}).`)
    await new Promise((resolve) => setTimeout(resolve, Math.min(Number(response.headers.get('retry-after')) || 1, 30) * 1000))
  }
}

/** Newest first, back to `since`. */
export async function listMessages(channel: string, since: number, pages = 20): Promise<DiscordMessage[]> {
  const messages: DiscordMessage[] = []
  for (let page = 0; page < pages; page++) {
    const before = messages.at(-1)?.id
    const batch = await (await call(`/channels/${channel}/messages?limit=${PAGE}${before ? `&before=${before}` : ''}`)).json() as (DiscordMessage & { timestamp: string })[]
    messages.push(...batch.filter(({ timestamp }) => Date.parse(timestamp) >= since))
    if (batch.length < PAGE || Date.parse(batch.at(-1)!.timestamp) < since) return messages
  }
  // A partial list would look like deleted posts.
  throw new Error('The channel has too many messages to read. Use one just for tickets.')
}

export const addReaction = (channel: string, messageId: string, emoji: string) =>
  call(`/channels/${channel}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}/@me`, 'PUT')

export const removeReaction = (channel: string, messageId: string, emoji: string) =>
  call(`/channels/${channel}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}/@me`, 'DELETE')

/** The accounts that put this emoji on a message. */
export const whoReacted = async (channel: string, messageId: string, emoji: string): Promise<string[]> =>
  (await get<{ id: string }[]>(`/channels/${channel}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}?limit=100`)).map(({ id }) => id)

/** Nobody is ever pinged by accident: only the one account passed as `ping`. */
export const postMessage = (channel: string, content: string, { replyTo, ping }: { replyTo?: string; ping?: string } = {}) => call(`/channels/${channel}/messages`, 'POST', {
  content: content.slice(0, 2000), allowed_mentions: { parse: [], ...(ping && { users: [ping] }) },
  ...(replyTo && { message_reference: { message_id: replyTo, fail_if_not_exists: false } }),
})

/** Always the same for one account, and only the token can make it, so the public site never holds anyone's Discord id. */
export const memberKey = (userId: string) => createHmac('sha256', token!).update(userId).digest('hex').slice(0, 16)

export const sealWager = (stake: number, ticketId: string) => sealStake(stake, ticketId, token!)
export const openWager = (sealed: string, ticketId: string) => openStake(sealed, ticketId, token!)

interface GuildMember { user: { id: string; username: string; global_name?: string | null; bot?: boolean }; nick?: string | null; roles: string[] }
const nameOf = ({ nick, user }: GuildMember) => nick || user.global_name || user.username

const get = async <Shape>(path: string) => await (await call(path)).json() as Shape

async function listMembers(guildId: string): Promise<GuildMember[]> {
  const members: GuildMember[] = []
  for (let page = 0; page < 5; page++) {
    const batch = await get<GuildMember[]>(`/guilds/${guildId}/members?limit=1000&after=${members.at(-1)?.user.id ?? 0}`)
    members.push(...batch)
    if (batch.length < 1000) break
  }
  return members
}

/** The Discord id to tag. Null when nobody matches, or when a name fits more than one person. */
export async function findAccount(channel: string, { key, name }: DiscordAccount): Promise<string | null> {
  const { guild_id: guildId } = await get<{ guild_id: string }>(`/channels/${channel}`)
  const members = (await listMembers(guildId)).filter(({ user }) => !user.bot)
  const byKey = members.find(({ user }) => memberKey(user.id) === key)
  if (byKey) return byKey.user.id
  const byName = members.filter((member) => nameOf(member).toLowerCase() === name.toLowerCase())
  return byName.length === 1 ? byName[0]!.user.id : null
}

export interface ChannelPeople {
  /** Display names in this server, by account id. */
  names: Map<string, string>
  /** False when Discord won't list members, and only those who posted are known. */
  isComplete: boolean
}

async function namesIn(guildId: string, userIds: string[]): Promise<Map<string, string>> {
  const found = await Promise.all([...new Set(userIds)].map((userId) => get<GuildMember>(`/guilds/${guildId}/members/${userId}`).then((member) => [[userId, nameOf(member)] as const], () => [])))
  return new Map(found.flat())
}

/** Display names of the people who posted. Anyone who has left the server is missing. */
export async function namesOf(channel: string, userIds: string[]): Promise<Map<string, string>> {
  if (userIds.length === 0) return new Map()
  const { guild_id: guildId } = await get<{ guild_id: string }>(`/channels/${channel}`)
  return namesIn(guildId, userIds)
}

/** Everyone a channel was shared with. Discord only lists members to bots with "Server Members Intent" turned on. */
export async function peopleIn(channel: string, posters: string[]): Promise<ChannelPeople> {
  const { guild_id: guildId, permission_overwrites: rules } = await get<{ guild_id: string; permission_overwrites: ChannelRule[] }>(`/channels/${channel}`)
  try {
    const members = await listMembers(guildId)
    const people = members.filter(({ user, roles: own }) => !user.bot && isInChannel(guildId, rules, { userId: user.id, roles: own }))
    return { names: new Map(people.map((member) => [member.user.id, nameOf(member)])), isComplete: true }
  } catch {
    return { names: await namesIn(guildId, posters), isComplete: false }
  }
}
