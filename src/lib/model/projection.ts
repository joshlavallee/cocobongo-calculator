import type { Position } from '../../types.ts'
import { FULL_STRENGTH, type Lineup } from './lineup.ts'
import { MARKETS, type MarketId, type StatLine } from './markets.ts'

/**
 * Projects a player's stat line, then the chance of clearing any line.
 *
 *   projection = own recent average x form x matchup x lineup changes x scoring x weather x venue
 *
 * How much each factor matters is measured, not assumed: scripts/fit-model.ts fits the
 * strengths on 2022-2025 and scores them on 2026, which the fit never saw.
 */
export interface GameLog {
  season: number
  week: number
  team: string
  opponent: string
  home: boolean
  line: StatLine
}

export interface Weather {
  temperatureF: number
  windMph: number
  precipitationMm: number
  snow: boolean
}

export interface Conditions {
  home: boolean | null
  /** Points the betting line expects from the player's team. */
  teamPoints: number | null
  /** Positive when the player's team is favoured. */
  favouredBy: number | null
  /** True under a roof, null when unknown. */
  roof: boolean | null
  weather: Weather | null
  /** How many plays each side usually runs, from paceOf. More plays mean more chances for everyone. */
  pace?: { own: number; opponent: number } | undefined
}

/** Actual over expected production allowed to a position, already pulled toward 1. */
export interface DefenceRating {
  overall: number
  atSite: number
  /** How it treats the opponent's top receiver, or the others, compared with receivers in general. */
  forRole: number
}

export type FeatureId =
  | 'form' | 'usage' | 'snaps' | 'depth' | 'defence' | 'defenceSite' | 'defenceRole'
  | 'targetsGone' | 'carriesGone' | 'backupQb' | 'blockers' | 'corners' | 'cornersTop' | 'safeties' | 'front'
  | 'points' | 'favoured' | 'ownPace' | 'opponentPace'
  | 'roof' | 'rain' | 'heavyRain' | 'snow' | 'wind' | 'home'

export type FactorId = 'form' | 'matchup' | 'teammates' | 'defenders' | 'scoring' | 'weather' | 'venue'
export type FactorWeights = Record<FactorId, number>
export const DEFAULT_WEIGHTS: FactorWeights = { form: 1, matchup: 1, teammates: 1, defenders: 1, scoring: 1, weather: 1, venue: 1 }

const FACTOR_FEATURES: Record<FactorId, readonly FeatureId[]> = {
  form: ['form', 'usage', 'snaps', 'depth'],
  matchup: ['defence', 'defenceSite', 'defenceRole'],
  teammates: ['targetsGone', 'carriesGone', 'backupQb', 'blockers'],
  defenders: ['corners', 'cornersTop', 'safeties', 'front'],
  scoring: ['points', 'favoured', 'ownPace', 'opponentPace'],
  weather: ['roof', 'rain', 'heavyRain', 'snow', 'wind'],
  venue: ['home'],
}
export const FACTOR_IDS = Object.keys(FACTOR_FEATURES) as FactorId[]
export const FEATURE_IDS = Object.values(FACTOR_FEATURES).flat()

export interface MarketFit {
  prior: number
  scale: number
  /** Above 0 when players with a high average do even better than it says, and those with a low one worse. */
  stretch?: number
  effects: Partial<Record<FeatureId, number>>
  /** Counts: how much more spread out than chance alone. Yards: typical share of the projection reached. */
  spread: number | { at: number; ratios: number[] }[]
}
export type FitKey = `${MarketId}:${Position}`
export type ModelFit = Partial<Record<FitKey, MarketFit>>

/**
 * What a player's work is usually worth, whatever came of it: a growing role shows here before the yards do.
 * Carries and targets near the goal line were tried for touchdowns too, and made the estimates worse.
 */
const WORK: Partial<Record<MarketId, (line: StatLine) => number>> = {
  td: (line) => line.tg * 0.047 + line.ra * 0.03,
  recYds: (line) => line.tg * 5.2 + line.ay * 0.3,
  rec: (line) => line.tg * 0.66,
  rushYds: (line) => line.ra * 4.3,
  rushRecYds: (line) => line.ra * 4.3 + line.tg * 5.8,
}
const LOOKBACK_GAMES = 34

