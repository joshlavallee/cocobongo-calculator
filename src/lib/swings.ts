/** How a ticket's chance moved while games were on, saved by the watcher: minutes since 1970, then the chance in thousandths of a percent. */
export type Swings = Record<string, [minute: number, chance: number][]>
export const SCALE = 100_000
const MOST = 150

/** Adds a point when the chance moved enough to see, or when nothing was noted for half an hour. */
export function addSwing(points: Swings[string], minute: number, chance: number): Swings[string] {
  const value = Math.round(chance * SCALE)
  const last = points.at(-1)
  if (last && last[0] >= minute) return points
  if (last && minute - last[0] < 30 && Math.abs(value - last[1]) <= Math.max(last[1] * 0.04, 20)) return points
  const next: Swings[string] = [...points, [minute, value]]
  // Drops every other older point instead of the start of the story.
  return next.length <= MOST ? next : next.filter((_, index) => index >= MOST / 2 || index % 2 === 0)
}

export function parseSwings(file: unknown): Swings {
  if (typeof file !== 'object' || file === null || Array.isArray(file)) return {}
  const isPoint = (point: unknown): point is [number, number] => Array.isArray(point) && point.length === 2 && point.every((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0)
  return Object.fromEntries(Object.entries(file).flatMap(([id, points]) => (Array.isArray(points) ? [[id.slice(0, 80), points.filter(isPoint).slice(-MOST)]] : [])))
}
