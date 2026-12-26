/**
 * Adds the tickets posted on Discord: the group's to public/data/tickets.json, and everyone's own to public/data/personal.json.
 *   npm run discord-tickets             reads new posts. Nothing is posted back yet.
 *   npm run discord-tickets -- watch    around games, looks every 10 minutes and publishes the site when there is a new post. GitHub runs it
 *   npm run discord-tickets -- reply    answers those posts, once the site is published
 * Pictures are never written to disk, and logs never quote a post or name anyone, because the repository's logs are public.
 */
import { readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fetchCurrentScoreboard } from '../src/api/espn.ts'
import { isFromDiscord, keepPublished, mergePosts, newPosts, picturesOf, sourceFrom, ticketId, type DiscordMessage, type ReadPost, type Reply } from '../src/lib/discordTickets.ts'
import { mergePersonal, parsePersonal, type Member, type PersonalFile, type PersonalTicket } from '../src/lib/personalTickets.ts'
import { isTurnCallTime, missingTicketMessage, nextTurnCall, turnCall } from '../src/lib/discord.ts'
import { unpackNfl, type NflFile } from '../src/lib/model/nflFile.ts'
import { PAGE_BREAK } from '../src/lib/readSlip.ts'
import { DISCORD_ACCOUNTS } from '../src/lib/schedule.ts'
import { buildTicket, planTicket } from '../src/lib/slipTicket.ts'
import { parseTicket } from '../src/lib/validate.ts'
import { watchOpensAt } from '../src/lib/watchTimes.ts'
import type { Ticket } from '../src/types.ts'
import { addReaction, canOpenWager, findAccount, listMessages, memberKey, peopleIn, personalChannel, postMessage, sealWager, SEASON_MS, ticketsChannel } from './nfl/discord.ts'

const PUBLISHED = 'https://joshlavallee.github.io/cocobongo-calculator/data'
const personalTarget = new URL('../public/data/personal.json', import.meta.url)
/** Answers wait here until the site is published. */
type WaitingReply = Reply & { isPersonal: boolean }
const counted = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`
const target = new URL('../public/data/tickets.json', import.meta.url)
const waiting = path.join(process.env.RUNNER_TEMP ?? os.tmpdir(), 'coco-bongo-replies.json')
const parseTickets = (file: unknown) => (Array.isArray(file) ? file.flatMap((ticket) => parseTicket(ticket) ?? []) : [])
const reasonOf = (error: unknown) => (error instanceof Error ? error.message : 'Unknown error')

const publishedTickets = async () => {
  const response = await fetch(`${PUBLISHED}/tickets.json?at=${Date.now()}`, { signal: AbortSignal.timeout(30_000) })
  if (!response.ok) throw new Error(`The published tickets couldn't be read (${response.status}).`)
  return parseTickets(await response.json())
}

const publishedPersonal = async (): Promise<PersonalFile> => {
  const response = await fetch(`${PUBLISHED}/personal.json?at=${Date.now()}`, { signal: AbortSignal.timeout(30_000) })
  // Not there before the first publish. Every post is still on Discord, so nothing is lost by starting over.
  if (response.status === 404) return { members: [], tickets: [] }
  if (!response.ok) throw new Error(`The published personal tickets couldn't be read (${response.status}).`)
  return parsePersonal(await response.json())
}

/** Tags whoever's turn it is on Sunday at 10 AM, and asks once more if the early games start without a ticket. Each goes out once a week. */
async function askForTicket(channel: string, messages: DiscordMessage[]) {
  const now = Date.now()
  const published = await publishedTickets()
  const isSent = (opening: string) => messages.some(({ author, content }) => author.bot && content.startsWith(opening))
  const call = turnCall(published, now)
  if (call && !isSent(call.opening)) {
    const account = DISCORD_ACCOUNTS[call.placer]
    // The message still goes out, with a plain name, when the account can't be found.
    const id = account ? await findAccount(channel, account).catch(() => null) : null
    await postMessage(channel, call.write(id ? `<@${id}>` : call.placer), id ? { ping: id } : {})
    console.log(id ? 'Tagged whoever places the ticket.' : 'Called for the ticket, but found nobody to tag.')
  }
  const nudge = missingTicketMessage(published, now)
  if (nudge && !isSent(nudge)) {
    await postMessage(channel, nudge)
    console.log('Asked for the missing ticket.')
  }
}

const MINUTE = 60_000
const PAUSE = 10 * MINUTE
/** GitHub's timers can be hours late, so a run that starts early waits for the games instead of trusting the next one. */
const WAIT_AHEAD = 180 * MINUTE
/** GitHub ends a job at 6 hours. The next run is already queued by then. */
const SHIFT = 330 * MINUTE
const sleep = (time: number) => new Promise((resolve) => setTimeout(resolve, time))

