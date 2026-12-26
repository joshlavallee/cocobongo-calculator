/**
 * Adds the tickets posted in the Discord tickets channel to public/data/tickets.json.
 *   npm run discord-tickets             reads new posts. Nothing is posted back yet.
 *   npm run discord-tickets -- check    only says whether there is anything new. GitHub's last one on a Sunday also asks for a missing ticket
 *   npm run discord-tickets -- reply    answers those posts, once the site is published
 * Pictures are never written to disk, and logs never quote a post, because the repository's logs are public.
 */
import { appendFile, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { isFromDiscord, keepPublished, mergePosts, newPosts, picturesOf, sourceFrom, type DiscordMessage, type ReadPost, type Reply } from '../src/lib/discordTickets.ts'
import { missingTicketMessage } from '../src/lib/discord.ts'
import { unpackNfl, type NflFile } from '../src/lib/model/nflFile.ts'
import { PAGE_BREAK } from '../src/lib/readSlip.ts'
import { buildTicket, planTicket } from '../src/lib/slipTicket.ts'
import { parseTicket } from '../src/lib/validate.ts'
import type { Ticket } from '../src/types.ts'
import { addReaction, listMessages, postMessage, SEASON_MS, ticketsChannel } from './nfl/discord.ts'

const PUBLISHED = 'https://joshlavallee.github.io/cocobongo-calculator/data/tickets.json'
const target = new URL('../public/data/tickets.json', import.meta.url)
const waiting = path.join(process.env.RUNNER_TEMP ?? os.tmpdir(), 'coco-bongo-replies.json')
const parseTickets = (file: unknown) => (Array.isArray(file) ? file.flatMap((ticket) => parseTicket(ticket) ?? []) : [])
const reasonOf = (error: unknown) => (error instanceof Error ? error.message : 'Unknown error')

const publishedTickets = async () => {
  const response = await fetch(`${PUBLISHED}?at=${Date.now()}`, { signal: AbortSignal.timeout(30_000) })
  if (!response.ok) throw new Error(`The published tickets couldn't be read (${response.status}).`)
  return parseTickets(await response.json())
}

/** Once a week at most: a late run finds the message the earlier one left. */
async function askForTicket(channel: string, messages: DiscordMessage[]) {
  const content = missingTicketMessage(await publishedTickets(), Date.now())
  if (!content || messages.some((message) => message.author.bot && message.content === content)) return
  await postMessage(channel, content)
  console.log('Asked for the missing ticket.')
}

async function check() {
  let count = 0
  let messages: DiscordMessage[] = []
  // One page is plenty: this runs every few minutes.
  try {
    if (ticketsChannel) messages = await listMessages(ticketsChannel, Date.now() - 7 * 86_400_000)
    count = newPosts(messages).length
    // Never from someone's own computer, and never while a post is still waiting to be read.
    if (ticketsChannel && count === 0 && process.env.GITHUB_EVENT_NAME === 'schedule') await askForTicket(ticketsChannel, messages)
  } catch (error) { console.warn(reasonOf(error)) }
  console.log(ticketsChannel ? `${count} new ${count === 1 ? 'post' : 'posts'}.` : 'Discord tickets are not set up.')
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `new=${count > 0}\n`)
}

async function reply() {
  const replies = await readFile(waiting, 'utf8').then((text) => JSON.parse(text) as Reply[], () => [])
  if (!ticketsChannel) return
  for (const { messageId, emoji, content } of replies) {
    // The mark comes first: without it, the same post would be answered on every run.
    await addReaction(ticketsChannel, messageId, emoji)
    if (content) await postMessage(ticketsChannel, content, messageId)
  }
  await rm(waiting, { force: true })
  console.log(`Answered ${replies.length} ${replies.length === 1 ? 'post' : 'posts'}.`)
}

async function read() {
  await rm(waiting, { force: true })
  // Fails loudly: publishing without the tickets that are already live would remove them.
  const published = await publishedTickets()
  const folder = parseTickets(JSON.parse(await readFile(target, 'utf8'))).filter((ticket) => !isFromDiscord(ticket))
  const data = unpackNfl(JSON.parse(await readFile(new URL('../public/data/nfl.json', import.meta.url), 'utf8')) as NflFile)
  const [{ closeReader, scheduleFor, textInPicture }, { settleTicket }] = await Promise.all([import('./nfl/slips.ts'), import('./nfl/settle.ts')])

  const readPost: ReadPost = async (message) => {
    const texts: string[] = []
    for (const { url } of picturesOf(message)) {
      const picture = await fetch(url, { signal: AbortSignal.timeout(30_000) })
      if (!picture.ok) throw new Error(`A picture couldn't be loaded (${picture.status}).`)
      const bytes = Buffer.from(await picture.arrayBuffer())
      try { texts.push(await textInPicture(bytes)) } catch { return "the picture couldn't be opened." }
    }
    const plan = planTicket(sourceFrom(message, texts.join(PAGE_BREAK)), data)
    return typeof plan === 'string' ? plan : buildTicket(plan, data, await scheduleFor(plan, data))
  }

  let tickets: Ticket[] = keepPublished(folder, published)
  if (ticketsChannel) {
    try {
      const since = Date.now() - SEASON_MS
      const merged = await mergePosts(folder, published, await listMessages(ticketsChannel, since), since, readPost)
      tickets = merged.tickets
      await writeFile(waiting, JSON.stringify(merged.replies))
      console.log(`${merged.replies.length} new ${merged.replies.length === 1 ? 'post' : 'posts'} to answer.`)
    } catch (error) {
      console.warn(`Discord tickets couldn't be read, so the published ones stay. ${reasonOf(error)}`)
    }
  } else console.log('Discord tickets are not set up.')
  await closeReader()
  const settled = (await Promise.all(tickets.map((ticket) => (isFromDiscord(ticket) ? settleTicket(ticket, data.season) : { ticket })))).map(({ ticket }) => ticket)
  await writeFile(target, `${JSON.stringify(settled, null, 1)}\n`)
  console.log(`${settled.length} tickets, ${settled.filter(isFromDiscord).length} from Discord.`)
}

await ({ check, reply }[process.argv[2] ?? ''] ?? read)()
