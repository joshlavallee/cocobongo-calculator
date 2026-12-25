import { describe, expect, it } from 'vitest'
import { kickoffWeather } from '../api/weather.ts'
import { createDataStore } from '../state/dataStore.ts'
import type { StorageAdapter } from '../state/storage.ts'
import { appData, leg, ticket } from '../test/fixtures.ts'
import { pickerForWeek } from './rotation.ts'
import { decodeTicket, encodeTicket } from './shareLink.ts'
import { mergeAppData, parseAppData } from './validate.ts'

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

describe('rotation', () => {
  const data = appData({ members: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], rotation: { 2026: { 17: 'C', 2: '' } } })
  it('repeats full turns, then uses edits', () => {
    expect(pickerForWeek(data, 2026, 2, 1)).toBe('A')
    expect(pickerForWeek(data, 2026, 2, 16)).toBe('H')
    expect(pickerForWeek(data, 2026, 2, 18)).toBeNull()
    expect(pickerForWeek(data, 2026, 2, 17)).toBe('C')
    expect(pickerForWeek(data, 2026, 2, 2)).toBeNull()
    expect(pickerForWeek(data, 2026, 3, 1)).toBeNull()
  })
})

describe('share links', () => {
  it('keeps the ticket, drops results, and handles accents', () => {
    const original = ticket({ legs: [leg({ playerName: 'José Núñez', result: 'hit', resultSource: 'manual' })] })
    const encoded = encodeTicket(original)
    expect(encoded).toMatch(/^[\w-]+$/)
    expect(decodeTicket(encoded)).toMatchObject({
      origin: 'shared',
      stake: 10,
      legs: [{ playerName: 'José Núñez', result: 'pending', resultSource: null, odds: 200 }],
    })
  })
  it('rejects nonsense', () => {
    expect(decodeTicket('%%%')).toBeNull()
    expect(decodeTicket(btoa('{"legs":[{}]}'))).toBeNull()
  })
})

describe('import', () => {
  it('round-trips and refuses damaged files', () => {
    const data = appData({ tickets: [ticket()], tripGoal: 900 })
    expect(parseAppData(JSON.parse(JSON.stringify(data)))).toEqual(data)
    expect(parseAppData({ ...data, tickets: [{ id: 'broken' }] })).toBeNull()
    expect(parseAppData({ version: 9 })).toBeNull()
  })
  it('reads tickets saved before other props existed as touchdown picks', () => {
    const without = (value: object, ...keys: string[]) => Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)))
    const oldLeg = without(leg(), 'market', 'line', 'actual')
    const oldTicket = without(ticket(), 'contributors', 'boxed')
    const oldData = without(appData({ tripGoal: 900 }), 'buyIn', 'algorithm')
    const upgraded = parseAppData({ ...oldData, tickets: [{ ...oldTicket, legs: [oldLeg] }] })
    expect(upgraded).toEqual(appData({ tripGoal: 900, tickets: [ticket()] }))
  })
  it('merges without duplicating or replacing', () => {
    const existing = appData({ tickets: [ticket({ stake: 25 })] })
    const incoming = appData({ tickets: [ticket(), ticket({ id: 'new' })], members: ['Andy'] })
    const merged = mergeAppData(existing, incoming)
    expect(merged.tickets.map(({ id, stake }) => [id, stake])).toEqual([['ticket-1', 25], ['new', 10]])
    expect(merged.members).toEqual(['Josh', 'Fortin', 'Andy'])
  })
})

describe('data store', () => {
  const memoryStorage = (initial: unknown = null) => {
    let saved = initial
    const storage: StorageAdapter = {
      read: async () => saved,
      write: async (value) => {
        saved = value
      },
      subscribe: () => () => {},
    }
    return { storage, saved: () => saved }
  }
  it('applies overlapping updates in order without losing any', async () => {
    const memory = memoryStorage()
    const store = createDataStore(memory.storage)
    await store.ready
    await Promise.all(
      ['a', 'b', 'c'].map((id) =>
        store.update((data) => ({ ...data, tickets: [...data.tickets, ticket({ id })] })),
      ),
    )
    expect(store.getSnapshot().tickets.map(({ id }) => id)).toEqual(['a', 'b', 'c'])
    expect(memory.saved()).toEqual(store.getSnapshot())
  })
  it('never overwrites data it cannot read', async () => {
    const memory = memoryStorage({ version: 99 })
    const store = createDataStore(memory.storage)
    await expect(store.ready).rejects.toThrow('could not be read')
    await expect(store.update((data) => data)).rejects.toThrow()
    expect(memory.saved()).toEqual({ version: 99 })
  })
})
