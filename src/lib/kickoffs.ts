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

const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short' })
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
export const kickoffParts = (kickoff: string | null): { day: string; time: string } =>
  (kickoff === null ? { day: 'Later', time: 'Not set' } : { day: dayFormat.format(new Date(kickoff)), time: timeFormat.format(new Date(kickoff)) })
