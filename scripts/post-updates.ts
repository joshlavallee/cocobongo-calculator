/**
 * Posts new entries from CHANGELOG.md in the updates channel.
 *   npm run updates    GitHub runs it every night at 10 PM Winnipeg time
 */
import './nfl/steady.ts'
import { readFile } from 'node:fs/promises'
import { changelogMessage, parseChangelog, unpostedEntries } from '../src/lib/changelog.ts'
import { listMessages, personalChannel, postMessage, ticketsChannel, updatesChannel } from './nfl/discord.ts'

if (!updatesChannel) console.log('The updates channel is not set up.')
else {
  const entries = parseChangelog(await readFile(new URL('../CHANGELOG.md', import.meta.url), 'utf8'))
  const now = Date.now()
  const fresh = unpostedEntries(entries, await listMessages(updatesChannel, now - 14 * 86_400_000), now)
  for (const entry of fresh) await postMessage(updatesChannel, changelogMessage(entry, { '#cocobongo-group-tickets': ticketsChannel, '#personal-plops': personalChannel, '#cocobongo-updates': updatesChannel }))
  console.log(fresh.length === 0 ? 'Nothing new to post.' : `Posted ${fresh.length} update${fresh.length === 1 ? '' : 's'}.`)
}
