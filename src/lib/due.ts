import { isLongest, MARKETS, type MarketId, type StatLine } from './model/markets.ts'
import type { NflData, PlayerHistory, PlayerLog } from './model/nflFile.ts'
import type { GameLog } from './model/projection.ts'

/** How many games a slump has to last, and how many before it show what is normal. */
export const COLD_GAMES = 3
export const USUAL_GAMES = 6
/** Of the games before the slump, how many had to reach the line. A touchdown in half of them is already a lot. */
const STEADY = 5
const STEADY_TOUCHDOWNS = 3
/** "Usual" means most of a typical game, so one yard short isn't a slump. */
const MOST = 0.8
/** Below this share of the old workload, the player has lost the job rather than gone cold. */
const KEPT_ROLE = 0.7

/** What happened next, on every game from 2022 to week 16 of 2026 that this rule would have tagged. */
export const DUE_RECORD = { touchdowns: { games: 267, reached: 0.25 }, others: { games: 81, reached: 0.47 } } as const
export const dueRecord = (market: MarketId) => (market === 'td' ? DUE_RECORD.touchdowns : DUE_RECORD.others)

export interface Due {
  /** What they used to reach nearly every week. */
  line: number
  /** How many of the games before the slump reached it. */
  reached: number
  cold: { week: number; opponent: string; value: number; excuses: string[] }[]
}

const workIn = (market: MarketId, { pa, ra, tg }: StatLine) => {
  if (market === 'passYds' || market === 'passTds' || market === 'cmp') return pa
  return market === 'rushYds' ? ra : market === 'td' || market === 'rushRecYds' ? ra + tg : tg
}
const middle = (values: number[]) => {
  const sorted = values.toSorted((first, second) => first - second)
  return (sorted[(sorted.length - 1) >> 1]! + sorted[sorted.length >> 1]!) / 2
}
const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

export interface Spot { /** Above 1 means the defence allows more than most. */ defence: number | null; backupQb: boolean }

/**
 * A steady player who has gone quiet with the same workload, facing a defence that isn't tough and with the usual quarterback.
 * It describes a slump. It doesn't predict the end of one: see DUE_RECORD.
 * `logs` run oldest to newest and stop before the game in question.
 */
export function dueFor(logs: GameLog[], season: number, market: MarketId, { defence, backupQb }: Spot): Due | null {
  const recent = logs.slice(-(USUAL_GAMES + COLD_GAMES))
  if (recent.length < USUAL_GAMES + COLD_GAMES || recent.at(-1)!.season !== season || season - recent[0]!.season > 1) return null
  if (isLongest(market) || backupQb || (defence !== null && defence < 1)) return null
  const { value, minimum } = MARKETS[market]
  const before = recent.slice(0, USUAL_GAMES)
  const cold = recent.slice(USUAL_GAMES)
  const isTouchdown = market === 'td' || market === 'passTds'
  const usual = middle(before.map(({ line }) => value(line)))
  if (!isTouchdown && usual < minimum) return null
  const line = isTouchdown ? 1 : Math.max(1, Math.round(usual * MOST))
  const reached = before.filter((log) => value(log.line) >= line).length
  if (reached < (market === 'td' ? STEADY_TOUCHDOWNS : STEADY) || cold.some((log) => value(log.line) >= line)) return null
  const work = (games: GameLog[]) => average(games.map((log) => workIn(market, log.line)))
  if (work(cold) < KEPT_ROLE * work(before)) return null
  return { line, reached, cold: cold.map((log) => ({ week: log.week, opponent: log.opponent, value: value(log.line), excuses: [] })) }
}

const isMainPasser = (data: NflData, team: string, season: number) => {
  const thrown = (player: PlayerHistory) => player.logs.reduce((sum, log) => sum + (log.season === season && log.team === team ? log.line.pa : 0), 0)
  return data.players.filter(({ position }) => position === 'QB').map((player) => ({ player, attempts: thrown(player) })).toSorted((first, second) => second.attempts - first.attempts)[0]?.player
}

/** Things outside the player's control that made a quiet game likelier. */
export function excusesFor(data: NflData, player: PlayerHistory, log: PlayerLog, defenceRank: number | null): string[] {
  const passer = player.position === 'QB' ? undefined : isMainPasser(data, log.team, log.season)
  const passed = passer?.logs.find(({ season, week }) => season === log.season && week === log.week)?.line.pa ?? 0
  const { weather } = log
  return [
    ...(defenceRank !== null && defenceRank >= 23 ? ['tough defence'] : []),
    ...(passer && passed < 10 ? ['different quarterback'] : []),
    ...(weather?.snow ? ['snow'] : weather && weather.precipitationMm >= 1 ? ['heavy rain'] : []),
    ...(weather && weather.windMph >= 15 ? ['strong wind'] : []),
  ]
}
