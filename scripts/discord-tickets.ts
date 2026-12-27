/**
 * Adds the tickets posted on Discord: the group's to public/data/tickets.json, and everyone's own to public/data/personal.json.
 *   npm run discord-tickets             reads new posts. Nothing is posted back yet.
 *   npm run discord-tickets -- watch    around games, looks every 10 minutes and publishes the site when there is a new post. GitHub runs it
 *   npm run discord-tickets -- reply    answers those posts, once the site is published
 * Pictures are never written to disk, and logs never quote a post or name anyone, because the repository's logs are public.
 */
import './nfl/steady.ts'
import { readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fetchCurrentScoreboard, fetchGameResult, fetchInactives, fetchWeek, fetchWhoPlayed } from '../src/api/espn.ts'
import { ALERT_MARKS, alertsFor } from '../src/lib/alerts.ts'
import { CHECK_EVERY, type Check } from '../src/lib/checks.ts'
import { DONE, hasMark, isFromDiscord, keepPublished, mergePosts, newPosts, picturesOf, PROBLEM, sourceFrom, ticketId, type DiscordMessage, type ReadPost, type Reply } from '../src/lib/discordTickets.ts'
import { canDonate, hasMoneyBag, isOutOfDate, mergePersonal, parsePersonal, readBackTo, saysDonation, type Member, type PersonalFile, type PersonalTicket, withParlayOdds } from '../src/lib/personalTickets.ts'
import { isTurnCallTime, missingTicketMessage, nextTurnCall, turnCall } from '../src/lib/discord.ts'
import { loadSavedHistory } from './nfl/saved.ts'
import { DISCORD_ACCOUNTS } from '../src/lib/schedule.ts'
import { PAGE_BREAK, pricesMatchPayout } from '../src/lib/readSlip.ts'
import { buildTicket, followMoves, hasMisplaced, planTicket, type PlannedTicket } from '../src/lib/slipTicket.ts'
import { eventsToConfirm, eventsToGrade, eventsToReview, gradeTicket, livePick, settleByRoster, ticketResult } from '../src/lib/tickets.ts'
import { parseTicket } from '../src/lib/validate.ts'
import { watchOpensAt } from '../src/lib/watchTimes.ts'
import type { Ticket } from '../src/types.ts'
import { ticketChance } from '../src/lib/live.ts'
import { applyFixes, correctionsIn, newCorrections } from '../src/lib/corrections.ts'
import { addSwing, type Swings } from '../src/lib/swings.ts'
import { refreshChances } from './nfl/chances.ts'
import { loadSwings, shareCheck, shareSwings, startedBy } from './nfl/checks.ts'
import { addReaction, findAccount, listMessages, memberKey, openWager, peopleIn, personalChannel, postMessage, removeReaction, sealWager, SEASON_MS, ticketsChannel } from './nfl/discord.ts'

const PUBLISHED = 'https://joshlavallee.github.io/cocobongo-calculator/data'
/** When the channels were last read, for the site to show. */
const checkTarget = new URL('../public/data/check.json', import.meta.url)
const personalTarget = new URL('../public/data/personal.json', import.meta.url)
interface Bet { ticket: Ticket; stake: number | null; isBalanced: boolean | null; warnings: string[] }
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

/** Posts meant for the shared $5 pool: they say so, or anyone in the channel added a money bag. */
const donationsIn = (messages: DiscordMessage[]) => new Set(messages.filter((message) => saysDonation(message) || hasMoneyBag(message)).map(({ id }) => id))
const isPoolTicket = ({ id, sealedStake }: PersonalTicket, message: DiscordMessage, donations: Set<string>) =>
  donations.has(message.id) && canDonate(sealedStake === null ? null : openWager(sealedStake, id))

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

const SWINGS_LAST = 14 * 1440
let swings: Swings = {}