function weightedAverage(
  logs: GameLog[], season: number, value: (line: StatLine) => number,
  perGame: number, perSeason: number, prior: number, priorGames: number,
): number {
  let total = prior * priorGames
  let weight = priorGames
  for (let index = logs.length - 1, age = 0; index >= 0 && age < LOOKBACK_GAMES; index--, age++) {
    const log = logs[index]!
    const share = perGame ** age * perSeason ** (season - log.season)
    total += share * value(log.line)
    weight += share
  }
  return total / weight
}

/** Whether the player is on the field more than usual lately. It shows a changing role before the numbers do. */
export function snapTrend(logs: GameLog[], season: number): number {
  const known = logs.filter(({ line }) => line.sn)
  const share = ({ sn = 0 }: StatLine) => sn / 100
  const usual = weightedAverage(known, season, share, 0.92, 0.4, 0.4, 1)
  const recent = weightedAverage(known, season, share, 0.6, 0.4, usual, 1)
  return Math.max(-1, Math.min(1, Math.log((recent + 0.05) / (usual + 0.05))))
}

const TYPICAL_PLAYS = 62
/** Passes and carries per game over a team's last 8 games this season, compared with a typical team. */
export function paceOf(plays: number[]): number {
  const recent = plays.slice(-8)
  return Math.log((recent.reduce((sum, count) => sum + count, 0) + 2 * TYPICAL_PLAYS) / (recent.length + 2) / TYPICAL_PLAYS)
}

export interface Baseline { average: number; form: number; usage: number; snaps: number }

/** `logs` run oldest to newest and must stop before the game being projected. */
export function baseline(logs: GameLog[], season: number, market: MarketId, prior: number): Baseline {
  const { value } = MARKETS[market]
  const isTouchdown = market === 'td'
  const average = isTouchdown || market === 'passTds'
    ? weightedAverage(logs, season, value, 0.96, 0.7, prior, 4)
    : weightedAverage(logs, season, value, 0.92, 0.4, prior, 0.5)
  const recent = weightedAverage(logs, season, value, 0.7, 0.4, average, isTouchdown ? 4 : 1)
  const work = WORK[market]
  const usage = work ? weightedAverage(logs, season, work, 0.85, 0.4, average, 1) : average
  const ratio = (value: number) => Math.log(Math.min(Math.max(value / average, 0.3), 3))
  return { average, form: average > 0 ? ratio(recent) : 0, usage: average > 0 ? ratio(usage) : 0, snaps: snapTrend(logs, season) }
}

const TYPICAL_POINTS = 22

/** Work left behind is shared among those who remain, so the gain grows faster than the share. */
const opened = (share: number) => -Math.log(1 - Math.max(-0.6, Math.min(0.7, share)))

export function features(base: Baseline, conditions: Conditions, defence: DefenceRating | null, lineup: Lineup = FULL_STRENGTH): Record<FeatureId, number> {
  const { weather, roof, teamPoints, favouredBy, home } = conditions
  const outside = roof === false ? weather : null
  const rain = outside && !outside.snow ? outside.precipitationMm : 0
  return {
    form: base.form,
    usage: base.usage,
    snaps: base.snaps,
    defence: defence ? Math.log(defence.overall) : 0,
    defenceSite: defence ? Math.log(defence.atSite) : 0,
    defenceRole: defence ? Math.log(defence.forRole) : 0,
    depth: lineup.receiverRank === null ? 0 : lineup.receiverRank === 1 ? 1 : lineup.receiverRank === 2 ? 0 : -1,
    targetsGone: opened(lineup.targetsGone),
    carriesGone: opened(lineup.carriesGone),
    backupQb: lineup.backupQb ? 1 : 0,
    blockers: lineup.blockers,
    corners: lineup.corners,
    cornersTop: lineup.receiverRank !== null && lineup.receiverRank <= 2 ? lineup.corners : 0,
    safeties: lineup.safeties,
    front: lineup.front,
    points: teamPoints !== null && teamPoints > 0 ? Math.log(teamPoints / TYPICAL_POINTS) : 0,
    favoured: favouredBy === null ? 0 : Math.max(-2, Math.min(2, favouredBy / 7)),
    ownPace: conditions.pace?.own ?? 0,
    opponentPace: conditions.pace?.opponent ?? 0,
    roof: roof ? 1 : 0,
    rain: rain >= 0.1 && rain < 1 ? 1 : 0,
    heavyRain: rain >= 1 ? 1 : 0,
    snow: outside?.snow ? 1 : 0,
    wind: outside ? Math.min(Math.max(outside.windMph - 8, 0) / 10, 1.6) : 0,
    home: home === null ? 0 : home ? 0.5 : -0.5,
  }
}

