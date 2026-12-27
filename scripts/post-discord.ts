/**
 * Posts the bot's picks on Sunday morning and the results on Tuesday morning to the group's Discord channel.
 *   npm run discord               posts, when the bot is set up and there is something to say today
 *   npm run discord -- picks      only prints that message. Also: results
 */
import './nfl/steady.ts'
import { readFile } from 'node:fs/promises'
import { messageFor, picksMessage, resultsMessage } from '../src/lib/discord.ts'
import { parseTicket } from '../src/lib/validate.ts'
import type { Ticket } from '../src/types.ts'
import { postMessage, postsChannel } from './nfl/discord.ts'

const load = async (name: string): Promise<Ticket[]> =>
  (JSON.parse(await readFile(new URL(`../public/data/${name}.json`, import.meta.url), 'utf8')) as unknown[]).flatMap((ticket) => parseTicket(ticket) ?? [])

const [group, bot] = await Promise.all([load('tickets'), load('bot')])
const now = Date.now()
const preview = process.argv[2]
if (preview === 'picks' || preview === 'results') {
  console.log((preview === 'picks' ? picksMessage(bot, now) : resultsMessage(group, bot, now)) ?? 'Nothing to post.')
} else {
  const content = messageFor(group, bot, now)
  if (!postsChannel) console.log("The Discord bot isn't set up, so nothing was posted.")
  else if (!content) console.log('Nothing to post today.')
  else {
    await postMessage(postsChannel, content)
    console.log('Posted to Discord.')
  }
}
