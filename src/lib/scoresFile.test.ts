import { describe, expect, it } from 'vitest'
import type { Game } from '../types.ts'
import { isFinished, savedWeek } from './scoresFile.ts'

const game = (week: number, seasonType = 2, completed = true) => ({ id: `${seasonType}-${week}`, season: 2026, seasonType, week, completed }) as Game

describe('saved scores', () => {
  it('finds a week, and keeps playoff rounds apart from it', () => {
    const file = { updatedAt: '', games: [game(1), game(2), game(1, 3)] }
    expect(savedWeek(file, { season: 2026, seasonType: 2, week: 1 })?.map(({ id }) => id)).toEqual(['2-1'])
    expect(savedWeek(file, { season: 2026, seasonType: 2, week: 3 })).toBeNull()
    expect(savedWeek(null, { season: 2026, seasonType: 2, week: 1 })).toBeNull()
  })
  it('only calls a week finished when every game is', () => {
    expect(isFinished([game(1), game(1, 2, false)])).toBe(false)
    expect(isFinished([])).toBe(false)
  })
})
