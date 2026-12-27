/**
 * Turns the pictures in tickets/ into public/data/tickets.json, which every visitor sees.
 *   npm run tickets
 * See tickets/README.md for what can go in the folder.
 */
import './nfl/steady.ts'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { unpackNfl, type NflFile } from '../src/lib/model/nflFile.ts'
import { PAGE_BREAK } from '../src/lib/readSlip.ts'
import { weekFromNumber, weekLabel, weekNumber } from '../src/lib/season.ts'
import { buildTicket, isSameTicket, parseNotes, planTicket, type PlannedTicket, type SlipSource } from '../src/lib/slipTicket.ts'
import { ticketResult } from '../src/lib/tickets.ts'
import { formatMoney } from '../src/lib/odds.ts'
import type { Ticket } from '../src/types.ts'
import { settleTicket } from './nfl/settle.ts'
import { closeReader, scheduleFor, textInPicture } from './nfl/slips.ts'

const root = path.resolve(import.meta.dirname, '..')
const folder = path.join(root, 'tickets')
const target = path.join(root, 'public/data/tickets.json')
const readings = path.join(root, '.cache/tickets')
const PICTURE = /\.(png|jpe?g|webp)$/i

const problems: string[] = []

/** Each picture is read once; its text is kept in .cache. */
async function readPicture(file: string): Promise<string> {
  const picture = await readFile(file)
  const saved = path.join(readings, `${createHash('sha256').update(picture).digest('hex')}.txt`)
  if (existsSync(saved)) return readFile(saved, 'utf8')
  const text = await textInPicture(picture)
  await mkdir(readings, { recursive: true })
  await writeFile(saved, text)
  return text
}

/** A picture, a folder of pictures, or a text file. Notes share the picture's name. */
async function findSources(): Promise<SlipSource[]> {
  const entries = (await readdir(folder, { withFileTypes: true })).filter(({ name }) => !name.startsWith('.') && name.toLowerCase() !== 'readme.md')
  const byName = Map.groupBy(entries, (entry) => (entry.isDirectory() ? entry.name : path.parse(entry.name).name))
  const sources: SlipSource[] = []
  for (const [name, group] of [...byName].sort(([first], [second]) => first.localeCompare(second, 'en', { numeric: true }))) {
    const pictures: string[] = []
    let notes = ''
    for (const entry of group) {
      const location = path.join(folder, entry.name)
      const files = entry.isDirectory() ? (await readdir(location)).filter((file) => !file.startsWith('.')).sort().map((file) => path.join(location, file)) : [location]
      for (const file of files) {
        if (PICTURE.test(file)) pictures.push(file)
        else if (/\.txt$/i.test(file)) notes += `${await readFile(file, 'utf8')}\n`
        else problems.push(`${path.relative(folder, file)}: only PNG, JPG, WebP and TXT files can be read.`)
      }
    }
    const { text, voided } = parseNotes(notes)
    try {
      const read = text || (await Promise.all(pictures.map(readPicture))).join(PAGE_BREAK)
      if (read) sources.push({ name, text: read, voided })
    } catch (error) {
      problems.push(`${name}: the picture couldn't be opened. ${error instanceof Error ? error.message : ''}`)
    }
  }
  return sources
}

const data = unpackNfl(JSON.parse(await readFile(path.join(root, 'public/data/nfl.json'), 'utf8')) as NflFile)
await mkdir(folder, { recursive: true })
const plans: PlannedTicket[] = []
const sources = await findSources()
if (sources.length === 0 && problems.length === 0) {
  // A copy of the project without the pictures must not wipe the published history.
  console.log('No tickets in the folder, so nothing was changed.')
  process.exit()
}
for (const source of sources) {
  const plan = planTicket(source, data)
  if (typeof plan === 'string') problems.push(`${source.name}: skipped, ${plan}`)
  else plans.push(plan)
}
await closeReader()

const tickets: Ticket[] = []
for (const plan of plans) {
  const { name } = plan.source
  const schedule = await scheduleFor(plan, data).catch(() => {
    problems.push(`${weekLabel(weekFromNumber(plan.season, plan.week))}'s games couldn't be loaded. Run this again so its results can fill in.`)
    return undefined
  })
  const built = buildTicket(plan, data, schedule)
  if (typeof built === 'string') { problems.push(`${name}: skipped, ${built}`); continue }
  const twin = tickets.find((ticket) => isSameTicket(ticket, built.ticket))
  if (twin) { problems.push(`${name}: skipped, it has the same picks as ${twin.id.replace('folder-', '')}.`); continue }
  const settled = await settleTicket(built.ticket, data.season)
  tickets.push(settled.ticket)
  problems.push(...[...built.warnings, ...settled.warnings].map((warning) => `${name}: ${warning}`))
}
tickets.sort((first, second) => first.season - second.season || weekNumber(first) - weekNumber(second))
await writeFile(target, `${JSON.stringify(tickets, null, 1)}\n`)

for (const { season, seasonType, week, legs, payout } of tickets) {
  const hits = legs.filter(({ result }) => result === 'hit').length
  console.log(`${season} ${weekLabel({ seasonType, week }).padEnd(23)}  ${hits} of ${legs.length} hit  ${ticketResult(legs)}  ${payout === null ? 'payout not read' : `to win ${formatMoney(payout)}`}`)
}
console.log(`Saved ${tickets.length} ${tickets.length === 1 ? 'ticket' : 'tickets'}.`)
if (problems.length > 0) console.log(`\nCheck these:\n${problems.map((problem) => `- ${problem}`).join('\n')}`)
