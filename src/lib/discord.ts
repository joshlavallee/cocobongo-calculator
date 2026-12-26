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

/**
 * 1:15 PM in Winnipeg, just after the early kickoffs, in minutes of the UTC day.
 * Manitoba has stayed 5 hours behind UTC since it stopped changing its clocks in 2026. Older time zone data doesn't know, so it isn't asked.
 */
const TICKET_IS_LATE = 18 * 60 + 15

/** 10 AM in Winnipeg, when whoever's turn it is gets tagged. */
const TURN_CALL = 15 * 60
const MINUTE = 60_000
const minuteOfDay = (date: Date) => date.getUTCHours() * 60 + date.getUTCMinutes()

/** On a Sunday, the week whose ticket is due and isn't on the site. */
function weekWithoutTicket(published: Ticket[], now: number) {
  const date = new Date(now)
  if (date.getUTCDay() !== 0) return null
  const season = date.getUTCMonth() < 7 ? date.getUTCFullYear() - 1 : date.getUTCFullYear()
  const number = weekNumberOf(now, season)
  // The Sunday off before the Super Bowl counts as its week, but nothing is due yet.
  if (number === null || Math.abs(now - ticketDeadline(season, number)) > DAY) return null
  if (published.some((ticket) => ticket.season === season && weekNumber(ticket) === number)) return null
  const week = weekFromNumber(season, number)
  return { week, placer: placerFor(season, week.seasonType, week.week) }
}

/** Whether it's between the 10 AM call and the late nudge on a Sunday. */
export const isTurnCallTime = (now: number): boolean => {
  const date = new Date(now)
  return date.getUTCDay() === 0 && minuteOfDay(date) >= TURN_CALL && minuteOfDay(date) < TICKET_IS_LATE
}

/** The next Sunday at 10 AM, always ahead of now. */
export function nextTurnCall(now: number): number {
  const date = new Date(now)
  const sunday = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + ((7 - date.getUTCDay()) % 7)) + TURN_CALL * MINUTE
  return sunday > now ? sunday : sunday + 7 * DAY
}

export interface TurnCall {
  /** The same all week, so a second call can be spotted even if the tag changed. */
  opening: string
  /** The name on the placing list. */
  placer: string
  /** Takes the tag, or the plain name when the account can't be found. */
  write: (tag: string) => string
}

/** Tells whoever's turn it is on Sunday morning. Null when the ticket is in, or when the whole group places it. */
export function turnCall(published: Ticket[], now: number): TurnCall | null {
  const due = isTurnCallTime(now) ? weekWithoutTicket(published, now) : null
  if (!due?.placer) return null
  const opening = `**🎟️ ${weekLabel(due.week)} ticket:**`
  return { opening, placer: due.placer, write: (tag) => `${opening} ${tag}, you're up! It's your turn to place it. Once it's in, share it here from My Bets in Bet365, before the early games start.` }
}

/** Once the early games have started on Sunday, a nudge when that week's ticket isn't on the site. Null when there is nothing to say. */
export function missingTicketMessage(published: Ticket[], now: number): string | null {
  const due = minuteOfDay(new Date(now)) >= TICKET_IS_LATE ? weekWithoutTicket(published, now) : null
  if (!due) return null
  return `**⏰ The ${weekLabel(due.week)} ticket isn't on the site yet.** ${due.placer ? `It was ${due.placer}'s turn to place it. ` : ''}Share it here from Bet365 and it gets added. While games are on, that takes about 10 minutes.`
}
