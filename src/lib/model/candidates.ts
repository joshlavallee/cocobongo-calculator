import type { BookLines } from '../../api/espn.ts'
import { bookLineKey } from '../../api/espn.ts'
import type { Algorithm, Game, GameTeam, Injury, InjuryReport, KickoffWeather } from '../../types.ts'
import { dueFor, excusesFor, type Due } from '../due.ts'
import { hasRoof } from '../venues.ts'
import modelFile from './fit.json' with { type: 'json' }
import { groupTilt, type GroupRecord } from './groupRecord.ts'
import { isRuledOut, teamNews, type TeamNews } from './absences.ts'
import { FULL_STRENGTH, type Lineup } from './lineup.ts'
import { MARKET_IDS, MARKETS, type MarketId } from './markets.ts'
import { defenceRating, type NflData, type PlayerHistory } from './nflFile.ts'
import {
  alternateLines, baseline, blendWithLine, chanceOfReaching, liftOverUsual, lineNearTarget, project,
  type Conditions, type FactorId, type FitKey, type MarketFit, type ModelFit,
} from './projection.ts'

export const FIT = modelFile.fit as ModelFit
export const LINE_TRUST = modelFile.lineTrust as Partial<Record<MarketId, number>>
export const REPORT = modelFile.report

export interface Prop {
  key: string
  game: Game
  player: PlayerHistory
  opponent: GameTeam
  isHome: boolean
  market: MarketId
  fit: MarketFit
  /** Our projection before looking at the sportsbook, and after blending with its line. */
  own: number
  mean: number
  average: number
  bookLine: number | null
  factors: Record<FactorId, number>
  /** 1 is the softest defence in the league against this position and prop. */
  defenceRank: number | null
  injury: Injury | null
  lineup: Lineup
  /** Steady before, quiet lately. Shown only: it doesn't change the chance. */
  due: Due | null
  /** What the explanations draw on. */
  conditions: Conditions
  ownNews: TeamNews
  opponentNews: TeamNews
  /** How much better than an ordinary pick this looks, in points of chance. */
  edge: number
  /** The group's own record with this kind of pick, pulled hard toward zero. */
  tilt: number
  score: number
}

const MISSING_WEEKS = 5

export function impliedTotals(overUnder: number | null, homeSpread: number | null): { home: number; away: number } | null {
  if (overUnder === null || homeSpread === null) return null
  return { home: (overUnder - homeSpread) / 2, away: (overUnder + homeSpread) / 2 }
}

export function defenceRankOf(data: NflData, team: string, key: FitKey): number | null {
  const own = data.defences[team]?.[key]?.[0]
  if (own === undefined) return null
  return 1 + Object.values(data.defences).filter((ratings) => (ratings[key]?.[0] ?? 0) > own).length
}

export function gameConditions(game: Game, isHome: boolean, weather: KickoffWeather | null): Conditions {
  const totals = impliedTotals(game.overUnder, game.homeSpread)
  return {
    home: isHome,
    teamPoints: totals ? totals[isHome ? 'home' : 'away'] : null,
    favouredBy: game.homeSpread === null ? null : isHome ? -game.homeSpread : game.homeSpread,
    roof: game.venue ? hasRoof(game.venue) : null,
    weather,
  }
}

interface GameInputs {
  game: Game
  data: NflData
  bookLines: BookLines | undefined
  weather: KickoffWeather | null
  injuries: InjuryReport | undefined
  algorithm: Algorithm
  record: GroupRecord
}

