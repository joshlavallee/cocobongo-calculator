/**
 * Saves the bot's picks for games that haven't kicked off to public/data/bot.json, and settles the finished ones.
 * The lines those picks used go to public/data/lines.json, so the site doesn't have to ask for every game's.
 *   npm run bot      (part of npm run data, and of every publish)
 * The published site is the record between commits, so picks saved by the daily publish are read back from there.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { fetchBookLines, fetchCurrentScoreboard, fetchInjuries, fetchWeek } from '../src/api/espn.ts'
import { fetchWeekWeather, needsForecast } from '../src/api/weather.ts'
import { legFromPick, mergeBotPicks, pickText } from '../src/lib/botHistory.ts'
import type { LinesFile } from '../src/lib/linesFile.ts'
import { botTicket } from '../src/lib/model/bot.ts'
import { propsForGame } from '../src/lib/model/candidates.ts'
import { unpackNfl, type NflFile } from '../src/lib/model/nflFile.ts'
import { weekLabel, weekNumber } from '../src/lib/season.ts'
import { DEFAULT_ALGORITHM, parseTicket } from '../src/lib/validate.ts'
import type { Leg, Ticket } from '../src/types.ts'
import { settleTicket } from './nfl/settle.ts'

const SITE = 'https://joshlavallee.github.io/cocobongo-calculator/'
const target = new URL('../public/data/bot.json', import.meta.url)
const parseHistory = (file: unknown) => (Array.isArray(file) ? file.flatMap((ticket) => parseTicket(ticket) ?? []) : [])

/** Fails loudly on anything but "not there yet": publishing without the saved picks would erase them. */
async function publishedHistory(): Promise<Ticket[]> {
  const response = await fetch(`${SITE}data/bot.json?at=${Date.now()}`, { signal: AbortSignal.timeout(30_000) })
  if (response.status === 404) return []
  if (!response.ok) throw new Error(`The published picks couldn't be read (${response.status}).`)
  return parseHistory(await response.json())
}

const local = await readFile(target, 'utf8').then((text) => parseHistory(JSON.parse(text)), () => [])
const published = await publishedHistory()
const data = unpackNfl(JSON.parse(await readFile(new URL('../public/data/nfl.json', import.meta.url), 'utf8')) as NflFile)
const { current } = await fetchCurrentScoreboard()

/** Null when something the picks depend on couldn't be loaded, so the earlier picks stay. */
async function freshPicks(): Promise<Leg[] | null> {
  try {
    const games = (await fetchWeek(current)).filter(({ state }) => state === 'pre')
    const [injuries, weather, ...lines] = await Promise.all([
      fetchInjuries(), fetchWeekWeather(games.filter((game) => needsForecast(game, Date.now()))), ...games.map(({ id }) => fetchBookLines(id).catch(() => undefined)),
    ])
    const saved: LinesFile = { updatedAt: new Date().toISOString(), games: Object.fromEntries(games.flatMap(({ id }, index) => (Object.keys(lines[index] ?? {}).length > 0 ? [[id, lines[index]!]] : []))) }
    await writeFile(new URL('../public/data/lines.json', import.meta.url), JSON.stringify(saved))
    return botTicket(games.map((game, index) => propsForGame({
      game, data, injuries, bookLines: lines[index], weather: weather[game.id] ?? null, algorithm: DEFAULT_ALGORITHM, record: new Map(),
    }))).map(legFromPick)
  } catch (error) {
    console.warn(`New picks couldn't be worked out, so the saved ones stay. ${error instanceof Error ? error.message : ''}`)
    return null
  }
}

const now = Date.now()
const isCurrent = (ticket: Ticket) => ticket.season === current.season && weekNumber(ticket) === weekNumber(current)
const fresh = await freshPicks() ?? [published, local].map((history) => history.find(isCurrent)).find(Boolean)?.legs ?? []
const merged = mergeBotPicks([published, local], current, fresh, now)
const settled = (await Promise.all(merged.map((ticket) => settleTicket(ticket, data.season)))).map(({ ticket }) => ticket)
settled.sort((first, second) => first.season - second.season || weekNumber(first) - weekNumber(second))
await writeFile(target, `${JSON.stringify(settled, null, 1)}\n`)

const latest = settled.find(isCurrent)
console.log(`Saved ${latest?.legs.length ?? 0} bot picks for ${weekLabel(current)}, and ${settled.length} ${settled.length === 1 ? 'week' : 'weeks'} in all.`)
for (const leg of latest?.legs ?? []) console.log(`  ${pickText(leg)}: ${Math.round((leg.modelProbability ?? 0) * 100)}%${leg.result === 'pending' ? '' : `, ${leg.result}`}`)
