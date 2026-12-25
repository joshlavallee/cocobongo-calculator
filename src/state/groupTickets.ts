import { fetchJson } from '../api/http.ts'
import { parseTicket } from '../lib/validate.ts'
import type { Ticket } from '../types.ts'

/** Tickets that ship with the site. Live results are kept in memory until the file is next rebuilt. */
export interface GroupTickets { tickets: Ticket[]; failed: boolean }

let state: GroupTickets = { tickets: [], failed: false }
const listeners = new Set<() => void>()

function show(next: GroupTickets) {
  state = next
  listeners.forEach((listener) => listener())
}

async function load(): Promise<GroupTickets> {
  try {
    const file = await fetchJson(`${import.meta.env.BASE_URL}data/tickets.json`)
    const tickets = Array.isArray(file) ? file.map(parseTicket) : [null]
    return { tickets: tickets.filter((ticket) => ticket !== null), failed: tickets.includes(null) }
  } catch {
    return { tickets: [], failed: true }
  }
}

export const groupTickets = {
  /** Never rejects: without the file, the rest of the site still works. */
  ready: load().then(show),
  getSnapshot: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
  update(change: (tickets: Ticket[]) => Ticket[]) {
    show({ ...state, tickets: change(state.tickets) })
  },
}
