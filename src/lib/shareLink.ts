import type { Ticket } from '../types.ts'
import { parseTicket } from './validate.ts'

/** The ticket travels inside the link itself, after the #, so it is never sent to a server. */
export function encodeTicket(ticket: Ticket): string {
  const shared = {
    ...ticket,
    id: undefined,
    origin: undefined,
    legs: ticket.legs.map((leg) => ({
      ...leg,
      id: undefined,
      result: undefined,
      actual: undefined,
      resultSource: undefined,
      needsReview: undefined,
      modelProbability:
        leg.modelProbability === null ? undefined : Number(leg.modelProbability.toFixed(4)),
    })),
  }
  const bytes = new TextEncoder().encode(JSON.stringify(shared))
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
}

export function decodeTicket(encoded: string): Ticket | null {
  try {
    const binary = atob(encoded.replaceAll('-', '+').replaceAll('_', '/'))
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0))
    const ticket = parseTicket(JSON.parse(new TextDecoder().decode(bytes)))
    if (!ticket) return null
    // Results are looked up again, never trusted from a link.
    return {
      ...ticket,
      origin: 'shared',
      legs: ticket.legs.map((leg) => ({
        ...leg,
        result: 'pending',
        actual: null,
        resultSource: null,
        needsReview: false,
      })),
    }
  } catch {
    return null
  }
}
