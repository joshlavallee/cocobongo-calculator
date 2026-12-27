import type { Position } from '../../types.ts'
import type { MarketId, StatLine } from './markets.ts'
import type { DefenceRating, FitKey, GameLog, Weather } from './projection.ts'

/** The compact file written by scripts/update-data.ts, and how the app unpacks it. */
export const LINE_KEYS = ['pa', 'pc', 'py', 'pt', 'ra', 'ry', 'rt', 'tg', 'rc', 'cy', 'ct', 'ay', 'sn', 'lc', 'lr'] as const satisfies readonly (keyof StatLine)[]

/** null: under a roof. 0: outdoors, weather unknown. Otherwise temperature, wind, rain, snow. */
type PackedWeather = null | 0 | number[]
type PackedLog = [season: number, week: number, team: string, opponent: string, home: 0 | 1, weather: PackedWeather, ...line: number[]]
/** Seasons, weeks and teams, then one list per LINE_KEYS. Lists of like values download far smaller than whole games. */
type PackedLogs = [seasons: number[], weeks: number[], teams: string[], ...line: number[][]]
type PackedPlayer<Logs> = [id: string, name: string, position: Position, team: string, logs: Logs]

/** Raise this whenever the shape below changes. It is part of the file's address, so a new page never reads a copy the browser saved for the old one. */
export const NFL_FORMAT = 5

export interface NflFile {
  updatedAt: string
  season: number
  throughWeek: number
  players: PackedPlayer<PackedLogs>[]
  /** What teammates share, by "season|week|team". */
  games: Record<string, [opponent: string, home: 0 | 1, weather: PackedWeather]>
  /** How players tagged DUE have done this season, by the rule the site uses. */
  due: { touchdowns: LabelTally; others: LabelTally }
  /** This season week by week, for one ordinary line per player: how many we expected to reach it, and how many did. */
  weekly: [week: number, market: MarketId, games: number, expected: number, reached: number][]
  /** Per team and prop: overall, then extra at home, on the road, to the top receiver, to the others. Above 1 means it allows more. */
  defences: Record<string, Record<string, number[]>>
  /** Per team: how many plays it runs, compared with a typical team. Above 0 is more. */
  pace: Record<string, number>
  /** Starting defenders and blockers, with their snap shares: counting missed games as zero, and when playing. */
  regulars: [id: string, name: string, team: string, position: string, usual: number, playing: number, missedInARow: number][]
}

/** Games too old to change an estimate. Only the pages that look back that far load them. */
export interface OlderFile extends Pick<NflFile, 'games'> { players: [id: string, logs: PackedLogs][] }
/** An estimate looks at this many games at most. */
export const NEWEST_GAMES = 34

/** Games a label covered, how many were reached, and how many the model expected. */
export interface LabelTally { games: number; reached: number; expected: number }

export interface PlayerLog extends GameLog { roof: boolean; weather: Weather | null }
export interface PlayerHistory { id: string; name: string; position: Position; team: string; logs: PlayerLog[] }

export interface NflData {
  updatedAt: string
  season: number
  throughWeek: number
  players: PlayerHistory[]
  byId: Map<string, PlayerHistory>
  defences: NflFile['defences']
  pace: NflFile['pace']
  regulars: Regular[]
  due: NflFile['due']
  weekly: NflFile['weekly']
}

export interface Regular { id: string; name: string; team: string; position: string; usual: number; playing: number; missedInARow: number }

function unpackLog([season, week, team, opponent, home, weather, ...line]: PackedLog): PlayerLog {
  const [temperatureF = 0, windMph = 0, precipitationMm = 0, snow = 0] = weather || []
  return {
    season, week, team, opponent, home: home === 1, roof: weather === null,
    weather: weather ? { temperatureF, windMph, precipitationMm, snow: snow === 1 } : null,
    line: Object.fromEntries(LINE_KEYS.map((key, index) => [key, line[index] ?? 0])) as unknown as StatLine,
  }
}

const gameKey = (season: number, week: number, team: string) => `${season}|${week}|${team}`

export function packPlayers(players: PackedPlayer<PackedLog[]>[]): Pick<NflFile, 'players' | 'games'> {
  const games: NflFile['games'] = {}
  return {
    players: players.map(([id, name, position, team, logs]) => {
      for (const [season, week, own, opponent, home, weather] of logs) games[gameKey(season, week, own)] = [opponent, home, weather]
      return [id, name, position, team, [
        logs.map(([season]) => season), logs.map(([, week]) => week), logs.map(([, , own]) => own),
        ...LINE_KEYS.map((_, index) => logs.map((log) => log[index + 6] as number)),
      ]]
    }),
    games,
  }
}

function unpackLogs([seasons, weeks, teams, ...line]: PackedLogs, games: NflFile['games']): PlayerLog[] {
  return seasons.map((season, index) => {
    const [week, team] = [weeks[index]!, teams[index]!]
    const [opponent, home, weather] = games[gameKey(season, week, team)]!
    return unpackLog([season, week, team, opponent, home, weather, ...line.map((values) => values[index]!)])
  })
}

/** Puts the older games back in front of the newer ones. */
export function withOlder(data: NflData, older: OlderFile): NflData {
  const byId = new Map(older.players)
  const players = data.players.map((player) => { const logs = byId.get(player.id); return logs ? { ...player, logs: [...unpackLogs(logs, older.games), ...player.logs] } : player })
  return { ...data, players, byId: new Map(players.map((player) => [player.id, player])) }
}

export function unpackNfl(file: NflFile, older?: OlderFile): NflData {
  const data = unpackNewest(file)
  return older ? withOlder(data, older) : data
}

function unpackNewest(file: NflFile): NflData {
  const players = file.players.map(([id, name, position, team, logs]) => ({ id, name, position, team, logs: unpackLogs(logs, file.games) }))
  const regulars = file.regulars.map(([id, name, team, position, usual, playing, missedInARow]) => ({ id, name, team, position, usual, playing, missedInARow }))
  const { updatedAt, season, throughWeek, defences, pace, due, weekly } = file
  return { updatedAt, season, throughWeek, defences, pace, due, weekly, players, regulars, byId: new Map(players.map((player) => [player.id, player])) }
}

export function defenceRating(data: NflData, team: string, key: FitKey, isDefenceHome: boolean | null, receiverRank: number | null = null): DefenceRating | null {
  const [overall = 1, home = 1, away = 1, top = 1, rest = 1] = data.defences[team]?.[key] ?? []
  if (!data.defences[team]) return null
  return { overall, atSite: isDefenceHome === null ? 1 : isDefenceHome ? home : away, forRole: receiverRank === null ? 1 : receiverRank === 1 ? top : rest }
}
