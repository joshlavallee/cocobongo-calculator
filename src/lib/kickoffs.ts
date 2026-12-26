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

/** Which days start open: the next one up, and any other day still to finish with more than two games. In a week that is over, all of them. */
export function startsOpen(days: GameDay[], index: number): boolean {
  const gamesOf = (day: GameDay) => day.slots.flatMap(({ items }) => items)
  const isOver = (day: GameDay) => gamesOf(day).every(({ state }) => state === 'post')
  const next = days.findIndex((day) => !isOver(day))
  return next === -1 || index === next || (!isOver(days[index]!) && gamesOf(days[index]!).length > 2)
}
