import type { Position } from '../../types.ts'
import type { StatLine } from './markets.ts'
import type { DefenceRating, FitKey, GameLog, Weather } from './projection.ts'

/** The compact file written by scripts/update-data.ts, and how the app unpacks it. */
export const LINE_KEYS = ['pa', 'pc', 'py', 'pt', 'ra', 'ry', 'rt', 'tg', 'rc', 'cy', 'ct', 'ay'] as const satisfies readonly (keyof StatLine)[]

/** null: under a roof. 0: outdoors, weather unknown. Otherwise temperature, wind, rain, snow. */
type PackedWeather = null | 0 | number[]
type PackedLog = [season: number, week: number, team: string, opponent: string, home: 0 | 1, weather: PackedWeather, ...line: number[]]

export interface NflFile {
  updatedAt: string
  season: number
  throughWeek: number
  players: [id: string, name: string, position: Position, team: string, logs: PackedLog[]][]
  /** Per team and prop: overall, then extra at home, on the road, to the top receiver, to the others. Above 1 means it allows more. */
  defences: Record<string, Record<string, number[]>>
  /** Starting defenders and blockers, with their snap shares: counting missed games as zero, and when playing. */
  regulars: [id: string, name: string, team: string, position: string, usual: number, playing: number, missedInARow: number][]
}

export interface PlayerLog extends GameLog { roof: boolean; weather: Weather | null }
export interface PlayerHistory { id: string; name: string; position: Position; team: string; logs: PlayerLog[] }

export interface NflData {
  updatedAt: string
  season: number
  throughWeek: number
  players: PlayerHistory[]
  byId: Map<string, PlayerHistory>
  defences: NflFile['defences']
  regulars: Regular[]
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

export function unpackNfl(file: NflFile): NflData {
  const players = file.players.map(([id, name, position, team, logs]) => ({ id, name, position, team, logs: logs.map(unpackLog) }))
  const regulars = file.regulars.map(([id, name, team, position, usual, playing, missedInARow]) => ({ id, name, team, position, usual, playing, missedInARow }))
  return { ...file, players, regulars, byId: new Map(players.map((player) => [player.id, player])) }
}

export function defenceRating(data: NflData, team: string, key: FitKey, isDefenceHome: boolean | null, receiverRank: number | null = null): DefenceRating | null {
  const [overall = 1, home = 1, away = 1, top = 1, rest = 1] = data.defences[team]?.[key] ?? []
  if (!data.defences[team]) return null
  return { overall, atSite: isDefenceHome === null ? 1 : isDefenceHome ? home : away, forRole: receiverRank === null ? 1 : receiverRank === 1 ? top : rest }
}
