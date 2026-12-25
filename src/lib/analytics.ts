import type { Ticket } from '../types.ts'
import { cashStake, potentialPayout, ticketNet, ticketResult } from './tickets.ts'

export interface Summary {
  tickets: number
  wins: number
  losses: number
  pending: number
  wagered: number
  returned: number
  net: number
  roi: number | null
  settledLegs: number
  hits: number
}

export function summarise(tickets: Ticket[]): Summary {
  const results = tickets.map((ticket) => ({ ticket, result: ticketResult(ticket.legs) }))
  const settled = results.filter(({ result }) => result !== 'pending')
  const wagered = settled.reduce((sum, { ticket }) => sum + cashStake(ticket), 0)
  const net = settled.reduce((sum, { ticket }) => sum + ticketNet(ticket), 0)
  const legs = tickets.flatMap((ticket) => ticket.legs)
  const hits = legs.filter((leg) => leg.result === 'hit').length
  return {
    tickets: tickets.length,
    wins: results.filter(({ result }) => result === 'win').length,
    losses: results.filter(({ result }) => result === 'loss').length,
    pending: results.length - settled.length,
    wagered,
    returned: wagered + net,
    net,
    roi: wagered > 0 ? net / wagered : null,
    settledLegs: hits + legs.filter((leg) => leg.result === 'miss').length,
    hits,
  }
}

const ODDS_RANGES = [
  { label: '-300 and shorter', matches: (odds: number) => odds <= -300 },
  { label: '-299 to -150', matches: (odds: number) => odds > -300 && odds <= -150 },
  { label: '-149 to +149', matches: (odds: number) => odds > -150 && odds < 150 },
  { label: '+150 to +299', matches: (odds: number) => odds >= 150 && odds < 300 },
  { label: '+300 to +599', matches: (odds: number) => odds >= 300 && odds < 600 },
  { label: '+600 and longer', matches: (odds: number) => odds >= 600 },
]

export function oddsRangeLabel(odds: number): string {
  return ODDS_RANGES.find((range) => range.matches(odds))?.label ?? 'Unknown'
}

/** Cash on hand: starting money plus settled results, minus stakes still riding. */
export function bankroll(tickets: Ticket[], startingBankroll: number) {
  let balance = startingBankroll
  let atRisk = 0
  let couldReturn = 0
  for (const ticket of tickets) {
    if (ticketResult(ticket.legs) === 'pending') {
      atRisk += cashStake(ticket)
      couldReturn += potentialPayout(ticket) ?? 0
    } else {
      balance += ticketNet(ticket)
    }
  }
  return { balance: balance - atRisk, atRisk, couldReturn }
}

/** The pot after each settled week, oldest first. */
export function fundHistory(tickets: Ticket[], startingBankroll: number) {
  let balance = startingBankroll
  return tickets
    .filter((ticket) => ticketResult(ticket.legs) !== 'pending')
    .toSorted((first, second) => first.season - second.season || first.seasonType - second.seasonType || first.week - second.week || first.createdAt.localeCompare(second.createdAt))
    .map((ticket) => {
      balance += ticketNet(ticket)
      return { ticket, balance }
    })
}