/** Looks at every ticket in play, and answers its post when it is one pick away, won, dead, or has a player who won't play. */
async function sendAlerts() {
  const now = Date.now()
  const [group, { tickets: personal }] = await Promise.all([publishedTickets(), publishedPersonal()])
  const minute = Math.floor(now / 60_000)
  const next: Swings = Object.fromEntries(Object.entries(swings).filter(([, points]) => minute - (points.at(-1)?.[0] ?? 0) < SWINGS_LAST))
  for (const [channel, tickets] of [[ticketsChannel, group], [personalChannel, personal]] as const) {
    const recent = tickets.filter((ticket) => isFromDiscord(ticket) && ticket.legs.some(({ kickoff }) => kickoff !== null && Math.abs(Date.parse(kickoff) - now) < 86_400_000))
    if (!channel || recent.length === 0) continue
    const games = await Promise.all(eventsToGrade(recent, now).map((eventId) => fetchGameResult(eventId)))
    const graded = recent.map((ticket) => gradeTicket(ticket, games))
    const rosters = await Promise.all(eventsToReview(graded).map(async (eventId) => [eventId, await fetchWhoPlayed(eventId)] as const))
    const inactive = new Set((await Promise.all(eventsToConfirm(recent, now).map((eventId) => fetchInactives(eventId)))).flatMap((ids) => [...ids]))
    const settled = graded.map((ticket) => settleByRoster(ticket, new Map(rosters)))
    for (const ticket of settled) {
      const hasStarted = ticket.legs.some(({ kickoff }) => kickoff !== null && Date.parse(kickoff) <= now)
      // Nothing moves between games, and a finished ticket has told its story.
      if (hasStarted && (ticketResult(ticket.legs) === 'pending' || next[ticket.id])) next[ticket.id] = addSwing(next[ticket.id] ?? [], minute, ticketChance(ticket.legs, (leg) => livePick(leg, games)))
    }
    const about = settled.map((ticket) => ({
      ticket, alerts: alertsFor(ticket, (leg) => livePick(leg, games), new Set(ticket.legs.filter(({ playerId }) => playerId !== null && inactive.has(playerId)).map(({ id }) => id)), now),
    })).filter(({ alerts }) => alerts.length > 0)
    if (about.length === 0) continue
    const posts = new Map((await listMessages(channel, now - 7 * 86_400_000)).map((message) => [ticketId(message.id), message]))
    for (const { ticket, alerts } of about) {
      const message = posts.get(ticket.id)
      for (const { kind, text } of message ? alerts : []) {
        if (hasMark(message!, ALERT_MARKS[kind])) continue
        // The mark comes first: without it, the same news would go out on every look.
        await addReaction(channel, message!.id, ALERT_MARKS[kind])
        await postMessage(channel, `${ALERT_MARKS[kind]} ${text}`, { replyTo: message!.id })
        console.log(`Sent an alert (${kind}).`)
      }
    }
  }
  if (JSON.stringify(next) !== JSON.stringify(swings)) await shareSwings(next)
  swings = next
}

const MINUTE = 60_000
/** Scores move faster than posts, so tickets in play are checked more often than the channels. */
const ALERTS_EVERY = 2 * MINUTE
/** GitHub's timers can be hours late or skipped, so a run that starts early waits for the games instead of trusting the next one. */
const WAIT_AHEAD = 720 * MINUTE
/** GitHub ends a job at 6 hours, so each run starts the next one before that. */
const SHIFT = 330 * MINUTE
const sleep = (time: number) => new Promise((resolve) => setTimeout(resolve, time))

