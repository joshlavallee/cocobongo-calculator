import type { Game, KickoffWeather } from '../types.ts'
import { hasRoof, venueCoordinates } from '../lib/venues.ts'
import { fetchJson } from './http.ts'

export interface RawForecast {
  hourly: {
    time: string[]
    temperature_2m: (number | null)[]
    precipitation: (number | null)[]
    snowfall: (number | null)[]
    wind_speed_10m: (number | null)[]
    weather_code?: (number | null)[]
    precipitation_probability?: (number | null)[]
  }
}

const FORECAST_DAYS = 15
const GAME_HOURS = 3

function average(values: (number | null)[]): number | null {
  const known = values.filter((value) => value !== null)
  return known.length > 0 ? known.reduce((sum, value) => sum + value, 0) / known.length : null
}

/**
 * Averages the three hours from kickoff. Both sides are UTC: the forecast is
 * requested in GMT and matched against the kickoff's UTC hour.
 */
export function kickoffWeather(forecast: RawForecast, kickoff: string): KickoffWeather | null {
  const { hourly } = forecast
  const start = hourly.time.indexOf(`${new Date(kickoff).toISOString().slice(0, 13)}:00`)
  if (start === -1) return null
  const during = (values: (number | null)[]) => values.slice(start, start + GAME_HOURS)
  const temperatureF = average(during(hourly.temperature_2m))
  const windMph = average(during(hourly.wind_speed_10m))
  if (temperatureF === null || windMph === null) return null
  return {
    temperatureF,
    windMph,
    precipitationMm: average(during(hourly.precipitation)) ?? 0,
    snow: (average(during(hourly.snowfall)) ?? 0) > 0.05,
    code: hourly.weather_code?.[start] ?? null,
    rainChance: average(during(hourly.precipitation_probability ?? [])),
  }
}

export type WeekWeather = Record<string, KickoffWeather>

export function needsForecast(game: Game, now: number): boolean {
  const kickoff = Date.parse(game.kickoff)
  return (
    game.state === 'pre' &&
    game.venue !== null &&
    !hasRoof(game.venue) &&
    venueCoordinates(game.venue.id) !== null &&
    kickoff < now + FORECAST_DAYS * 86_400_000
  )
}

/** One request covers every outdoor game of the week. */
export async function fetchWeekWeather(games: Game[], signal?: AbortSignal): Promise<WeekWeather> {
  const outdoor = games.flatMap((game) => {
    const coordinates = game.venue && venueCoordinates(game.venue.id)
    return coordinates ? [{ game, coordinates }] : []
  })
  if (outdoor.length === 0) return {}
  const kickoffs = outdoor.map(({ game }) => Date.parse(game.kickoff))
  const asDate = (time: number) => new Date(time).toISOString().slice(0, 10)
  const query = new URLSearchParams({
    latitude: outdoor.map(({ coordinates }) => coordinates.latitude).join(','),
    longitude: outdoor.map(({ coordinates }) => coordinates.longitude).join(','),
    hourly: 'temperature_2m,precipitation,snowfall,wind_speed_10m,weather_code,precipitation_probability',
    temperature_unit: 'fahrenheit',
    wind_speed_unit: 'mph',
    timezone: 'GMT',
    start_date: asDate(Math.min(...kickoffs)),
    end_date: asDate(Math.max(...kickoffs) + GAME_HOURS * 3_600_000),
  })
  const raw = await fetchJson(`https://api.open-meteo.com/v1/forecast?${query}`, signal)
  const forecasts = (Array.isArray(raw) ? raw : [raw]) as RawForecast[]
  const weather: WeekWeather = {}
  outdoor.forEach(({ game }, index) => {
    const forecast = forecasts[index]
    const conditions = forecast && kickoffWeather(forecast, game.kickoff)
    if (conditions) weather[game.id] = conditions
  })
  return weather
}
