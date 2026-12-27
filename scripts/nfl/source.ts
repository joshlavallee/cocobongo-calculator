import { existsSync } from 'node:fs'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { venueCoordinates } from '../../src/lib/venues.ts'
import type { Weather } from '../../src/lib/model/projection.ts'

/*
 * Public NFL data from nflverse (updated daily in season) and past weather from Open-Meteo.
 * Downloads are kept in .cache; finished seasons never change, so only this season is refetched.
 */
const NFLVERSE = 'https://github.com/nflverse/nflverse-data/releases/download'
const CACHE = path.resolve(import.meta.dirname, '../../.cache')
const REFRESH_AFTER = 3 * 3_600_000
const pause = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds))

export async function cached(name: string, url: string, refresh: boolean): Promise<Buffer> {
  const file = path.join(CACHE, name)
  if (existsSync(file) && (!refresh || Date.now() - (await stat(file)).mtimeMs < REFRESH_AFTER)) return readFile(file)
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, { signal: AbortSignal.timeout(60_000) })
    if (response.ok) {
      const body = Buffer.from(await response.arrayBuffer())
      await mkdir(path.dirname(file), { recursive: true })
      await writeFile(file, body)
      return body
    }
    if (attempt === 4) throw new Error(`${url} returned ${response.status}`)
    await pause(attempt * 4000)
  }
}

export type Row = Record<string, string>

