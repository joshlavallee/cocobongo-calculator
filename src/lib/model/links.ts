import type { Position } from '../../types.ts'
import type { LegMarket } from './markets.ts'
import file from './links.json' with { type: 'json' }

/* Picks in one game aren't separate bets: a big passing day lifts the receivers too. The links were measured by scripts/fit-model.ts. */

export type Relation = 'same' | 'mate' | 'opp'
const LINKS = new Map(Object.entries(file as Record<string, number>))

export interface Part {
  chance: number
  market: LegMarket
  position: Position | null
  playerId: string | null
  team: string | null
  isUnder?: boolean | undefined
}

export const relationOf = (first: Pick<Part, 'playerId' | 'team'>, second: Pick<Part, 'playerId' | 'team'>): Relation =>
  first.playerId !== null && first.playerId === second.playerId ? 'same' : first.team === second.team ? 'mate' : 'opp'
export const linkKey = (relation: Relation, ...keys: [string, string]) => `${relation}|${keys.sort().join('|')}`

/** From -1 to 1: how strongly two picks in one game rise and fall together. 0 when there is nothing worth counting. */
export function linkBetween(first: Part, second: Part): number {
  const link = LINKS.get(linkKey(relationOf(first, second), `${first.market}:${first.position}`, `${second.market}:${second.position}`)) ?? 0
  return first.isUnder === second.isUnder ? link : -link
}

/** Share of a bell curve below this point. */
export function shareBelow(point: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(point))
  const tail = Math.exp(-point * point / 2) / 2.5066283 * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))))
  return point > 0 ? 1 - tail : tail
}
export function pointFor(share: number): number {
  let [low, high] = [-6, 6]
  for (let step = 0; step < 40; step++) {
    const middle = (low + high) / 2
    if (shareBelow(middle) < share) low = middle
    else high = middle
  }
  return (low + high) / 2
}

/** The chance that both happen, for two linked picks. */
export function bothHappen(first: number, second: number, link: number): number {
  if (first <= 0 || second <= 0) return 0
  if (first >= 1 || second >= 1 || link === 0) return first * second
  const [a, b] = [pointFor(first), pointFor(second)]
  const STEPS = 12
  let total = first * second
  for (let step = 0; step < STEPS; step++) {
    const at = (link * (step + 0.5)) / STEPS
    total += (link / STEPS) * Math.exp(-(a * a - 2 * at * a * b + b * b) / (2 * (1 - at * at))) / (2 * Math.PI * Math.sqrt(1 - at * at))
  }
  return Math.min(first, second, Math.max(0, total))
}

/** Splits a table of links into the weights that turn separate random numbers into linked ones. Null when the links contradict each other. */
function weightsFor(links: number[][]): number[][] | null {
  const weights = links.map((row) => row.map(() => 0))
  for (let row = 0; row < links.length; row++) {
    for (let column = 0; column <= row; column++) {
      let left = links[row]![column]!
      for (let index = 0; index < column; index++) left -= weights[row]![index]! * weights[column]![index]!
      if (row === column) {
        if (left <= 1e-6) return null
        weights[row]![column] = Math.sqrt(left)
      } else weights[row]![column] = left / weights[column]![column]!
    }
  }
  return weights
}

const DRAWS = 3000
/** The same every time, so a chance never flickers while nothing has changed. */
function steadyRandom() {
  let seed = 20_261_227
  return () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647
}

/** The chance that every pick in one game happens. */
export function allHappen(parts: Part[]): number {
  const open = parts.filter(({ chance }) => chance < 1)
  if (open.some(({ chance }) => chance <= 0)) return 0
  if (open.length < 2) return open[0]?.chance ?? 1
  if (open.length === 2) return bothHappen(open[0]!.chance, open[1]!.chance, linkBetween(open[0]!, open[1]!))
  const plain = open.reduce((product, { chance }) => product * chance, 1)
  const links = open.map((first, row) => open.map((second, column) => (row === column ? 1 : linkBetween(first, second))))
  if (links.every((row, index) => row.every((link, column) => index === column || link === 0))) return plain
  let weights = weightsFor(links)
  for (let ease = 0.9; weights === null && ease > 0; ease -= 0.1) weights = weightsFor(links.map((row, index) => row.map((link, column) => (index === column ? 1 : link * ease))))
  if (!weights) return plain
  const points = open.map(({ chance }) => pointFor(chance))
  const random = steadyRandom()
  let happened = 0
  let separate = 0
  for (let draw = 0; draw < DRAWS; draw++) {
    const own = open.map(() => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random()))
    if (own.every((value, index) => value <= points[index]!)) separate++
    if (weights.every((row, index) => row.reduce((sum, weight, column) => sum + weight * own[column]!, 0) <= points[index]!)) happened++
  }
  // Both counts share the same luck, so their ratio is steadier than either.
  return Math.min(...open.map(({ chance }) => chance), separate > 0 ? plain * (happened / separate) : happened / DRAWS)
}
