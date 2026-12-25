import { fetchJson } from '../api/http.ts'
import { parseTicket } from '../lib/validate.ts'
import type { Ticket } from '../types.ts'

/** Tickets that ship with the site. Live results are kept in memory until the file is next rebuilt. */
export interface GroupTickets { tickets: Ticket[]; failed: boolean }

async function load(name: string): Promise<GroupTickets> {
  try {
    const file = await fetchJson(`${import.meta.env.BASE_URL}data/${name}.json`)
    const tickets = Array.isArray(file) ? file.map(parseTicket) : [null]
    return { tickets: tickets.filter((ticket) => ticket !== null), failed: tickets.includes(null) }
  } catch {
    return { tickets: [], failed: true }
  }
}

function ticketStore(name: string) {
  let state: GroupTickets = { tickets: [], failed: false }
  const listeners = new Set<() => void>()
  const show = (next: GroupTickets) => {
    state = next
    listeners.forEach((listener) => listener())
  }
  return {
    /** Never rejects: without the file, the rest of the site still works. */
    ready: load(name).then(show),
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    update(change: (tickets: Ticket[]) => Ticket[]) {
      show({ ...state, tickets: change(state.tickets) })
    },
  }
}

export const groupTickets = ticketStore('tickets')
/** The bot's picks, saved before each kickoff by scripts/save-bot.ts. */
export const botTickets = ticketStore('bot')
