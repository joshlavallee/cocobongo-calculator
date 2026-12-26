import { describe, expect, it } from 'vitest'
import { ticket } from '../test/fixtures.ts'
import { missingTicketMessage } from './discord.ts'

const at = (time: string) => Date.parse(time)

describe('asking for a missing ticket', () => {
  it('waits for the last Sunday check, in October and in December', () => {
    expect(missingTicketMessage([], at('2026-12-27T18:14:00Z'))).toBeNull()
    expect(missingTicketMessage([], at('2026-12-27T18:15:00Z'))).toContain("Week 16 ticket isn't on the site yet.** It was Matty's turn")
    expect(missingTicketMessage([], at('2026-10-04T18:14:00Z'))).toBeNull()
    expect(missingTicketMessage([], at('2026-10-04T18:15:00Z'))).toContain('Week 4')
  })
  it('says nothing once that week is in', () => {
    expect(missingTicketMessage([ticket({ week: 16 })], at('2026-12-27T19:20:00Z'))).toBeNull()
    expect(missingTicketMessage([ticket({ week: 15 })], at('2026-12-27T19:20:00Z'))).not.toBeNull()
  })
  it('names nobody when the whole group places it', () => {
    expect(missingTicketMessage([], at('2027-01-03T19:20:00Z'))).not.toContain('turn')
  })
  it('stays quiet on other days, out of season and on the Sunday off before the Super Bowl', () => {
    for (const time of ['2026-12-28T19:20:00Z', '2026-08-30T18:20:00Z', '2027-02-07T19:20:00Z']) expect(missingTicketMessage([], at(time)), time).toBeNull()
    expect(missingTicketMessage([], at('2027-02-14T19:20:00Z'))).toContain('Super Bowl')
  })
})
