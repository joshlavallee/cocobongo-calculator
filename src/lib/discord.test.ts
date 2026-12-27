import { describe, expect, it } from 'vitest'
import { ticket } from '../test/fixtures.ts'
import { isTurnCallTime, missingTicketMessage, nextTurnCall, turnCall } from './discord.ts'
import { DISCORD_ACCOUNTS, PLACING, realNameOf } from './schedule.ts'

const at = (time: string) => Date.parse(time)

describe('asking for a missing ticket', () => {
  it('waits until the early games have started, in October and in December', () => {
    expect(missingTicketMessage([], at('2026-12-27T18:14:00Z'))).toBeNull()
    expect(missingTicketMessage([], at('2026-12-27T18:15:00Z'))).toContain("Week 16 ticket isn't on the site yet.** It was James's turn")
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

describe('tagging whoever places the ticket', () => {
  it('calls on Sunday from 10 AM in Winnipeg until the late nudge takes over', () => {
    expect(['2026-12-27T14:59:00Z', '2026-12-27T15:00:00Z', '2026-12-27T18:14:00Z', '2026-12-27T18:15:00Z', '2026-12-26T15:00:00Z'].map((time) => isTurnCallTime(at(time)))).toEqual([false, true, true, false, false])
    const call = turnCall([], at('2026-12-27T15:00:00Z'))
    expect(call?.placer).toBe('James')
    expect(call?.write('<@1>')).toContain("**🎟️ Week 16 ticket:** <@1>, you're up!")
  })
  it('stays quiet once the ticket is in, and when the whole group places it', () => {
    expect(turnCall([ticket({ week: 16 })], at('2026-12-27T15:00:00Z'))).toBeNull()
    expect(turnCall([], at('2027-01-03T15:00:00Z'))).toBeNull()
  })
  it('knows when the next call is', () => {
    expect(nextTurnCall(at('2026-12-26T18:00:00Z'))).toBe(at('2026-12-27T15:00:00Z'))
    expect(nextTurnCall(at('2026-12-27T14:59:00Z'))).toBe(at('2026-12-27T15:00:00Z'))
    expect(nextTurnCall(at('2026-12-27T15:00:00Z'))).toBe(at('2027-01-03T15:00:00Z'))
  })
  it('knows everyone by their real name, even after they change their Discord name', () => {
    expect([realNameOf({ id: DISCORD_ACCOUNTS.Justin!.key, name: 'Something new' }), realNameOf({ id: 'other', name: 'desh' }), realNameOf({ id: 'other', name: 'Guest' })]).toEqual(['Justin', 'Eric', 'Guest'])
  })
  it('has a different account for everyone on the list', () => {
    const names = [...new Set(Object.values(PLACING).flat())]
    expect(new Set(names.map((name) => DISCORD_ACCOUNTS[name]?.key)).size).toBe(names.length)
    expect(names.every((name) => DISCORD_ACCOUNTS[name])).toBe(true)
  })
})