/** What the player does in an ordinary game, before anything about this one. */
export const usualMean = (fit: MarketFit, average: number) => average * fit.scale * (average / fit.prior) ** (fit.stretch ?? 0)

export interface Projection { mean: number; average: number; factors: Record<FactorId, number> }

export function project(
  fit: MarketFit, base: Baseline, conditions: Conditions, defence: DefenceRating | null,
  weights: FactorWeights = DEFAULT_WEIGHTS, lineup: Lineup = FULL_STRENGTH,
): Projection {
  const values = features(base, conditions, defence, lineup)
  const factors = Object.fromEntries(
    FACTOR_IDS.map((factor) => {
      const strength = FACTOR_FEATURES[factor].reduce((sum, id) => sum + (fit.effects[id] ?? 0) * values[id], 0)
      return [factor, Math.exp(strength * weights[factor])]
    }),
  ) as Record<FactorId, number>
  const mean = FACTOR_IDS.reduce((product, factor) => product * factors[factor], usualMean(fit, base.average))
  return { mean, average: base.average, factors }
}

/** Chance of `needed` or more, for something counted (negative binomial; plain Poisson when spread is 0). */
function countAtLeast(mean: number, needed: number, spread: number): number {
  let below = 0
  const size = spread > 0.001 ? 1 / spread : Infinity
  let probability = size === Infinity ? Math.exp(-mean) : (size / (size + mean)) ** size
  for (let count = 0; count < needed; count++) {
    below += probability
    probability *= size === Infinity ? mean / (count + 1) : ((size + count) / (count + 1)) * (mean / (size + mean))
  }
  return 1 - below
}

/** Share of past games whose result beat this fraction of the projection. */
function shareAbove(ratios: number[], ratio: number): number {
  let above = ratios.findIndex((value) => value > ratio)
  if (above === -1) return 0.004
  if (above === 0) return 1 - 0.5 / ratios.length
  const low = ratios[above - 1]!
  const high = ratios[above]!
  above = above - 0.5 + (ratio - low) / (high - low)
  return 1 - above / ratios.length
}

/** Chance the player reaches `line` or more. A line of 59.5 and "60+" mean the same thing. */
export function chanceOfReaching(fit: MarketFit, mean: number, line: number): number {
  const needed = Math.ceil(line)
  if (needed <= 0) return 1
  if (!(mean > 0)) return 0
  const { spread } = fit
  if (typeof spread === 'number') return Math.min(Math.max(countAtLeast(mean, needed, spread), 0.002), 0.998)
  const ratio = (needed - 0.5) / mean
  const next = spread.findIndex((bin) => bin.at >= mean)
  const upper = spread[next === -1 ? spread.length - 1 : next]!
  const lower = spread[next === -1 ? spread.length - 1 : Math.max(next - 1, 0)]!
  const share = upper.at === lower.at ? 0 : (mean - lower.at) / (upper.at - lower.at)
  return shareAbove(lower.ratios, ratio) * (1 - share) + shareAbove(upper.ratios, ratio) * share
}

