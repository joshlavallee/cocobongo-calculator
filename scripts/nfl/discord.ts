import type { DiscordMessage } from '../../src/lib/discordTickets.ts'

const API = 'https://discord.com/api/v10'
const PAGE = 100
const token = process.env.DISCORD_BOT_TOKEN
/** Channel ids aren't secret. The token is. */
export const ticketsChannel = token ? process.env.DISCORD_TICKETS_CHANNEL || null : null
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

/** Names must never ping anyone. */
export const postMessage = (channel: string, content: string, replyTo?: string) => call(`/channels/${channel}/messages`, 'POST', {
  content: content.slice(0, 2000), allowed_mentions: { parse: [] },
  ...(replyTo && { message_reference: { message_id: replyTo, fail_if_not_exists: false } }),
})
