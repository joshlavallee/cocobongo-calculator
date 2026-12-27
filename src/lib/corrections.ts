import type { Game, Leg, Ticket } from '../types.ts'
import { pickText } from './botHistory.ts'
import { DONE, hasMark, isTicketPost, PROBLEM, type DiscordMessage } from './discordTickets.ts'
import type { NflData } from './model/nflFile.ts'
import { draftToLeg, parseProp, readSlip } from './readSlip.ts'
import { weekNumber } from './season.ts'

/** Someone's reply to a ticket, such as "pick 2 is 60+ receiving yards". */
export interface Correction {
  message: DiscordMessage
  /** The post with the ticket. */
  postId: string
  fixes: { pick: number; text: string }[]
}

const FIX = /^\W*(?:pick|leg)\s*#?\s*(\d{1,2})\s*(?:is|=|:|should\s+be|was|to|-)?\s+(.+)$/i

/** Replies to the ticket's post, or to the bot's answer under it. Oldest first, so the latest word wins. */
export function correctionsIn(messages: DiscordMessage[]): Correction[] {
  const byId = new Map(messages.map((message) => [message.id, message]))
  return messages.flatMap((message) => {
    const target = byId.get(message.message_reference?.message_id ?? '')
    if (message.author.bot || !target || isTicketPost(message)) return []
    const post = target.author.bot ? byId.get(target.message_reference?.message_id ?? '') : target
    const fixes = message.content.split('\n').flatMap((line) => { const [, pick, text] = FIX.exec(line) ?? []; return pick && text ? [{ pick: Number(pick), text }] : [] })
    return post && isTicketPost(post) && fixes.length > 0 ? [{ message, postId: post.id, fixes }] : []
  }).sort((first, second) => (BigInt(first.message.id) < BigInt(second.message.id) ? -1 : 1))
}
export const newCorrections = (messages: DiscordMessage[]) => correctionsIn(messages).filter(({ message }) => !hasMark(message, DONE, PROBLEM))

const sameBet = (first: Leg, second: Leg) => first.playerId === second.playerId && first.playerName === second.playerName && first.market === second.market && first.line === second.line && first.isUnder === second.isUnder

/** The ticket with those picks changed, or what couldn't be understood. A fix that is already in place changes nothing. */
export function applyFixes<Kind extends Ticket>(ticket: Kind, fixes: Correction['fixes'], data: NflData, games: Game[]): { ticket: Kind; changed: string[] } | string {
  const legs = [...ticket.legs]
  const changed: string[] = []
  const week = weekNumber(ticket)
  for (const { pick, text } of fixes) {
    const old = legs[pick - 1]
    if (!old) return `there is no pick ${pick}. This ticket has ${legs.length}.`
    const [named] = readSlip(text, data, ticket.season, week).drafts
    const prop = named ?? parseProp(text)
    if (!prop) return `I couldn't read "${text.slice(0, 60)}". Try "pick ${pick} is 60+ receiving yards", with the player's name if that is wrong too.`
    const teams = [old.teamAbbreviation, old.opponentAbbreviation].flatMap((team) => team ?? [])
    const next = draftToLeg({
      id: old.id, playerText: named?.playerText ?? old.playerName, market: prop.market, line: prop.line, ...(prop.isUnder && { isUnder: true }), odds: old.odds, teams, sameGame: null,
    }, data, games, ticket.season, week)
    if (!next) return `I couldn't match pick ${pick} to a player or game.`
    if (!sameBet(old, next)) legs[pick - 1] = next
    changed.push(`pick ${pick} is ${pickText(next)}`)
  }
  return { ticket: { ...ticket, legs }, changed }
}