/** New posts in both channels. Trouble in one never hides a post in the other. */
async function countNew(): Promise<number> {
  const recent = Date.now() - 7 * 86_400_000
  let count = 0
  try {
    if (ticketsChannel) {
      const messages = await listMessages(ticketsChannel, recent)
      count = newPosts(messages).length
      // Never from someone's own computer, and never while a post is still waiting to be read.
      if (count === 0 && process.env.GITHUB_ACTIONS) await askForTicket(ticketsChannel, messages)
    }
  } catch (error) { console.warn(reasonOf(error)) }
  try {
    if (personalChannel) count += newPosts(await listMessages(personalChannel, recent)).length
  } catch (error) { console.warn(reasonOf(error)) }
  return count
}

/** Starts the publish, which reads the posts and answers them. */
async function publish() {
  const { GITHUB_TOKEN: key, GITHUB_REPOSITORY: repository } = process.env
  if (!key || !repository) return console.log('Not on GitHub, so nothing was published.')
  const response = await fetch(`https://api.github.com/repos/${repository}/actions/workflows/site.yml/dispatches`, {
    method: 'POST', signal: AbortSignal.timeout(20_000), body: JSON.stringify({ ref: 'main' }),
    headers: { Authorization: `Bearer ${key}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
  })
  console.log(response.ok ? 'Started a publish.' : `The publish couldn't be started (${response.status}).`)
}

/** From an hour before a game until it ends, looks for tickets every 10 minutes. Also looks on Sunday at 10 AM, to tag whoever's turn it is. */
async function watch() {
  if (!ticketsChannel && !personalChannel) return console.log('Discord tickets are not set up.')
  const end = Date.now() + SHIFT
  let wasOpen = false
  while (Date.now() < end) {
    const now = Date.now()
    // Without a schedule, looking is safer than missing a ticket.
    const opensAt = await fetchCurrentScoreboard().then(({ games }) => watchOpensAt(games, now), () => now)
    const isOpen = opensAt !== null && opensAt <= now
    // One last look after the final whistle.
    if (isOpen || wasOpen || isTurnCallTime(now)) {
      const count = await countNew()
      console.log(`${new Date(now).toISOString().slice(11, 16)} UTC: ${counted(count, 'new post')}.`)
      if (count > 0) await publish().catch((error: unknown) => console.warn(reasonOf(error)))
    }
    wasOpen = isOpen
    const next = Math.min(opensAt ?? Infinity, nextTurnCall(now))
    if (isOpen) await sleep(PAUSE)
    else if (next - now <= WAIT_AHEAD) {
      console.log(`Waiting for ${new Date(next).toISOString().slice(11, 16)} UTC.`)
      await sleep(Math.min(next, end) - now)
    } else return console.log(`Nothing until ${new Date(next).toISOString().slice(0, 16).replace('T', ' ')} UTC.`)
  }
  console.log('Handing over to the next run.')
}

async function reply() {
  const replies = await readFile(waiting, 'utf8').then((text) => JSON.parse(text) as WaitingReply[], () => [])
  for (const { messageId, emoji, content, isPersonal } of replies) {
    const channel = isPersonal ? personalChannel : ticketsChannel
    if (!channel) continue
    // The mark comes first: without it, the same post would be answered on every run.
    await addReaction(channel, messageId, emoji)
    if (content) await postMessage(channel, content, { replyTo: messageId })
  }
  await rm(waiting, { force: true })
  console.log(`Answered ${counted(replies.length, 'post')}.`)
}

async function read() {
  await rm(waiting, { force: true })
  // Fails loudly: publishing without the tickets that are already live would remove them.
  const [published, personal] = await Promise.all([publishedTickets(), publishedPersonal()])
  const folder = parseTickets(JSON.parse(await readFile(target, 'utf8'))).filter((ticket) => !isFromDiscord(ticket))
  const data = unpackNfl(JSON.parse(await readFile(new URL('../public/data/nfl.json', import.meta.url), 'utf8')) as NflFile)
  const [{ closeReader, scheduleFor, textInPicture }, { settleTicket }] = await Promise.all([import('./nfl/slips.ts'), import('./nfl/settle.ts')])

  /** The bet in a post, or why it can't be used. */
  const readBet = async (message: DiscordMessage, isPersonal: boolean): Promise<{ ticket: Ticket; stake: number | null; warnings: string[] } | string> => {
    const texts: string[] = []
    for (const { url } of picturesOf(message)) {
      const picture = await fetch(url, { signal: AbortSignal.timeout(30_000) })
      if (!picture.ok) throw new Error(`A picture couldn't be loaded (${picture.status}).`)
      const bytes = Buffer.from(await picture.arrayBuffer())
      try { texts.push(await textInPicture(bytes)) } catch { return "the picture couldn't be opened." }
    }
    const plan = planTicket(sourceFrom(message, texts.join(PAGE_BREAK)), data, { isPersonal })
    if (typeof plan === 'string') return plan
    const built = buildTicket(plan, data, await scheduleFor(plan, data))
    return typeof built === 'string' ? built : { ...built, stake: plan.stake }
  }

  /** Tickets saved before boosts were recorded are looked at once more, only for that. */
  const checkBoosts = async <Kind extends Ticket>(saved: Kind[], messages: DiscordMessage[], isPersonal: boolean): Promise<Kind[]> => {
    const checked: Kind[] = []
    // One at a time, because they share one picture reader.
    for (const ticket of saved) {
      const message = ticket.boost === undefined && messages.find(({ id }) => ticketId(id) === ticket.id)
      const bet = message ? await readBet(message, isPersonal).catch(() => null) : null
      checked.push(bet === null ? ticket : { ...ticket, boost: typeof bet === 'string' ? null : (bet.ticket.boost ?? null) })
    }
    return checked
  }

  const readPost: ReadPost = (message) => readBet(message, false)
  const replies: WaitingReply[] = []

  let tickets: Ticket[] = keepPublished(folder, published)
  if (ticketsChannel) {
    try {
      const since = Date.now() - SEASON_MS
      const messages = await listMessages(ticketsChannel, since)
      const merged = await mergePosts(folder, await checkBoosts(published, messages, false), messages, since, readPost)
      tickets = merged.tickets
      replies.push(...merged.replies.map((answer) => ({ ...answer, isPersonal: false })))
    } catch (error) {
      console.warn(`Discord tickets couldn't be read, so the published ones stay. ${reasonOf(error)}`)
    }
  } else console.log('Discord tickets are not set up.')

  let own = personal
  if (personalChannel) {
    try {
      own = await readPersonal(personalChannel, personal, (message) => readBet(message, true), (saved, messages) => checkBoosts(saved, messages, true), replies)
    } catch (error) {
      console.warn(`Personal tickets couldn't be read, so the published ones stay. ${reasonOf(error)}`)
    }
  } else console.log('Personal tickets are not set up.')
  await writeFile(waiting, JSON.stringify(replies))
  console.log(`${counted(replies.length, 'new post')} to answer.`)
  await closeReader()
  const settled = (await Promise.all(tickets.map((ticket) => (isFromDiscord(ticket) ? settleTicket(ticket, data.season) : { ticket })))).map(({ ticket }) => ticket)
  await writeFile(target, `${JSON.stringify(settled, null, 1)}\n`)
  const settledOwn = await Promise.all(own.tickets.map(async (ticket) => (await settleTicket(ticket, data.season)).ticket))
  await writeFile(personalTarget, `${JSON.stringify({ members: own.members, tickets: settledOwn } satisfies PersonalFile, null, 1)}\n`)
  console.log(`${counted(settledOwn.length, 'personal ticket')} from ${counted(own.members.length, 'person').replace('persons', 'people')}.`)
  console.log(`${counted([...settled, ...settledOwn].filter(({ boost }) => boost).length, 'ticket')} with a profit boost.`)
  console.log(`${settled.length} tickets, ${settled.filter(isFromDiscord).length} from Discord.`)
}

/** Everyone's own tickets, and everyone who could post one. */
async function readPersonal(
  channel: string, published: PersonalFile, readBet: (message: DiscordMessage) => Promise<{ ticket: Ticket; stake: number | null; warnings: string[] } | string>,
  checkBoosts: (saved: PersonalTicket[], messages: DiscordMessage[]) => Promise<PersonalTicket[]>, replies: WaitingReply[],
): Promise<PersonalFile> {
  const since = Date.now() - SEASON_MS
  const messages = await listMessages(channel, since)
  const authors = new Map(messages.flatMap(({ author }) => (author.id && !author.bot ? [[author.id, author] as const] : [])))
  const { names, isComplete } = await peopleIn(channel, [...authors.keys()])
  if (!isComplete) console.log('Only people who have posted are listed. Turn on "Server Members Intent" for the bot to list everyone.')
  const ownerOf = ({ author }: DiscordMessage): Member => ({ id: memberKey(author.id!), name: names.get(author.id!) ?? author.global_name ?? author.username ?? 'Someone' })
  // After the token changes, old wagers can't be opened, so posts that are still listed are read again.
  const usable = published.tickets.filter(({ id, sealedStake }) => sealedStake === null || canOpenWager(sealedStake, id) || !messages.some((message) => ticketId(message.id) === id))
  const merged = await mergePersonal(await checkBoosts(usable, messages), messages, since, async (message) => {
    const bet = await readBet(message)
    return typeof bet === 'string' ? bet : { warnings: bet.warnings, ticket: { ...bet.ticket, sealedStake: bet.stake === null ? null : sealWager(bet.stake, bet.ticket.id), owner: memberKey(message.author.id!) } satisfies PersonalTicket }
  }, ownerOf)
  replies.push(...merged.replies.map((answer) => ({ ...answer, isPersonal: true })))
  const known = new Map<string, string>()
  const owners = new Set(merged.tickets.map(({ owner }) => owner))
  // Someone who left keeps their tickets, so they keep their name too.
  for (const { id, name } of published.members) if (!isComplete || owners.has(id)) known.set(id, name)
  for (const message of messages) if (message.author.id && owners.has(memberKey(message.author.id))) known.set(ownerOf(message).id, ownerOf(message).name)
  for (const [userId, name] of names) known.set(memberKey(userId), name)
  return { members: [...known].map(([id, name]) => ({ id, name: name.slice(0, 40) })).sort((first, second) => first.name.localeCompare(second.name)), tickets: merged.tickets }
}

await ({ watch, reply }[process.argv[2] ?? ''] ?? read)()