/** Every prop worth considering in one game, best first. */
export function propsForGame({ game, data, bookLines, weather, injuries, algorithm, record }: GameInputs): Prop[] {
  const props: Prop[] = []
  const expected = new Set(Object.keys(bookLines ?? {}).map((key) => key.split('|')[0]!))
  const news = {
    home: teamNews(data, game.home.abbreviation, game, injuries, expected),
    away: teamNews(data, game.away.abbreviation, game, injuries, expected),
  }
  for (const side of ['home', 'away'] as const) {
    const isHome = side === 'home'
    const team = game[side]
    const opponent = game[isHome ? 'away' : 'home']
    const conditions = gameConditions(game, isHome, weather)
    for (const player of data.players) {
      if (player.team !== team.abbreviation) continue
      const logs = player.logs.filter((log) => log.season < game.season || (log.season === game.season && (game.seasonType === 3 || log.week < game.week)))
      const last = logs.at(-1)
      const listed = injuries?.[player.id]
      const injury = listed && listed.status !== 'Active' ? listed : null
      if (!last || logs.length < 3 || last.season !== data.season || data.throughWeek - last.week > MISSING_WEEKS) continue
      if (isRuledOut(injury)) continue
      const ownNews = news[side]
      const opponentNews = news[isHome ? 'away' : 'home']
      const lineup: Lineup = {
        ...FULL_STRENGTH, ...ownNews.offence.get(player.id), blockers: ownNews.missing.blockers,
        corners: opponentNews.missing.corners, safeties: opponentNews.missing.safeties, front: opponentNews.missing.front,
      }
      for (const market of MARKET_IDS) {
        const key: FitKey = `${market}:${player.position}`
        const fit = FIT[key]
        if (!fit || !MARKETS[market].positions.includes(player.position)) continue
        const base = baseline(logs, game.season, market, fit.prior)
        const bookLine = bookLines?.[bookLineKey(player.id, market)] ?? null
        const defence = defenceRating(data, opponent.abbreviation, key, !isHome, lineup.receiverRank)
        const projection = project(fit, base, conditions, defence, algorithm, lineup)
        // A backup stepping in may have a small average and a big day ahead.
        if (Math.max(base.average, projection.mean) < MARKETS[market].minimum) continue
        const trust = Math.min(1, (LINE_TRUST[market] ?? 0) * algorithm.books)
        const { mean, edge } = bookLine === null
          ? { mean: projection.mean, edge: liftOverUsual(fit, projection.mean, base.average) }
          : blendWithLine(fit, projection.mean, bookLine, trust)
        const slump = dueFor(logs, game.season, market, { defence: defence?.overall ?? null, backupQb: lineup.backupQb })
        const due = slump && { ...slump, cold: slump.cold.map((quiet, index) => ({ ...quiet, excuses: excusesFor(data, player, logs.at(index - slump.cold.length)!, defenceRankOf(data, quiet.opponent, key)) })) }
        const tilt = groupTilt(record, { market, position: player.position, playerId: player.id })
        props.push({
          key: `${game.id}|${player.id}|${market}`, game, player, opponent, isHome, market, fit, own: projection.mean, mean,
          average: base.average, bookLine, factors: projection.factors, injury, lineup, due, conditions, ownNews, opponentNews,
          defenceRank: defenceRankOf(data, opponent.abbreviation, key), edge, tilt, score: edge + tilt * algorithm.group,
        })
      }
    }
  }
  return props.sort((first, second) => second.score - first.score)
}

export const chanceAt = (prop: Pick<Prop, 'fit' | 'mean'>, line: number) => chanceOfReaching(prop.fit, prop.mean, line)
export const lineNear = (prop: Prop, target: number) => lineNearTarget(prop.fit, prop.market, prop.mean, target)
export { alternateLines }

/** A fair guess for an old pick: the player's own form going into that week, nothing else. */
export function typicalChance(player: PlayerHistory, market: MarketId, line: number, season: number, week: number): number | null {
  const fit = FIT[`${market}:${player.position}`]
  const logs = player.logs.filter((log) => log.season < season || (log.season === season && log.week < week))
  if (!fit || logs.length < 3) return null
  return chanceOfReaching(fit, baseline(logs, season, market, fit.prior).average * fit.scale, line)
}
