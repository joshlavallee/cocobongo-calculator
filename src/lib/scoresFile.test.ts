import { describe, expect, it } from 'vitest'
import type { Game } from '../types.ts'
import { headToHead, isFinished, savedWeek, scoringFileName } from './scoresFile.ts'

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
  it('names a playoff file by its place in the season', () => {
    expect([scoringFileName({ season: 2026, seasonType: 2, week: 10 }), scoringFileName({ season: 2026, seasonType: 3, week: 1 })]).toEqual(['2026-10.json', '2026-19.json'])
  })
  it('adds up touchdowns over earlier meetings', () => {
    const playerNames = { 1: 'One', 2: 'Two' }
    const { scorers } = headToHead([], [{ playerNames, touchdownsByPlayerId: { 1: 1, 2: 1 } }, { playerNames, touchdownsByPlayerId: { 2: 2 } }])
    expect(scorers.map(({ name, touchdowns }) => [name, touchdowns])).toEqual([['Two', 3], ['One', 1]])
  })
})
