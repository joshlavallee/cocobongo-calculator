import { hasMark, type DiscordMessage } from './discordTickets.ts'

/** Marks the bot leaves on a suggestion, so people can see where theirs got to. */
export const IDEA_MARKS = { queue: '💡', planned: '🛠️', shipped: '✅', discarded: '❌' } as const
export type IdeaStatus = keyof typeof IDEA_MARKS
export const IDEA_LABEL = 'idea'
export const PLANNED_LABEL = 'planned'

/** The parts of GitHub's issue object that are used. */
export interface IdeaIssue { body: string | null; state: 'open' | 'closed'; state_reason?: string | null; labels: { name: string }[] }

/** What someone suggests, or null for ordinary chat. */
export function ideaOf({ author, content }: DiscordMessage): string | null {
  const text = author.bot ? null : /^\W*idea[\s*_]*:[\s*_]*([\s\S]+)$/i.exec(content)?.[1]
  // Account ids stay on Discord.
  return text?.replace(/<@[!&]?\d+>/g, '@someone').replace(/<(#|a?:\w+:)\d+>/g, (_, kind: string) => (kind === '#' ? '#channel' : kind.replace(/^a/, ''))).trim() || null
}

const markerFor = (messageId: string) => `<!-- discord:${messageId} -->`
/** Anyone can write an idea, so it can't ping a GitHub user or hide anything in the page. */
const plain = (text: string) => text.replaceAll('@', '@\u200B').replaceAll('<', '&lt;')

export function issueFor(message: DiscordMessage, idea: string, name: string) {
  const firstLine = idea.split('\n')[0]!.trim()
  return {
    title: plain(firstLine.length > 90 ? `${firstLine.slice(0, 89).trimEnd()}…` : firstLine),
    body: `${plain(idea).split('\n').map((line) => `> ${line}`).join('\n')}\n\nSuggested by **${plain(name)}** on Discord.${message.attachments.length > 0 ? ' There is a picture with it there.' : ''}\n\n${markerFor(message.id)}`,
    labels: [IDEA_LABEL],
  }
}

export const issueOf = (issues: IdeaIssue[], messageId: string) => issues.find(({ body }) => body?.includes(markerFor(messageId)))

/** Open ideas wait in the queue until one is labelled as planned. Closing one as completed ships it, and as not planned discards it. */
export const statusOf = ({ state, state_reason: reason, labels }: IdeaIssue): IdeaStatus =>
  state === 'closed' ? (reason === 'completed' ? 'shipped' : 'discarded') : labels.some(({ name }) => name === PLANNED_LABEL) ? 'planned' : 'queue'

/** Marks to add. The first one says it was saved, and stays. */
export const missingMarks = (message: DiscordMessage, status: IdeaStatus): string[] =>
  [...new Set([IDEA_MARKS.queue, IDEA_MARKS[status]])].filter((mark) => !hasMark(message, mark))
