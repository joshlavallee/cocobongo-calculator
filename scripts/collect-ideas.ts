/**
 * Saves suggestions from the updates channel as GitHub issues, and marks each message with where its idea got to.
 *   npm run ideas    GitHub runs it every night, just before the updates go out
 * Logs never quote an idea or name anyone.
 */
import './nfl/steady.ts'
import { IDEA_LABEL, ideaOf, issueFor, issueOf, missingMarks, statusOf, type IdeaIssue } from '../src/lib/ideas.ts'
import { addReaction, listMessages, namesOf, SEASON_MS, updatesChannel } from './nfl/discord.ts'

const { GITHUB_TOKEN: key, GITHUB_REPOSITORY: repository } = process.env

async function github<Shape>(path: string, body?: unknown): Promise<Shape> {
  const response = await fetch(`https://api.github.com/repos/${repository}${path}`, {
    method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(20_000), ...(body !== undefined && { body: JSON.stringify(body) }),
    headers: { Authorization: `Bearer ${key}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
  })
  if (!response.ok) throw new Error(`GitHub refused the ideas (${response.status}).`)
  return await response.json() as Shape
}

async function savedIdeas(): Promise<IdeaIssue[]> {
  const issues: IdeaIssue[] = []
  for (let page = 1; ; page++) {
    const batch = await github<IdeaIssue[]>(`/issues?labels=${IDEA_LABEL}&state=all&per_page=100&page=${page}`)
    issues.push(...batch)
    if (batch.length < 100) return issues
  }
}

if (!updatesChannel || !key || !repository) console.log('Ideas are only collected on GitHub, once the updates channel is set up.')
else {
  const ideas = (await listMessages(updatesChannel, Date.now() - SEASON_MS)).toReversed().flatMap((message) => { const idea = ideaOf(message); return idea ? [{ message, idea }] : [] })
  const issues = await savedIdeas()
  const fresh = ideas.filter(({ message }) => !issueOf(issues, message.id))
  const names = await namesOf(updatesChannel, fresh.flatMap(({ message }) => message.author.id ?? []))
  for (const { message, idea } of fresh) {
    const { author } = message
    issues.push(await github<IdeaIssue>('/issues', issueFor(message, idea, names.get(author.id ?? '') ?? author.global_name ?? author.username ?? 'Someone')))
  }
  // Marked only after it's saved, so a mark always means something.
  for (const { message } of ideas) for (const mark of missingMarks(message, statusOf(issueOf(issues, message.id)!))) await addReaction(updatesChannel, message.id, mark)
  const queued = issues.filter((issue) => statusOf(issue) === 'queue').length
  console.log(`${fresh.length} new. ${queued} waiting to be discussed.`)
}
