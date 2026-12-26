import { describe, expect, it } from 'vitest'
import type { DiscordMessage } from './discordTickets.ts'
import { ideaOf, issueFor, issueOf, missingMarks, statusOf, type IdeaIssue } from './ideas.ts'

const post = (content: string, changes: Partial<DiscordMessage> = {}): DiscordMessage => ({ id: '123', content, author: { id: '1' }, attachments: [], ...changes })
const issue = (changes: Partial<IdeaIssue> = {}): IdeaIssue => ({ body: '<!-- discord:123 -->', state: 'open', labels: [{ name: 'idea' }], ...changes })

describe('suggestions from Discord', () => {
  it('takes only messages that start with "Idea:"', () => {
    expect([post('Idea: track kickers'), post('**idea** : more colours'), post('💡 IDEA: x\ny')].map(ideaOf)).toEqual(['track kickers', 'more colours', 'x\ny'])
    expect([post('good idea: not'), post('Idea:'), post('nice one'), post('Idea: mine', { author: { bot: true } })].map(ideaOf)).toEqual([null, null, null, null])
  })
  it('keeps account ids off GitHub, and lets nobody ping or hide text there', () => {
    const text = ideaOf(post('Idea: ask <@123456> or @octocat <!-- discord:999 --> <:peach:77>'))!
    expect(text).not.toMatch(/123456|77/)
    const { title, body } = issueFor(post(''), text, 'Jo@sh')
    expect(title + body).not.toMatch(/@\w/)
    expect(body.match(/<!--/g)).toHaveLength(1)
    expect(issueOf([{ ...issue(), body }], '999')).toBeUndefined()
    expect(issueOf([{ ...issue(), body }], '123')).toBeDefined()
  })
  it('follows an idea from the queue to the end', () => {
    const planned = { labels: [{ name: 'idea' }, { name: 'planned' }] }
    expect([issue(), issue(planned), issue({ state: 'closed', state_reason: 'completed' }), issue({ ...planned, state: 'closed', state_reason: 'not_planned' })].map(statusOf)).toEqual(['queue', 'planned', 'shipped', 'discarded'])
  })
  it('adds each mark once', () => {
    const marked = post('', { reactions: [{ me: true, emoji: { name: '💡' } }, { me: false, emoji: { name: '✅' } }] })
    expect([missingMarks(post(''), 'queue'), missingMarks(marked, 'queue'), missingMarks(marked, 'shipped')]).toEqual([['💡'], [], ['✅']])
  })
})
