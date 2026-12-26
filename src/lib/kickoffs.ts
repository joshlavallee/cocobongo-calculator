import type { Game } from '../types.ts'

export interface KickoffGroup<Item> { kickoff: string | null; items: Item[] }

/** Splits a list by kickoff time, earliest first. Anything without a time goes last. */
export function groupByKickoff<Item>(items: readonly Item[], kickoffOf: (item: Item) => string | null): KickoffGroup<Item>[] {
  const groups = new Map<number, KickoffGroup<Item>>()
  for (const item of items) {
    const kickoff = kickoffOf(item)
    const time = kickoff === null ? Infinity : Date.parse(kickoff)
    const group = groups.get(time)
    if (group) group.items.push(item)
    else groups.set(time, { kickoff, items: [item] })
  }
  return [...groups].sort(([first], [second]) => (first === second ? 0 : first < second ? -1 : 1)).map(([, group]) => group)
}

const format = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })
export const kickoffLabel = (kickoff: string | null): string => (kickoff === null ? 'Time not set' : format.format(new Date(kickoff)))

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
export const timeLabel = (kickoff: string | null): string => (kickoff === null ? 'Not set' : timeFormat.format(new Date(kickoff)))

const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long' })
export interface GameDay { key: string; name: string; slots: KickoffGroup<Game>[] }

/** Games by day, then by kickoff, in the reader's own time zone. */
export function groupByDay(games: readonly Game[]): GameDay[] {
  const days = new Map<string, GameDay>()
  for (const slot of groupByKickoff(games, ({ kickoff }) => kickoff)) {
    const date = new Date(slot.items[0]!.kickoff)
    const key = date.toDateString()
    const day = days.get(key)
    if (day) day.slots.push(slot)
    else days.set(key, { key, name: dayFormat.format(date), slots: [slot] })
  }
  return [...days.values()]
}

/** Only today starts open, along with a late game still being played after midnight. */
export const startsOpen = ({ key, slots }: GameDay, now: number): boolean =>
  key === new Date(now).toDateString() || slots.some(({ items }) => items.some(({ state }) => state === 'in'))
