import { describe, expect, it } from 'vitest'
import { kickoffWeather } from '../api/weather.ts'
import { ticket } from '../test/fixtures.ts'
import { weatherSigns } from './describe.ts'
import { isSharedWeek, PLACING, placerFor } from './schedule.ts'
import { DEFAULT_ALGORITHM, parseAlgorithm, parseTicket } from './validate.ts'

describe('kickoff weather', () => {
  const hours = Array.from({ length: 24 }, (_, hour) => hour)
  const forecast = {
    hourly: {
      time: hours.map((hour) => `2026-12-27T${String(hour).padStart(2, '0')}:00`),
      temperature_2m: hours,
      precipitation: hours.map(() => 0),
      snowfall: hours.map(() => 0),
      wind_speed_10m: hours.map(() => 10),
    },
  }
  it('averages three hours from the UTC kickoff hour, whatever offset the time is written in', () => {
    expect(kickoffWeather(forecast, '2026-12-27T18:00Z')?.temperatureF).toBe(19)
    expect(kickoffWeather(forecast, '2026-12-27T12:25-06:00')?.temperatureF).toBe(19)
  })
  it('says nothing when the hour is missing', () => {
    expect(kickoffWeather(forecast, '2026-12-29T18:00Z')).toBeNull()
  })
})

describe('weather signs', () => {
  const signsFor = (changes: object) => weatherSigns({ temperatureF: 50, windMph: 5, precipitationMm: 0, snow: false, code: 0, rainChance: 0, ...changes })
  it('shows Celsius, bluer when colder and redder when hotter', () => {
    const shown = [14, 32, 50, 64, 77, 90].map((temperatureF) => { const { text, shade } = signsFor({ temperatureF }).at(-1)!; return `${text} ${shade}` })
    expect(shown).toEqual(['-10°C frigid', '0°C cold', '10°C cool', '18°C mild', '25°C warm', '32°C hot'])
  })
  it('deepens with rain and wind', () => {
    expect([0, 0.5, 3].map((precipitationMm) => signsFor({ precipitationMm })[0]!.shade)).toEqual(['sun', 'rain', 'heavy-rain'])
    expect([5, 12, 20].map((windMph) => signsFor({ windMph })[1]!.shade)).toEqual(['calm', 'breeze', 'gale'])
  })
})

describe('who places the bet', () => {
  it('follows the list, then hands over to everyone', () => {
    expect([1, 8, 9, 16].map((week) => placerFor(2026, 2, week))).toEqual(['Justin', 'James', 'Justin', 'James'])
    expect([placerFor(2026, 2, 17), placerFor(2026, 3, 1), placerFor(1999, 2, 1)]).toEqual([null, null, null])
    expect([isSharedWeek(2026, 2, 16), isSharedWeek(2026, 2, 17), isSharedWeek(2026, 3, 1), isSharedWeek(2026, 1, 1), isSharedWeek(1999, 2, 17)]).toEqual([false, true, true, false, false])
  })
  it('has no blank names and never runs past the season', () => {
    for (const names of Object.values(PLACING)) {
      expect(names.length).toBeLessThanOrEqual(18)
      expect(names.every((name) => name.trim() !== '')).toBe(true)
    }
  })
})

describe('downloaded and saved data', () => {
  it('reads a ticket back as it was written, and refuses a damaged one', () => {
    const saved = ticket({ payout: 81578.66 })
    expect(parseTicket(JSON.parse(JSON.stringify(saved)))).toEqual(saved)
    expect(parseTicket({ ...saved, legs: [{}] })).toBeNull()
    expect(parseTicket({ id: 'broken' })).toBeNull()
  })
  it('replaces impossible slider values with the usual ones', () => {
    expect(parseAlgorithm({ form: 1.5, books: 9, weather: 'x' })).toEqual({ ...DEFAULT_ALGORITHM, form: 1.5 })
    expect(parseAlgorithm(undefined)).toEqual(DEFAULT_ALGORITHM)
  })
})
