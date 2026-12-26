import { describe, expect, it, vi } from 'vitest'
import { leg, ticket } from '../test/fixtures.ts'
import { DONE, PROBLEM, ticketId, type DiscordMessage } from './discordTickets.ts'
import { habitsOf, isInChannel, mergePersonal, parsePersonal, readBackTo, type ChannelRule, type PersonalTicket } from './personalTickets.ts'

const idAt = (time: string) => String(BigInt(Date.parse(time) - 1_420_070_400_000) << 22n)
const picture = { url: 'https://cdn.discordapp.com/attachments/1/2/slip.png', filename: 'slip.png', size: 1000 }
const post = (time: string, userId: string, changes: Partial<DiscordMessage> = {}): DiscordMessage => ({ id: idAt(time), content: '', author: { id: userId }, attachments: [picture], ...changes })
const marked = (emoji: string) => [{ me: true, emoji: { name: emoji } }]
const KEYS: Record<string, string> = { '1': 'a'.repeat(16), '2': 'b'.repeat(16) }
const names: Record<string, string> = { '1': 'Ann', '2': 'Bob' }
const ownerOf = ({ author }: DiscordMessage) => ({ id: KEYS[author.id!]!, name: names[author.id!]! })
const from = (message: DiscordMessage, playerId = '1'): PersonalTicket => ({ ...ticket({ id: ticketId(message.id), week: 16, legs: [leg({ playerId })] }), owner: ownerOf(message).id, sealedStake: null })
const since = Date.parse('2026-08-01')
const merge = (published: PersonalTicket[], messages: DiscordMessage[], playerOf: (message: DiscordMessage) => string = ({ id }) => id) =>
  mergePersonal(published, messages, since, async (message) => ({ ticket: from(message, playerOf(message)), warnings: [] }), ownerOf)

describe("people's own tickets", () => {
  it('keeps every ticket of a week, each under whoever posted it, and answers them by name', async () => {
    const posts = [post('2026-12-26T18:00Z', '1'), post('2026-12-26T19:00Z', '1'), post('2026-12-26T20:00Z', '2')]
    const { tickets, replies } = await merge([], posts)
    expect(tickets.map(({ owner }) => owner)).toEqual([KEYS['1'], KEYS['1'], KEYS['2']])
    expect(replies.map(({ content }) => /^\*\*(\w+), your Week 16 ticket is uploaded/.exec(content!)?.[1])).toEqual(['Ann', 'Ann', 'Bob'])
    expect(replies[2]!.content).toContain(`#/personal/${KEYS['2']}`)
  })
  it('leaves out a second picture of the same bet, but not the same bet by someone else', async () => {
    const { tickets, replies } = await merge([], [post('2026-12-26T18:00Z', '1'), post('2026-12-26T19:00Z', '1'), post('2026-12-26T20:00Z', '2')], () => '7')
    expect(tickets.map(({ owner }) => owner)).toEqual([KEYS['1'], KEYS['2']])
    expect(replies[1]).toMatchObject({ emoji: DONE, content: expect.stringContaining('already on the site') as string })
  })
  it('does not read a published post again, drops a deleted one, and keeps ones too old to list', async () => {
    const live = post('2026-12-26T18:00Z', '1', { reactions: marked(DONE) })
    const older = { ...from(post('2026-02-01T18:00Z', '2')), season: 2025 }
    const read = vi.fn()
    const { tickets, replies } = await mergePersonal([from(live), from(post('2026-12-20T18:00Z', '1')), older], [live], since, read, ownerOf)
    expect(tickets.map(({ id }) => id)).toEqual([older.id, ticketId(live.id)])
    expect([replies, read.mock.calls]).toEqual([[], []])
  })
  it('adds a boost written on a saved post later, without answering again', async () => {
    const message = post('2026-12-26T18:00Z', '1', { content: 'boost: 50%', reactions: marked(DONE) })
    const { tickets, replies } = await merge([{ ...from(message), boost: null }], [message])
    expect([tickets[0]?.boost, replies]).toEqual([50, []])
    expect(readBackTo(ownerOf(message), { ...tickets[0]!, payout: 102.5 }, [])).toContain('to win $102.50 with a 50% profit boost')
  })
  it('explains a post it cannot use once', async () => {
    const problem = async () => 'no picks could be read.'
    const first = await mergePersonal([], [post('2026-12-26T18:00Z', '1')], since, problem, ownerOf)
    expect(first).toMatchObject({ tickets: [], replies: [{ emoji: PROBLEM, content: expect.stringContaining("Ann, I couldn't use this ticket") as string }] })
    expect((await mergePersonal([], [post('2026-12-26T18:00Z', '1', { reactions: marked(PROBLEM) })], since, problem, ownerOf)).replies).toEqual([])
  })
  it('does not let a name change how a message looks', () => {
    expect(readBackTo({ id: KEYS['1']!, name: '**@everyone**' }, ticket(), [])).toContain('**\\*\\*\\@everyone\\*\\*, your')
  })
  it('reads the file back as it was written, and says when part of it is damaged', () => {
    const file = { members: [{ id: KEYS['1']!, name: 'Ann' }], tickets: [from(post('2026-12-26T18:00Z', '1'))] }
    expect(parsePersonal(JSON.parse(JSON.stringify(file)))).toEqual({ ...file, isDamaged: false })
    expect(parsePersonal({ ...file, tickets: [{ ...file.tickets[0], owner: '123456789' }] })).toMatchObject({ tickets: [], isDamaged: true })
    expect(parsePersonal(null)).toEqual({ members: [], tickets: [], isDamaged: true })
  })
})

describe('who is in the channel', () => {
  const VIEW = String(1 << 10)
  const isIn = (rules: ChannelRule[], userId: string, ...roles: string[]) => isInChannel('9', rules, { userId, roles })
  const shared = [{ id: '9', allow: '0', deny: VIEW }, { id: '5', allow: VIEW, deny: '0' }, { id: '2', allow: VIEW, deny: '0' }, { id: '3', allow: '0', deny: VIEW }]
  it('lists people a private channel was shared with, by name or role, and nobody else', () => {
    expect([isIn(shared, '2'), isIn(shared, '1', '5'), isIn(shared, '3', '5'), isIn(shared, '1')]).toEqual([true, true, false, false])
  })
  it('leaves out an administrator who was never added', () => {
    expect(isIn(shared, '100', 'admin-role')).toBe(false)
  })
  it('lists everyone when the channel is open to all', () => {
    expect(isIn([], '1')).toBe(true)
  })
})

describe('habits', () => {
  it('counts every pick and names a favourite only once it repeats', () => {
    const own = [ticket({ legs: [leg({ playerName: 'Ann Back' }), leg({ playerName: 'Ann Back', market: 'rec', line: 4 })] }), ticket({ legs: [leg({ playerName: 'Other', teamAbbreviation: 'CCC' })] })]
    expect(habitsOf(own)).toMatchObject({ picks: 3, picksPerTicket: 1.5, favourites: { prop: { label: 'Anytime touchdown', picks: 2 }, player: { label: 'Ann Back', picks: 2 }, team: { label: 'AAA', picks: 2 } } })
    expect(habitsOf([ticket()])?.favourites.player).toBeNull()
    expect(habitsOf([])).toBeNull()
  })
})