/** New posts in both channels, and saved ones that changed since. Trouble in one never hides a post in the other. */
async function countNew(): Promise<{ count: number; isComplete: boolean }> {
  const recent = Date.now() - 7 * 86_400_000
  let count = 0
  let isComplete = true
  const failed = (error: unknown) => { isComplete = false; console.warn(reasonOf(error)) }
  try {
    if (ticketsChannel) {
      const messages = await listMessages(ticketsChannel, recent)
      count = newPosts(messages).length + newCorrections(messages).length
      // Never from someone's own computer, and never while a post is still waiting to be read.
      if (count === 0 && process.env.GITHUB_ACTIONS) await askForTicket(ticketsChannel, messages)
    }
  } catch (error) { failed(error) }
  try {
    if (personalChannel) {
      const messages = await listMessages(personalChannel, recent)
      const { tickets } = await publishedPersonal()
      const saved = messages.flatMap((message) => tickets.filter(({ id }) => id === ticketId(message.id)).map((ticket) => ({ ticket, message })))
      const donations = donationsIn(messages)
      count += newPosts(messages).length + newCorrections(messages).length + saved.filter(({ ticket, message }) => isOutOfDate(ticket, message, isPoolTicket(ticket, message, donations))).length
    }
  } catch (error) { failed(error) }
  return { count, isComplete }
}

