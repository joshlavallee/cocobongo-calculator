import { nextTurnCall } from './discord.ts'
import { watchOpensAt } from './watchTimes.ts'
import type { Game } from '../types.ts'

/** `auto` ran on schedule, `manual` was started by someone, and `update` came along with a change to the site. */
export type Trigger = 'auto' | 'manual' | 'update'
/** The bot's last look for tickets on Discord. */
export interface Check { at: string; trigger: Trigger }

const MINUTE = 60_000
const DAY = 1440 * MINUTE
/** How often the bot looks while games are near. */
export const CHECK_EVERY = 10 * MINUTE
/** The morning publish in site.yml: 13:00 UTC, September to February. */
const MORNING = 13 * 60 * MINUTE
/** A run takes a few minutes to show up, so it isn't late straight away. */
const GRACE = 8 * MINUTE

/** GitHub's own names for what started a run. A run the bot starts itself counts as automatic. */
export const triggerOf = (event: string | undefined, actor: string | undefined): Trigger =>
  event === 'push' ? 'update' : event === 'schedule' || actor === 'github-actions[bot]' ? 'auto' : 'manual'

export function parseCheck(file: unknown): Check | null {
  const { at, trigger } = (file ?? {}) as Partial<Check>
  return typeof at === 'string' && !Number.isNaN(Date.parse(at)) && (trigger === 'auto' || trigger === 'manual' || trigger === 'update') ? { at, trigger } : null
}

export const latestCheck = (checks: (Check | null)[]): Check | null =>
  checks.reduce((latest, check) => (check && (!latest || Date.parse(check.at) > Date.parse(latest.at)) ? check : latest), null)

function nextMorning(now: number): number {
  let morning = Math.floor(now / DAY) * DAY + MORNING
  while (morning <= now || (new Date(morning).getUTCMonth() > 1 && new Date(morning).getUTCMonth() < 8)) morning += DAY
  return morning
}

/** When the bot should look next, by the same rules it runs on. Late once that time has clearly passed. */
export function nextCheck(games: Pick<Game, 'kickoff' | 'completed'>[], last: Check | null, now: number): { at: number; isLate: boolean } {
  const opensAt = watchOpensAt(games, now)
  if (opensAt !== null && opensAt <= now) {
    const at = Math.max(opensAt, last ? Date.parse(last.at) + CHECK_EVERY : opensAt)
    return { at, isLate: now > at + GRACE }
  }
  return { at: Math.min(opensAt ?? Infinity, nextTurnCall(now), nextMorning(now)), isLate: false }
}
