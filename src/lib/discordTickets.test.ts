import { describe, expect, it, vi } from 'vitest'
import { leg, ticket } from '../test/fixtures.ts'
import type { Ticket } from '../types.ts'
import { DONE, keepPublished, mergePosts, newPosts, picturesOf, PROBLEM, sourceFrom, ticketId, type DiscordMessage } from './discordTickets.ts'

/** Discord ids hold the time they were made. */
const idAt = (day: string) => String(BigInt(Date.parse(`${day}T12:00Z`) - 1_420_070_400_000) << 22n)
const picture = { url: 'https://cdn.discordapp.com/attachments/1/2/slip.png?ex=1', filename: 'slip.png', size: 1000 }
const post = (day: string, changes: Partial<DiscordMessage> = {}): DiscordMessage => ({ id: idAt(day), content: '', author: {}, attachments: [picture], ...changes })
const marked = (emoji: string) => [{ me: true, emoji: { name: emoji } }]
const from = (message: DiscordMessage, changes: Partial<Ticket> = {}) => ticket({ id: ticketId(message.id), week: 17, legs: [leg()], ...changes })
const since = Date.parse('2026-08-01')
const never = vi.fn()

describe('tickets from Discord', () => {
  it('notices pictures and typed tickets, but not chat, bots or other sites', () => {
    const chat = post('2027-01-03', { attachments: [], content: 'that ticket was brutal' })
    const typed = post('2027-01-03', { attachments: [], content: 'Ticket week 17\nWill Test anytime TD' })
    const elsewhere = post('2027-01-03', { attachments: [{ ...picture, url: 'https://cdn.discordapp.com.example.com/slip.png' }] })
    expect(newPosts([chat, typed, elsewhere, post('2027-01-03', { author: { bot: true } }), post('2027-01-03', { reactions: marked(DONE) })])).toEqual([typed])
    expect(picturesOf(post('2027-01-03', { attachments: [{ ...picture, size: 50_000_000 }] }))).toEqual([])
  })
  it('lets a caption refund a pick, but never replace the picture', () => {
    const captioned = post('2027-01-03', { content: 'good luck boys\nvoid: Will Test' })
    expect(sourceFrom(captioned, 'read text')).toEqual({ id: ticketId(captioned.id), name: 'good luck boys', text: 'read text', voided: ['Will Test'] })
    expect(sourceFrom(post('2027-01-03', { content: 'Ticket week 17\nWill Test anytime TD' }), '')).toMatchObject({ name: 'Ticket week 17', text: 'Will Test anytime TD' })
  })
  it('uses the newest post of a week and reads its picks back', async () => {
    const wrong = post('2027-01-02', { reactions: marked(DONE) })
    const right = post('2027-01-03')
    const { tickets, replies } = await mergePosts([], [from(wrong)], [wrong, right], since, async (message) => ({ ticket: from(message, { legs: [leg({ playerName: 'Fixed Name' })] }), warnings: ['Check it.'] }))
    expect(tickets.map(({ id }) => id)).toEqual([ticketId(right.id)])
    expect(replies).toHaveLength(1)
    expect(replies[0]).toMatchObject({ messageId: right.id, emoji: DONE })
    expect(replies[0]!.content).toMatch(/Week 17 ticket[^]*Fixed Name[^]*Check it\./)
  })
  it('marks another copy of the same ticket without a second reply', async () => {
    const { tickets, replies } = await mergePosts([], [], [post('2027-01-02'), post('2027-01-03')], since, async (message) => ({ ticket: from(message), warnings: [] }))
    expect(tickets).toHaveLength(1)
    expect(replies.map(({ emoji, content }) => [emoji, content === null])).toEqual([[DONE, false], [DONE, true]])
  })
  it('keeps the ticket from the folder', async () => {
    const folder = ticket({ id: 'folder-a', week: 17, legs: [leg({ playerId: '9', playerName: 'Checked' })] })
    const { tickets, replies } = await mergePosts([folder], [], [post('2027-01-03')], since, async (message) => ({ ticket: from(message), warnings: [] }))
    expect(tickets).toEqual([folder])
    expect(replies[0]!.emoji).toBe(PROBLEM)
  })
  it('explains an unreadable post once, then leaves it alone', async () => {
    const first = await mergePosts([], [], [post('2027-01-03')], since, async () => 'no picks could be read.')
    expect(first.replies[0]).toMatchObject({ emoji: PROBLEM, content: expect.stringContaining('no picks could be read') as string })
    expect(await mergePosts([], [], [post('2027-01-03', { reactions: marked('⚠') })], since, never)).toEqual({ tickets: [], replies: [] })
  })
  it('does not read a published post again, and drops a deleted one', async () => {
    const live = post('2027-01-03', { reactions: marked(DONE) })
    const deleted = post('2026-12-20')
    const older = post('2026-02-01')
    const published = [from(live), from(deleted, { week: 15 }), from(older, { season: 2025, week: 18 })]
    const { tickets, replies } = await mergePosts([], published, [live], since, never)
    expect(tickets.map(({ week }) => week)).toEqual([18, 17])
    expect(replies).toEqual([])
    expect(never).not.toHaveBeenCalled()
  })
  it('keeps published tickets when Discord is down', () => {
    const folder = ticket({ id: 'folder-a', week: 16 })
    expect(keepPublished([folder], [folder, from(post('2027-01-03'))]).map(({ week }) => week)).toEqual([16, 17])
  })
})
