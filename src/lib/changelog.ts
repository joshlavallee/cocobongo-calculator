export interface ChangelogEntry { date: string; title: string; body: string }

const SITE = 'https://joshlavallee.github.io/cocobongo-calculator/'
const DAY = 86_400_000
/** Discord's limit for one message. */
export const MESSAGE_LIMIT = 2000
const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

/** Entries start with "## 2026-12-26: Title". */
export function parseChangelog(text: string): ChangelogEntry[] {
  return text.split(/^## /m).slice(1).flatMap((section) => {
    const [heading = '', ...lines] = section.split('\n')
    const [, date, title] = /^(\d{4}-\d{2}-\d{2}): (.+)$/.exec(heading.trim()) ?? []
    const body = lines.join('\n').trim()
    return date && title && body ? [{ date, title, body }] : []
  })
}

/** The first line of a post, which is how an entry that is already out gets recognised. */
const openingOf = ({ date, title }: ChangelogEntry) => `**🍑 What's new, ${dateFormat.format(Date.parse(date))}: ${title}**`

/** Channel names become links when their ids are known. */
export function changelogMessage(entry: ChangelogEntry, channels: Record<string, string | null> = {}): string {
  const body = Object.entries(channels).reduce((text, [name, id]) => (id ? text.replaceAll(name, `<#${id}>`) : text), entry.body)
  return `${openingOf(entry)}\n<${SITE}>\n\n${body.replace(/^### (.+)$/gm, '**$1**')}`
}

/** Entries from the last week that aren't in the channel yet, oldest first. */
export function unpostedEntries(entries: ChangelogEntry[], messages: { author: { bot?: boolean }; content: string }[], now: number): ChangelogEntry[] {
  return entries
    .filter((entry) => now - Date.parse(entry.date) < 8 * DAY && !messages.some(({ author, content }) => author.bot && content.startsWith(openingOf(entry))))
    .toReversed()
}
