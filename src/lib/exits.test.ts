import { describe, expect, it } from 'vitest'
import { exitFrom, exitKey, exitText, injuryNotes, packExit, reportAfter, unpackExits, type ExitClues } from './exits.ts'

const clues = (changes: Partial<ExitClues> = {}): ExitClues => ({ note: null, lastTouch: { quarter: 1, clock: '09:27' }, snaps: 0.9, usualSnaps: 0.9, report: null, ...changes })
const out = { injury: 'Knee', isOut: true, isLimited: false }
const note = { quarter: 4, clock: '07:42' }

describe('who left a game hurt', () => {
  it('reads the notes on a play', () => {
    expect(injuryNotes('(7:42) 18-C.Williams scrambles. CHI-18-C.Williams was injured during the play.')).toEqual({ hurt: ['CHI|C.Williams'], returned: [] })
    expect(injuryNotes("NE-5-Dr.Jones was injured during the play. ** Injury Update: LAC-83-A.St-Brown has returned to the game.")).toEqual({ hurt: ['NE|Dr.Jones'], returned: ['LAC|A.St-Brown'] })
    expect(injuryNotes('DET-14-A.St. Brown was injured during the play.').hurt).toEqual(['DET|A.St. Brown'])
  })
  it('needs more than a note, because most players carry on', () => {
    expect(exitFrom(clues({ note }))).toBeNull()
    expect(exitFrom(clues({ note, report: out }))).toMatchObject({ isNoted: true, quarter: 4, injury: 'Knee' })
    expect(exitFrom(clues({ note, snaps: 0.4 }))).toMatchObject({ isNoted: true, injury: null })
  })
  it('without a note, needs both missing snaps and an injury afterwards', () => {
    expect(exitFrom(clues({ snaps: 0.25 }))).toBeNull()
    expect(exitFrom(clues({ report: out }))).toBeNull()
    expect(exitFrom(clues({ snaps: 0.25, report: out }))).toMatchObject({ isNoted: false, quarter: 1, clock: '09:27' })
    expect(exitFrom(clues({ snaps: 0.05, usualSnaps: 0.15, report: out }))).toBeNull()
    expect(exitFrom(clues({ snaps: null, report: out }))).toBeNull()
  })
  it('uses the first report after the game, skips a bye, and ignores rest days', () => {
    const row = (week: number, injury: string, status = '') => ({ week: String(week), report_primary_injury: injury, practice_primary_injury: '', report_status: status, practice_status: '' })
    expect(reportAfter([row(2, 'Toe'), row(5, 'Knee', 'Out'), row(4, 'Ankle', 'Out')], 2)).toMatchObject({ injury: 'Ankle', isOut: true })
    expect(reportAfter([row(3, 'Not injury related - resting player')], 2)?.injury).toBeNull()
    expect(reportAfter([row(6, 'Knee', 'Out')], 2)).toBeNull()
  })
  it('says how sure it is, and survives being packed', () => {
    const noted = exitFrom(clues({ note, snaps: 0.86, report: { ...out, injury: 'Hamstring' } }))!
    expect(exitText(noted)).toBe('Left hurt (hamstring) with 7:42 left in the 4th. Played 86% of snaps.')
    const unseen = exitFrom(clues({ lastTouch: null, snaps: 0.01, report: out }))!
    expect(exitText(unseen)).toBe('Probably left hurt (knee). Never had the ball. Played 1% of snaps.')
    expect(unpackExits([packExit('1', 2026, 2, noted), packExit('2', 2026, 2, unseen)])).toEqual(new Map([[exitKey('1', 2026, 2), noted], [exitKey('2', 2026, 2), unseen]]))
    expect(unpackExits(undefined).size).toBe(0)
  })
})