/** The projection that gives the line this chance of being reached. */
export function meanForLine(fit: MarketFit, line: number, chance = 0.5): number {
  let low = 0.02
  let high = 700
  for (let step = 0; step < 40; step++) {
    const middle = (low + high) / 2
    if (chanceOfReaching(fit, middle, line) < chance) low = middle
    else high = middle
  }
  return (low + high) / 2
}

/**
 * Yardage lines are set close to even. A catch or touchdown line can only sit on a half, so the
 * sportsbook tilts the price instead, and we can't see prices. Within this distance of even,
 * we don't claim to disagree with the line at all.
 */
const UNSEEN_TILT = 0.15

export interface Blend { mean: number; edge: number }

/** Pulls our projection toward the sportsbook's line, and measures how far the two still disagree. */
export function blendWithLine(fit: MarketFit, own: number, bookLine: number, trust: number): Blend {
  const mean = own ** (1 - trust) * meanForLine(fit, bookLine) ** trust
  const tilt = typeof fit.spread === 'number' ? UNSEEN_TILT : 0
  const gap = chanceOfReaching(fit, mean, bookLine) - 0.5
  return { mean, edge: Math.sign(gap) * Math.max(0, Math.abs(gap) - tilt) }
}

/** With no line to beat, measures the lift over the player's ordinary game, and trusts it half as much. */
export function liftOverUsual(fit: MarketFit, mean: number, average: number): number {
  const usual = usualMean(fit, average)
  const line = Math.max(1, Math.round(usual))
  return (chanceOfReaching(fit, mean, line) - chanceOfReaching(fit, usual, line)) / 2
}

/** What the sportsbook says about a player beyond this prop's own line. Measured by scripts/fit-model.ts. */
export interface BookSignals {
  /** What players usually do, as a share of our projection, when the game's lines are up and theirs is missing. */
  unlisted: Partial<Record<MarketId, number>>
  /** How far a running back's touchdowns follow the sportsbook's view of his yards. */
  backYards: number
}
/** Lines go up a few players at a time. With this many listed in a game, someone missing was left out on purpose. */
export const FULLY_LISTED = 11

export interface BookView {
  line: number | null
  /** True when the game is fully listed without this player. */
  isUnlisted: boolean
  /** The sportsbook's view of a running back's yards over ours, as a log. Only for touchdowns, which have no line we can see. */
  yardsGap: number | null
}

/** Our projection after hearing the sportsbook out. `follow` is 1 as measured, and 0 ignores it. */
export function withBooks(fit: MarketFit, market: MarketId, own: number, average: number, view: BookView, signals: BookSignals, trust: number, follow = 1): Blend {
  if (view.line !== null) return blendWithLine(fit, own, view.line, Math.min(1, trust * follow))
  const mean = view.isUnlisted
    ? own * (signals.unlisted[market] ?? 1) ** Math.min(1, follow)
    : own * Math.exp(Math.min(1, signals.backYards * follow) * (view.yardsGap ?? 0))
  return { mean, edge: liftOverUsual(fit, mean, average) }
}

/** The alternate lines a sportsbook is likely to offer around a projection. */
export function alternateLines(market: MarketId, mean: number): number[] {
  const { step, lowest } = MARKETS[market]
  if (market === 'td') return [1, 2]
  const first = Math.max(lowest, step === 1 ? 1 : Math.floor((mean * 0.3) / step) * step)
  const last = Math.max(first + 2 * step, Math.ceil((mean * 1.8) / step) * step)
  return Array.from({ length: Math.round((last - first) / step) + 1 }, (_, index) => first + index * step)
}

/** How far a pick's chance may sit from the risk the group asked for. */
const NEAR_ENOUGH = 0.13

/** The alternate line whose chance is closest to the target. Null when nothing comes near. */
export function lineNearTarget(fit: MarketFit, market: MarketId, mean: number, target: number): { line: number; chance: number } | null {
  const options = alternateLines(market, mean).map((line) => ({ line, chance: chanceOfReaching(fit, mean, line) }))
  const best = options.reduce((closest, option) => (Math.abs(option.chance - target) < Math.abs(closest.chance - target) ? option : closest))
  return Math.abs(best.chance - target) <= NEAR_ENOUGH ? best : null
}
