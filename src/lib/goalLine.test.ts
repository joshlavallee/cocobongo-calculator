import { describe, expect, it } from 'vitest'
import { goalLineWarnings, type GoalLinePlayer } from './goalLine.ts'

const player = (name: string, position: string, season: number, recent: number, shortCarries = 0, shortTouchdowns = 0): GoalLinePlayer => ({ id: name, name, position, looks: [season, recent], shortCarries, shortTouchdowns })

describe('goal line warnings', () => {
  it('spots a tight end with a set play', () => {
    expect(goalLineWarnings([player('Runner', 'RB', 8, 2, 4, 1), player('Tight End', 'TE', 7, 2, 6, 4)])).toEqual(['Tight End (TE) has a set play near the goal line: 6 carries from the 1 to the 3, 4 touchdowns.'])
  })
  it('spots someone taking over, unless that player is out', () => {
    const team = [player('Old Back', 'RB', 7, 0), player('New Back', 'RB', 6, 6), player('Receiver', 'WR', 3, 1)]
    expect(goalLineWarnings(team)).toEqual(['New Back (RB) has taken over inside the 5: 6 of the last 7 chances. Old Back had 7 of 9 before that, and none since.'])
    expect(goalLineWarnings(team, new Set(['New Back']))).toEqual([])
    expect(goalLineWarnings(team, new Set(), new Set(['Old Back']))).toEqual([])
  })
  it('says nothing about a back who keeps the job, or a quarterback who seldom runs', () => {
    expect(goalLineWarnings([player('Runner', 'RB', 12, 4, 9, 5), player('Passer', 'QB', 2, 0, 2, 1)])).toEqual([])
    expect(goalLineWarnings([])).toEqual([])
  })
})