/** Starts another workflow: the publish, which reads the posts and answers them, or the next watch. */
async function start(workflow: 'site' | 'watch') {
  const { GITHUB_TOKEN: key, GITHUB_REPOSITORY: repository } = process.env
  if (!key || !repository) return console.log('Not on GitHub, so nothing was started.')
  const response = await fetch(`https://api.github.com/repos/${repository}/actions/workflows/${workflow}.yml/dispatches`, {
    method: 'POST', signal: AbortSignal.timeout(20_000), body: JSON.stringify({ ref: 'main' }),
    headers: { Authorization: `Bearer ${key}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
  })
  console.log(response.ok ? `Started ${workflow}.` : `Couldn't start ${workflow} (${response.status}).`)
}

/** From an hour before a game until it ends, looks for tickets every 10 minutes. Also looks on Sunday at 10 AM, to tag whoever's turn it is. */
async function watch() {
  if (!ticketsChannel && !personalChannel) return console.log('Discord tickets are not set up.')
  const end = Date.now() + SHIFT
  if (process.env.GITHUB_ACTIONS) swings = await loadSwings()
  let wasOpen = false
  let isFirst = true
  while (Date.now() < end) {
    const now = Date.now()
    // Without a schedule, looking is safer than missing a ticket.
    const opensAt = await fetchCurrentScoreboard().then(({ games }) => watchOpensAt(games, now), () => now)
    const isOpen = opensAt !== null && opensAt <= now
    // One last look after the final whistle.
    if (isOpen || wasOpen || isTurnCallTime(now)) {
      const { count, isComplete } = await countNew()
      // Only the first look belongs to whoever started this. The rest follow the schedule.
      if (isComplete) await shareCheck(isFirst ? startedBy : 'auto', now).catch((error: unknown) => console.warn(reasonOf(error)))
      console.log(`${new Date(now).toISOString().slice(11, 16)} UTC: ${counted(count, 'new or changed post')}.`)
      if (count > 0) await start('site').catch((error: unknown) => console.warn(reasonOf(error)))
    }
    wasOpen = isOpen
    isFirst = false
    const next = Math.min(opensAt ?? Infinity, nextTurnCall(now))
    if (isOpen) {
      // Never from someone's own computer, or two of them would answer.
      for (const until = now + CHECK_EVERY; Date.now() < until; await sleep(Math.min(ALERTS_EVERY, Math.max(0, until - Date.now())))) {
        if (process.env.GITHUB_ACTIONS) await sendAlerts().catch((error: unknown) => console.warn(reasonOf(error)))
      }
    }
    else if (next - now <= WAIT_AHEAD) {
      console.log(`Waiting for ${new Date(next).toISOString().slice(11, 16)} UTC.`)
      await sleep(Math.max(0, Math.min(next, end) - now))
    } else return console.log(`Nothing until ${new Date(next).toISOString().slice(0, 16).replace('T', ' ')} UTC.`)
  }
  console.log('Handing over to the next run.')
  await start('watch').catch((error: unknown) => console.warn(reasonOf(error)))
}

async function reply() {
  const replies = await readFile(waiting, 'utf8').then((text) => JSON.parse(text) as WaitingReply[], () => [])
  for (const { messageId, emoji, content, isPersonal, isRemoved } of replies) {
    const channel = isPersonal ? personalChannel : ticketsChannel
    if (!channel) continue
    if (isRemoved) { await removeReaction(channel, messageId, emoji); continue }
    // The mark comes first: without it, the same post would be answered on every run.
    await addReaction(channel, messageId, emoji)
    if (content) await postMessage(channel, content, { replyTo: messageId })
  }
  await rm(waiting, { force: true })
  console.log(`Answered ${counted(replies.length, 'post')}.`)
}

async function read() {
  const check: Check = { at: new Date().toISOString(), trigger: startedBy }
  let isComplete = true
  await Promise.all([waiting, checkTarget].map((file) => rm(file, { force: true })))
  // Fails loudly: publishing without the tickets that are already live would remove them.
  const [published, personal] = await Promise.all([publishedTickets(), publishedPersonal()])
  const folder = parseTickets(JSON.parse(await readFile(target, 'utf8'))).filter((ticket) => !isFromDiscord(ticket))
  const data = await loadSavedHistory()
  const [{ closeReader, PASS_COUNT, scheduleFor, textInPicture }, { settleTicket }] = await Promise.all([import('./nfl/slips.ts'), import('./nfl/settle.ts')])

  /** The bet in a post, or why it can't be used. */
  const readBet = async (message: DiscordMessage, isPersonal: boolean): Promise<Bet | string> => {
    const pictures: Buffer[] = []
    for (const { url } of picturesOf(message)) {
      const picture = await fetch(url, { signal: AbortSignal.timeout(30_000) })
      if (!picture.ok) throw new Error(`A picture couldn't be loaded (${picture.status}).`)
      pictures.push(Buffer.from(await picture.arrayBuffer()))
    }
    const planFrom = async (pass: number) => {
      const texts: string[] = []
      for (const picture of pictures) texts.push(await textInPicture(picture, pass))
      return planTicket(sourceFrom(message, texts.join(PAGE_BREAK)), data, { isPersonal })
    }
    let plan: PlannedTicket | string
    try {
      plan = await planFrom(0)
      // A missed or misread pick shows up as prices that don't multiply to the payout. Another look often finds it.
      for (let pass = 1; pass < PASS_COUNT && typeof plan !== 'string' && plan.isBalanced === false; pass++) {
        const again = await planFrom(pass)
        if (typeof again !== 'string' && again.isBalanced) plan = again
      }
    } catch { return "the picture couldn't be opened." }
    if (typeof plan === 'string') return plan
    const built = buildTicket(plan, data, await scheduleFor(plan, data))
    return typeof built === 'string' ? built : { ...built, stake: plan.stake, isBalanced: plan.isBalanced }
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

  /** Changes picks people corrected in a reply. In the personal channel, only the ticket's owner can. */
  const correct = async <Kind extends Ticket>(tickets: Kind[], messages: DiscordMessage[], isPersonal: boolean, isOwner: (ticket: Kind, message: DiscordMessage) => boolean): Promise<Kind[]> => {
    const fixed = [...tickets]
    for (const { message, postId, fixes } of correctionsIn(messages)) {
      const isNew = !hasMark(message, DONE, PROBLEM)
      const index = fixed.findIndex(({ id }) => id === ticketId(postId))
      const ticket = fixed[index]
      if (!ticket || hasMark(message, PROBLEM)) continue
      const answer = isOwner(ticket, message) ? applyFixes(ticket, fixes, data, await fetchWeek(ticket)) : 'only whoever posted this ticket can change it.'
      if (typeof answer !== 'string') fixed[index] = answer.ticket
      if (isNew) replies.push({ messageId: message.id, isPersonal, emoji: typeof answer === 'string' ? PROBLEM : DONE, content: typeof answer === 'string' ? `I couldn't change that: ${answer}` : `Fixed: ${answer.changed.join(', and ')}.` })
    }
    return fixed
  }

  const readPost: ReadPost = (message) => readBet(message, false)
  const replies: WaitingReply[] = []

  let tickets: Ticket[] = keepPublished(folder, published)
  if (ticketsChannel) {
    try {
      const since = Date.now() - SEASON_MS
      const messages = await listMessages(ticketsChannel, since)
      const merged = await mergePosts(folder, await checkBoosts(published, messages, false), messages, since, readPost)
      tickets = await correct(merged.tickets, messages, false, () => true)
      replies.push(...merged.replies.map((answer) => ({ ...answer, isPersonal: false })))
    } catch (error) {
      console.warn(`Discord tickets couldn't be read, so the published ones stay. ${reasonOf(error)}`)
      isComplete = false
    }
  } else console.log('Discord tickets are not set up.')

  let own = personal
  if (personalChannel) {
    try {
      own = await readPersonal(personalChannel, personal, (message) => readBet(message, true), (saved, messages) => checkBoosts(saved, messages, true), (tickets, messages) => correct(tickets, messages, true, ({ owner }, { author }) => author.id !== undefined && memberKey(author.id) === owner), replies)
    } catch (error) {
      console.warn(`Personal tickets couldn't be read, so the published ones stay. ${reasonOf(error)}`)
      isComplete = false
    }
  } else console.log('Personal tickets are not set up.')
  await writeFile(waiting, JSON.stringify(replies))
  if (isComplete && (ticketsChannel || personalChannel)) await writeFile(checkTarget, `${JSON.stringify(check)}\n`)
  console.log(`${counted(replies.length, 'new post')} to answer.`)
  await closeReader()
  const settle = async <Kind extends Ticket>(ticket: Kind) => {
    const games = hasMisplaced(ticket, data) ? await fetchWeek(ticket).catch(() => []) : []
    return settleTicket(followMoves(ticket, data, games), data.season)
  }
  /** The published chance is good enough when something here can't be loaded. */
  const withChances = <Kind extends Ticket>(list: Kind[]) => refreshChances(list, data, Date.now()).catch((error: unknown) => { console.warn(`Chances weren't updated. ${reasonOf(error)}`); return list })
  tickets = await withChances(tickets)
  own = { ...own, tickets: await withChances(own.tickets) }
  const settled = (await Promise.all(tickets.map((ticket) => (isFromDiscord(ticket) ? settle(ticket) : { ticket })))).map(({ ticket }) => ticket)
  await writeFile(target, `${JSON.stringify(settled, null, 1)}\n`)
  const settledOwn = (await Promise.all(own.tickets.map(async (ticket) => (await settle(ticket)).ticket)))
    .map((ticket) => withParlayOdds(ticket, ticket.sealedStake === null ? null : openWager(ticket.sealedStake, ticket.id)))
  await writeFile(personalTarget, `${JSON.stringify({ members: own.members, tickets: settledOwn } satisfies PersonalFile, null, 1)}\n`)
  console.log(`${counted(settledOwn.length, 'personal ticket')} from ${counted(own.members.length, 'person').replace('persons', 'people')}.`)
  console.log(`${counted([...settled, ...settledOwn].filter(({ boost }) => boost).length, 'ticket')} with a profit boost.`)
  console.log(`${settled.length} tickets, ${settled.filter(isFromDiscord).length} from Discord.`)
}

/** Everyone's own tickets, and everyone who could post one. */
async function readPersonal(
  channel: string, published: PersonalFile, readBet: (message: DiscordMessage) => Promise<Bet | string>,
  checkBoosts: (saved: PersonalTicket[], messages: DiscordMessage[]) => Promise<PersonalTicket[]>,
  correct: (tickets: PersonalTicket[], messages: DiscordMessage[]) => Promise<PersonalTicket[]>, replies: WaitingReply[],
): Promise<PersonalFile> {
  const since = Date.now() - SEASON_MS
  const messages = await listMessages(channel, since)
  const authors = new Map(messages.flatMap(({ author }) => (author.id && !author.bot ? [[author.id, author] as const] : [])))
  const { names, isComplete } = await peopleIn(channel, [...authors.keys()])
  if (!isComplete) console.log('Only people who have posted are listed. Turn on "Server Members Intent" for the bot to list everyone.')
  const ownerOf = ({ author }: DiscordMessage): Member => ({ id: memberKey(author.id!), name: names.get(author.id!) ?? author.global_name ?? author.username ?? 'Someone' })
  // After the token changes, old wagers can't be opened, so posts that are still listed are read again.
  const usable = published.tickets.filter(({ id, sealedStake }) => sealedStake === null || openWager(sealedStake, id) !== null || !messages.some((message) => ticketId(message.id) === id))
  const donations = donationsIn(messages)
  const messageOf = new Map(messages.map((message) => [ticketId(message.id), message]))
  const checked: PersonalTicket[] = []
  // One at a time, because they share one picture reader.
  for (const ticket of await checkBoosts(usable, messages)) {
    const message = messageOf.get(ticket.id)
    const stake = ticket.sealedStake === null ? null : openWager(ticket.sealedStake, ticket.id)
    const isOff = message && stake !== null && pricesMatchPayout(ticket.legs.map(({ odds }) => odds), stake, ticket.payout, ticket.boost ?? null) === false
    const bet = isOff ? await readBet(message).catch(() => null) : null
    if (!message || !bet || typeof bet === 'string' || !bet.isBalanced) {
      if (isOff) console.log("A saved ticket's prices still don't multiply to its payout.")
      checked.push(ticket)
      continue
    }
    const fixed = { ...ticket, ...bet.ticket }
    checked.push(fixed)
    console.log('Corrected a saved ticket.')
    const owner = ownerOf(message)
    replies.push({ messageId: message.id, emoji: DONE, isPersonal: true, content: `I got this one wrong the first time, so I read it again.\n${readBackTo(owner, fixed, [])}` })
  }
  const saved = checked.map((ticket) => {
    const message = messageOf.get(ticket.id)
    return message ? { ...ticket, isDonation: isPoolTicket(ticket, message, donations) } : ticket
  })
  const merged = await mergePersonal(saved, messages, since, async (message) => {
    const bet = await readBet(message)
    if (typeof bet === 'string') return bet
    const isWanted = donations.has(message.id)
    const isDonation = isWanted && canDonate(bet.stake)
    const warnings = [...bet.warnings, ...(isWanted && bet.stake === null ? ["The wager couldn't be read, so this isn't tagged as a shared $5. Post a picture that shows it."] : [])]
    return { warnings, ticket: { ...bet.ticket, isDonation, sealedStake: bet.stake === null ? null : sealWager(bet.stake, bet.ticket.id), owner: memberKey(message.author.id!) } satisfies PersonalTicket }
  }, ownerOf)
  replies.push(...merged.replies.map((answer) => ({ ...answer, isPersonal: true })))
  const left = merged.tickets.filter(({ id, isDonation }) => !isDonation && donations.has(messageOf.get(id)?.id ?? '')).length
  if (left > 0) console.log(`${counted(left, 'ticket')} marked for the shared pool but not read as $5.`)
  const known = new Map<string, string>()
  const owners = new Set(merged.tickets.map(({ owner }) => owner))
  // Someone who left keeps their tickets, so they keep their name too.
  for (const { id, name } of published.members) if (!isComplete || owners.has(id)) known.set(id, name)
  for (const message of messages) if (message.author.id && owners.has(memberKey(message.author.id))) known.set(ownerOf(message).id, ownerOf(message).name)
  for (const [userId, name] of names) known.set(memberKey(userId), name)
  return { members: [...known].map(([id, name]) => ({ id, name: name.slice(0, 40) })).sort((first, second) => first.name.localeCompare(second.name)), tickets: await correct(merged.tickets, messages) }
}

await ({ watch, reply }[process.argv[2] ?? ''] ?? read)()
