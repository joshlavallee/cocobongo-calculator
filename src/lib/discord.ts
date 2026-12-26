import type { Ticket } from '../types.ts'
import { pickText } from './botHistory.ts'
import { formatPercent } from './odds.ts'
import { recapOf } from './recap.ts'
import { placerFor } from './schedule.ts'
import { ticketDeadline, weekFromNumber, weekLabel, weekNumber, weekNumberOf } from './season.ts'

const SITE = 'https://joshlavallee.github.io/cocobongo-calculator/'
const DAY = 86_400_000
const easternDay = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' })
const lastKickoff = ({ legs }: Ticket) => Math.max(...legs.map(({ kickoff }) => (kickoff ? Date.parse(kickoff) : 0)))
const latest = (tickets: Ticket[]) => tickets.toSorted((first, second) => second.season - first.season || weekNumber(second) - weekNumber(first))[0]
const score = ({ legs }: Ticket) => {
  const settled = legs.filter(({ result }) => result === 'hit' || result === 'miss')
  return `${settled.filter(({ result }) => result === 'hit').length} of ${settled.length} hit`
}

/** The bot's picks that can still be bet on. */
export function picksMessage(bot: Ticket[], now: number): string | null {
  const ticket = latest(bot)
  const open = ticket?.legs.filter(({ kickoff }) => kickoff !== null && Date.parse(kickoff) > now) ?? []
  if (!ticket || open.length === 0) return null
  const lines = open.map((leg) => `- ${pickText(leg)} (${leg.teamAbbreviation} against ${leg.opponentAbbreviation}): ${formatPercent(leg.modelProbability)}`)
  return `**🤖 CogoBongo Bot Ticket, ${weekLabel(ticket)}**\n${lines.join('\n')}\nWhy these: ${SITE}`
}

/** How the week that just ended went, for us and the bot. */
export function resultsMessage(group: Ticket[], bot: Ticket[], now: number): string | null {
  // By Tuesday the bot already has picks for the week ahead, so look for the last one that is fully played.
  const ticket = latest(bot.filter((candidate) => lastKickoff(candidate) <= now))
  if (!ticket || now - lastKickoff(ticket) > 3 * DAY) return null
  const ours = group.find((other) => other.season === ticket.season && weekNumber(other) === weekNumber(ticket))
  return [
    `**🍑 ${weekLabel(ticket)} results**`,
    ours ? `**Us:** ${recapOf(ours, group) || `${score(ours)} so far.`}` : "**Us:** the ticket isn't on the site yet.",
    `**The bot:** ${score(ticket)}.`,
    `Every pick: ${SITE}#/tickets`,
  ].join('\n')
}

/** Picks go out on Sunday morning and results on Tuesday, once Monday's game is over. */
export function messageFor(group: Ticket[], bot: Ticket[], now: number): string | null {
  const day = easternDay.format(now)
  return day === 'Sun' ? picksMessage(bot, now) : day === 'Tue' ? resultsMessage(group, bot, now) : null
}

const winnipegClock = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Winnipeg', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
/** 1:15 PM, when the last Sunday check for a ticket is due. */
const LAST_CHECK = 13 * 60 + 15

/** Once Sunday's checks are over, a nudge when that week's ticket isn't on the site. Null when there is nothing to say. */
export function missingTicketMessage(published: Ticket[], now: number): string | null {
  const parts = Object.fromEntries(winnipegClock.formatToParts(now).map(({ type, value }) => [type, value]))
  if (parts.weekday !== 'Sun' || Number(parts.hour) * 60 + Number(parts.minute) < LAST_CHECK) return null
  const date = new Date(now)
  const season = date.getUTCMonth() < 7 ? date.getUTCFullYear() - 1 : date.getUTCFullYear()
  const number = weekNumberOf(now, season)
  // The Sunday off before the Super Bowl counts as its week, but nothing is due yet.
  if (number === null || Math.abs(now - ticketDeadline(season, number)) > DAY) return null
  if (published.some((ticket) => ticket.season === season && weekNumber(ticket) === number)) return null
  const week = weekFromNumber(season, number)
  const placer = placerFor(season, week.seasonType, week.week)
  return `**⏰ The ${weekLabel(week)} ticket isn't on the site yet.** ${placer ? `It was ${placer}'s turn to place it. ` : ''}Post the screenshot here and it gets added tomorrow morning.`
}
