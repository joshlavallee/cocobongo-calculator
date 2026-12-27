/**
 * Messages the site's owner on Discord when a publish or the ticket watcher fails. GitHub runs it as the last step of a failed job.
 *   npm run trouble -- "The site couldn't be published"
 */
import './nfl/steady.ts'
import { DISCORD_ACCOUNTS } from '../src/lib/schedule.ts'
import { directChannel, findAccount, listMessages, personalChannel, postMessage, ticketsChannel, updatesChannel } from './nfl/discord.ts'

/** A long outage fails over and over, and once is enough. */
const QUIET_FOR = 3 * 3_600_000
const OPENING = '⚠️ Coco Bongo needs a look:'

const { GITHUB_REPOSITORY: repository, GITHUB_RUN_ID: run } = process.env
const known = ticketsChannel ?? personalChannel ?? updatesChannel
const owner = DISCORD_ACCOUNTS.Josh
const account = known && owner ? await findAccount(known, owner).catch(() => null) : null
if (!account) console.log('Nobody to tell on Discord.')
else {
  const channel = await directChannel(account)
  const recent = await listMessages(channel, Date.now() - QUIET_FOR, 1).catch(() => [])
  if (recent.some(({ author, content }) => author.bot && content.startsWith(OPENING))) console.log('Already told them in the last few hours.')
  else {
    await postMessage(channel, `${OPENING} ${process.argv[2] ?? 'something failed'}. What's already on the site stays, and the bot tries again by itself while games are on.${repository && run ? `\nWhat happened: https://github.com/${repository}/actions/runs/${run}` : ''}`)
    console.log('Told the owner on Discord.')
  }
}