/** Give it columns to keep when the file has hundreds, to save memory. */
export function parseCsv(text: string, keep?: readonly string[]): Row[] {
  const [header = '', ...lines] = text.split('\n').filter(Boolean)
  const names = header.split(',')
  const wanted = names.flatMap((name, index) => (!keep || keep.includes(name) ? [[name, index] as const] : []))
  return lines.map((line) => {
    const cells = line.includes('"')
      ? [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((match) => match[1] ?? match[2] ?? '')
      : line.split(',')
    return Object.fromEntries(wanted.map(([name, index]) => [name, cells[index] ?? '']))
  })
}

const table = async (name: string, refresh: boolean) =>
  parseCsv(gunzipSync(await cached(path.basename(name), `${NFLVERSE}/${name}`, refresh)).toString())

export const loadGames = () => table('schedules/games.csv.gz', true)
export const loadPlayers = () => table('players/players.csv.gz', true)
export const loadSnaps = (season: number, isCurrent: boolean) => table(`snap_counts/snap_counts_${season}.csv.gz`, isCurrent)
export const loadWeeks = (season: number, isCurrent: boolean) =>
  table(`stats_player/stats_player_week_${season}.csv.gz`, isCurrent)

/** Every play of a season, with only the columns src/lib/keyPlays.ts, scripts/nfl/exits.ts and scripts/update-bums.ts read. */
export async function loadPlays(season: number, isCurrent: boolean): Promise<Row[]> {
  const name = `play_by_play_${season}.csv.gz`
  return parseCsv(gunzipSync(await cached(name, `${NFLVERSE}/pbp/${name}`, isCurrent)).toString(), PLAY_COLUMNS)
}
const PLAY_COLUMNS = [
  'game_id', 'play_id', 'week', 'posteam', 'defteam', 'play_type', 'yardline_100', 'yards_gained', 'receiving_yards', 'rushing_yards', 'air_yards', 'two_point_attempt', 'qb_kneel', 'qb_spike', 'aborted_play',
  'complete_pass', 'interception', 'interception_player_name', 'pass_defense_1_player_id', 'pass_defense_1_player_name',
  'receiver_player_id', 'receiver_player_name', 'rusher_player_id', 'rusher_player_name', 'passer_player_id', 'passer_player_name', 'desc', 'qtr', 'time', 'td_player_id', 'fumble_lost', 'fumbled_1_player_id', 'fumbled_1_team', 'fumble_recovery_1_team',
]

/** FTN's hand charting of each play: drops, contested and catchable passes. It runs a few days behind the scores. */
export async function loadCharting(season: number, isCurrent: boolean): Promise<Row[]> {
  const name = `ftn_charting_${season}.csv`
  return parseCsv((await cached(name, `${NFLVERSE}/ftn_charting/${name}`, isCurrent)).toString())
}

/** The league's weekly injury reports: what is hurt, who practised and who was ruled out. */
export async function loadInjuryReports(season: number, isCurrent: boolean): Promise<Row[]> {
  const name = `injuries_${season}.csv`
  return parseCsv((await cached(name, `${NFLVERSE}/injuries/${name}`, isCurrent)).toString())
}

/** Schedule times are US Eastern. */
export function kickoffTime(game: Row): number {
  const asUtc = Date.parse(`${game.gameday}T${game.gametime || '13:00'}:00Z`)
  const easternHour = Number(
    new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', hourCycle: 'h23' }).format(asUtc),
  )
  return asUtc + ((new Date(asUtc).getUTCHours() - easternHour + 24) % 24) * 3_600_000
}

/** ESPN venue ids for teams that play outdoors. */
const OUTDOOR_HOMES: Record<string, string> = {
  KC: '3622', CAR: '3628', SEA: '3673', CLE: '3679', JAX: '3712', WAS: '3719', NE: '3738', PIT: '3752', GB: '3798',
  PHI: '3806', TEN: '3810', BAL: '3814', NYG: '3839', NYJ: '3839', CIN: '3874', TB: '3886', CHI: '3933', DEN: '3937',
  MIA: '3948', SF: '4738', BUF: '11938',
}
interface Hourly { time: string[]; temperature_2m: number[]; precipitation: number[]; snowfall: number[]; wind_speed_10m: number[] }
const seasons = new Map<string, Promise<Hourly>>()

function seasonWeather(team: string, season: number, currentSeason: number): Promise<Hourly> {
  const key = `${team}_${season}`
  const known = seasons.get(key)
  if (known) return known
  const place = venueCoordinates(OUTDOOR_HOMES[team]!)!
  const isCurrent = season === currentSeason
  const yesterday = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10)
  const query = new URLSearchParams({
    latitude: String(place.latitude), longitude: String(place.longitude),
    start_date: `${season}-09-01`, end_date: isCurrent && yesterday < `${season + 1}-02-10` ? yesterday : `${season + 1}-02-10`,
    hourly: 'precipitation,snowfall,temperature_2m,wind_speed_10m',
    temperature_unit: 'fahrenheit', wind_speed_unit: 'mph', timezone: 'GMT',
  })
  const loading = cached(`weather/${key}.json`, `https://archive-api.open-meteo.com/v1/archive?${query}`, isCurrent)
    .then((body) => (JSON.parse(body.toString()) as { hourly: Hourly }).hourly)
  seasons.set(key, loading)
  return loading
}

export const isRoofed = (game: Row) => !(game.roof === 'outdoors' || game.roof === 'open')

export async function gameWeather(game: Row, currentSeason: number): Promise<Weather | null> {
  if (isRoofed(game) || game.location !== 'Home' || !OUTDOOR_HOMES[game.home_team!]) return null
  const hourly = await seasonWeather(game.home_team!, Number(game.season), currentSeason)
  const start = hourly.time.indexOf(`${new Date(kickoffTime(game)).toISOString().slice(0, 13)}:00`)
  if (start === -1) return null
  const average = (values: (number | null)[]) => {
    const during = values.slice(start, start + 3).filter((value) => value !== null)
    return during.length > 0 ? during.reduce((sum, value) => sum + value, 0) / during.length : null
  }
  const temperatureF = average(hourly.temperature_2m)
  const windMph = average(hourly.wind_speed_10m)
  if (temperatureF === null || windMph === null) return null
  return { temperatureF, windMph, precipitationMm: average(hourly.precipitation) ?? 0, snow: (average(hourly.snowfall) ?? 0) > 0.05 }
}
