import { describe, expect, it } from 'vitest'
import { describePlay, kindOf, scoringByPeriod } from './scoring.ts'

const play = (period: number, awayScore: number, homeScore: number) =>
  ({ id: `${period}-${awayScore}-${homeScore}`, period, clock: '5:00', teamId: '1', type: 'Rushing Touchdown', isTouchdown: true, text: '', awayScore, homeScore })

describe('scoring', () => {
  it('splits a play into who, how, and an unusual extra point', () => {
    expect(describePlay('Carnell Tate 3 Yd pass from Cam Ward (Joey Slye Kick)')).toEqual({ name: 'Carnell Tate', detail: '3 yards, from Cam Ward', note: null })
    expect(describePlay('John Bates 1 Yd Rush (Drew Stevens PAT blocked)')).toEqual({ name: 'John Bates', detail: '1 yard', note: 'Drew Stevens PAT blocked' })
    expect(describePlay('Jake Bates 58 Yd Field Goal ')).toEqual({ name: 'Jake Bates', detail: '58 yards', note: null })
    expect(describePlay('Safety')).toEqual({ name: 'Safety', detail: '', note: null })
  })
  it('names the touchdown from the scorer\'s side', () => {
    const kinds = ['Passing Touchdown', 'Rushing Touchdown', 'Interception Return Touchdown', 'Sack Opp Fumble Recovery'].map((type) => kindOf({ type, isTouchdown: true }))
    expect(kinds).toEqual(['Receiving', 'Rushing', 'Interception return', 'Fumble recovery'])
    expect(kindOf({ type: 'Field Goal Good', isTouchdown: false })).toBe('Field goal')
  })
  it('keeps quarters without points, and adds overtime', () => {
    const periods = scoringByPeriod({ completed: true, statusText: 'Final/OT', scoring: [play(1, 7, 0), play(3, 7, 7), play(3, 14, 7), play(5, 14, 10)] })
    expect(periods.map(({ label, plays, away, home }) => [label, plays.length, away, home])).toEqual([
      ['1st quarter', 1, 7, 0], ['2nd quarter', 0, 0, 0], ['3rd quarter', 2, 7, 7], ['4th quarter', 0, 0, 0], ['Overtime', 1, 0, 3],
    ])
  })
  it('stops at the quarter a live game has reached', () => {
    const quarters = (statusText: string) => scoringByPeriod({ completed: false, statusText, scoring: [] }).length
    expect([quarters('8:22 - 3rd'), quarters('Halftime'), quarters('10:00 - OT')]).toEqual([3, 2, 5])
  })
})
