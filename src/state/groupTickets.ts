import { realNameOf } from '../lib/schedule.ts'
import { fetchJson } from '../api/http.ts'
import { parsePersonal, type Member, type PersonalTicket } from '../lib/personalTickets.ts'
import { keepResults } from '../lib/tickets.ts'
import { parseTicket } from '../lib/validate.ts'
import type { Ticket } from '../types.ts'

/** Tickets that ship with the site. Live results are kept in memory until the file is next rebuilt. */
export interface GroupTickets { tickets: Ticket[]; failed: boolean }
/** Everyone's own tickets, with everyone who could post one. */
export interface PersonalTickets { tickets: PersonalTicket[]; members: Member[]; failed: boolean }

const parseTickets = (file: unknown): GroupTickets => {
  const tickets = Array.isArray(file) ? file.map(parseTicket) : [null]
  return { tickets: tickets.filter((ticket) => ticket !== null), failed: tickets.includes(null) }
}
const parsePeople = (file: unknown): PersonalTickets => {
  const { tickets, members, isDamaged } = parsePersonal(file)
  const people = members.map((member) => ({ ...member, name: realNameOf(member) })).sort((first, second) => first.name.localeCompare(second.name))
  return { tickets, members: people, failed: isDamaged }
}

function ticketStore<Kind extends Ticket, State extends { tickets: Kind[]; failed: boolean }>(name: string, empty: State, parse: (file: unknown) => State) {
  let state = empty
  let saved = ''
  const listeners = new Set<() => void>()
  const show = (next: State) => {
    state = next
    listeners.forEach((listener) => listener())
  }
  // GitHub lets browsers reuse a file for 10 minutes, which would hide a ticket that was just added. This asks if it changed first.
  const load = async () => {
    const file = await fetchJson(`${import.meta.env.BASE_URL}data/${name}.json`, undefined, 'no-cache')
    const text = JSON.stringify(file)
    if (text === saved) return
    saved = text
    const next = parse(file)
    show({ ...next, tickets: keepResults(next.tickets, state.tickets) })
  }
  return {
    /** Never rejects: without the file, the rest of the site still works. */
    ready: load().catch(() => show({ ...empty, failed: true })),
    /** Picks up new tickets while the page is open. When it can't, what is showing stays. */
    refresh: () => load().catch(() => undefined),
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    update(change: <Same extends Ticket>(ticket: Same) => Same) {
      show({ ...state, tickets: state.tickets.map(change) })
    },
  }
}

export const groupTickets = ticketStore('tickets', { tickets: [], failed: false } as GroupTickets, parseTickets)
/** The bot's picks, saved before each kickoff by scripts/save-bot.ts. */
export const botTickets = ticketStore('bot', { tickets: [], failed: false } as GroupTickets, parseTickets)
/** The same for the bot's other styles, which aren't scored against us. */
export const botStyleTickets = ticketStore('bot-styles', { tickets: [], failed: false } as GroupTickets, parseTickets)
export const personalTickets = ticketStore('personal', { tickets: [], members: [], failed: false } as PersonalTickets, parsePeople)
