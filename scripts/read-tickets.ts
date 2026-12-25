/**
 * Turns the pictures in tickets/ into public/data/tickets.json, which every visitor sees.
 *   npm run tickets
 * See tickets/README.md for what can go in the folder.
 */
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { createWorker, type Worker } from 'tesseract.js'
import { fetchGameResult, fetchWeek } from '../src/api/espn.ts'
import { unpackNfl, type NflFile } from '../src/lib/model/nflFile.ts'
import { PAGE_BREAK, simplify } from '../src/lib/readSlip.ts'
import { buildTicket, isSameTicket, needsSchedule, parseNotes, planTicket, settleBySnaps, type PlannedTicket, type SlipSource } from '../src/lib/slipTicket.ts'
import { eventsToGrade, gradeTicket, ticketResult } from '../src/lib/tickets.ts'
import { formatMoney } from '../src/lib/odds.ts'
import type { Game, Leg, Ticket } from '../src/types.ts'
import { loadSnaps } from './nfl/source.ts'

const root = path.resolve(import.meta.dirname, '..')
const folder = path.join(root, 'tickets')
const target = path.join(root, 'public/data/tickets.json')
const readings = path.join(root, '.cache/tickets')
const PICTURE = /\.(png|jpe?g|webp)$/i
const TARGET_WIDTH = 1500

let worker: Worker | undefined
const problems: string[] = []

/** Each picture is read once; its text is kept in .cache. */
async function readPicture(file: string): Promise<string> {
  const picture = await readFile(file)
  const saved = path.join(readings, `${createHash('sha256').update(picture).digest('hex')}.txt`)
  if (existsSync(saved)) return readFile(saved, 'utf8')
  const { width } = await sharp(picture).metadata()
  const { channels } = await sharp(picture).greyscale().stats()
  // Text reads best as large, dark letters on a light background.
  const prepared = sharp(picture).flatten().greyscale().resize({ width: Math.max(width, TARGET_WIDTH) })
  worker ??= await createWorker('eng', 1, { langPath: path.join(root, 'scripts/ocr'), cacheMethod: 'none' })
  const { data } = await worker.recognize(await (channels[0]!.mean < 128 ? prepared.negate() : prepared).png().toBuffer())
  await mkdir(readings, { recursive: true })
  await writeFile(saved, data.text)
  return data.text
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
await worker?.terminate()

const schedules = new Map<string, Game[]>()
const scheduleKey = ({ season, week }: Pick<Ticket, 'season' | 'week'>) => `${season}|${week}`
for (const plan of plans.filter((candidate) => needsSchedule(candidate, data))) {
  if (schedules.has(scheduleKey(plan))) continue
  try {
    schedules.set(scheduleKey(plan), await fetchWeek({ season: plan.season, seasonType: 2, week: plan.week }))
  } catch {
    problems.push(`Week ${plan.week}'s games couldn't be loaded. Run this again so its results can fill in.`)
  }
}

const snapCounts = new Map<number, Awaited<ReturnType<typeof loadSnaps>>>()
/** Null until the week's snap counts are published. */
function snapsFor({ season, week }: Ticket, leg: Leg): number | null {
  const team = leg.teamAbbreviation === 'WSH' ? 'WAS' : leg.teamAbbreviation === 'LAR' ? 'LA' : leg.teamAbbreviation
  const teamRows = (snapCounts.get(season) ?? []).filter((row) => row.team === team && row.week === String(week))
  if (teamRows.length === 0) return null
  return Number(teamRows.find((row) => simplify(row.player!) === simplify(leg.playerName))?.offense_snaps ?? 0)
}

const tickets: Ticket[] = []
for (const plan of plans) {
  const { name } = plan.source
  const built = buildTicket(plan, data, schedules.get(scheduleKey(plan)))
  if (typeof built === 'string') { problems.push(`${name}: skipped, ${built}`); continue }
  const twin = tickets.find((ticket) => isSameTicket(ticket, built.ticket))
  if (twin) { problems.push(`${name}: skipped, it has the same picks as ${twin.id.replace('folder-', '')}.`); continue }
  let { ticket } = built
  const results = await Promise.allSettled(eventsToGrade([ticket], Date.now()).map((eventId) => fetchGameResult(eventId)))
  if (results.some(({ status }) => status === 'rejected')) problems.push(`${name}: some results couldn't be loaded. Run this again.`)
  ticket = gradeTicket(ticket, results.flatMap((result) => (result.status === 'fulfilled' ? result.value : [])))
  if (ticket.legs.some((leg) => leg.needsReview) && !snapCounts.has(plan.season)) {
    snapCounts.set(plan.season, await loadSnaps(plan.season, plan.season === data.season).catch(() => []))
  }
  const settled = settleBySnaps(ticket, (leg) => snapsFor(built.ticket, leg))
  tickets.push(settled.ticket)
  problems.push(...[...built.warnings, ...settled.warnings].map((warning) => `${name}: ${warning}`))
}
tickets.sort((first, second) => first.season - second.season || first.week - second.week)
await writeFile(target, `${JSON.stringify(tickets, null, 1)}\n`)

for (const { season, week, legs, payout } of tickets) {
  const hits = legs.filter(({ result }) => result === 'hit').length
  console.log(`${season} week ${String(week).padStart(2)}  ${hits} of ${legs.length} hit  ${ticketResult(legs)}  ${payout === null ? 'payout not read' : `to win ${formatMoney(payout)}`}`)
}
console.log(`Saved ${tickets.length} ${tickets.length === 1 ? 'ticket' : 'tickets'}.`)
if (problems.length > 0) console.log(`\nCheck these:\n${problems.map((problem) => `- ${problem}`).join('\n')}`)
