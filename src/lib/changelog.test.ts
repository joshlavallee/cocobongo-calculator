import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { changelogMessage, MESSAGE_LIMIT, parseChangelog, unpostedEntries } from './changelog.ts'

const text = '# Changelog\n\nHow it works.\n\n## 2026-12-28: Second\n\n### New\n- Post in #tickets\n\n## 2026-12-26: First\n\n- One\n'
const now = Date.parse('2026-12-29T03:00:00Z')

describe('the changelog', () => {
  it('posts new entries once, oldest first', () => {
    const entries = parseChangelog(text)
    expect(unpostedEntries(entries, [], now).map(({ title }) => title)).toEqual(['First', 'Second'])
    const posted = [{ author: { bot: true }, content: changelogMessage(entries[1]!) }]
    expect(unpostedEntries(entries, posted, now).map(({ title }) => title)).toEqual(['Second'])
    // Someone pasting it themselves doesn't count.
    expect(unpostedEntries(entries, [{ ...posted[0]!, author: {} }], now)).toHaveLength(2)
  })
  it('never digs up old entries', () => {
    expect(unpostedEntries(parseChangelog(text), [], Date.parse('2027-02-01T03:00:00Z'))).toEqual([])
  })
  it('writes headings and channel links the way Discord shows them', () => {
    expect(changelogMessage(parseChangelog(text)[0]!, { '#tickets': '42', '#other': null })).toMatch(/^\*\*🍑 What's new, Dec 28: Second\*\*\n<https.+>\n\n\*\*New\*\*\n- Post in <#42>$/)
  })
  it('has only entries that can be read and fit in one message', () => {
    const file = readFileSync('CHANGELOG.md', 'utf8')
    const entries = parseChangelog(file)
    expect(entries).toHaveLength(file.match(/^## /gm)!.length)
    expect(new Set(entries.map(({ date, title }) => date + title)).size).toBe(entries.length)
    // Room for channel links, which are longer than some names.
    for (const entry of entries) expect(changelogMessage(entry).length, entry.title).toBeLessThan(MESSAGE_LIMIT - 100)
  })
})
