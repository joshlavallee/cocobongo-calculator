import { fetchJson } from '../api/http.ts'
import { parsePersonal, type Member, type PersonalTicket } from '../lib/personalTickets.ts'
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
  return { tickets, members, failed: isDamaged }
}

function ticketStore<Kind extends Ticket, State extends { tickets: Kind[]; failed: boolean }>(name: string, empty: State, parse: (file: unknown) => State) {
  let state = empty
  const listeners = new Set<() => void>()
  const show = (next: State) => {
    state = next
    listeners.forEach((listener) => listener())
  }
  return {
    /** Never rejects: without the file, the rest of the site still works. */
    ready: fetchJson(`${import.meta.env.BASE_URL}data/${name}.json`).then(parse).catch(() => ({ ...empty, failed: true })).then(show),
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
