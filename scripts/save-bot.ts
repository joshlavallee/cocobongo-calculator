/**
 * Saves the bot's picks for games that haven't kicked off, and settles the finished ones.
 * Best Bet, which is scored against us, goes to public/data/bot.json. The other styles go to public/data/bot-styles.json.
 * The lines those picks used go to public/data/lines.json, so the site doesn't have to ask for every game's.
 *   npm run bot      (part of npm run data, and of every publish)
 * The published site is the record between commits, so picks saved by the daily publish are read back from there.
 */
import './nfl/steady.ts'
import { readFile, writeFile } from 'node:fs/promises'
import { fetchBookLines, fetchCurrentScoreboard, fetchInjuries, fetchWeek } from '../src/api/espn.ts'
import { fetchWeekWeather, needsForecast } from '../src/api/weather.ts'
import { botId, legFromPick, mergeBotPicks, pickText, type StyleLegs } from '../src/lib/botHistory.ts'
import type { LinesFile } from '../src/lib/linesFile.ts'
import { BOT_STYLE_IDS, BOT_STYLES, botTicket, type BotStyle } from '../src/lib/model/bot.ts'
import { propsForGame } from '../src/lib/model/candidates.ts'
import { unpackNfl, type NflFile } from '../src/lib/model/nflFile.ts'
import { weekLabel, weekNumber } from '../src/lib/season.ts'
import { DEFAULT_ALGORITHM, parseTicket } from '../src/lib/validate.ts'
import type { Ticket } from '../src/types.ts'
import { settleTicket } from './nfl/settle.ts'

const SITE = 'https://joshlavallee.github.io/cocobongo-calculator/'
const fileFor = (name: string) => new URL(`../public/data/${name}.json`, import.meta.url)
const parseHistory = (file: unknown) => (Array.isArray(file) ? file.flatMap((ticket) => parseTicket(ticket) ?? []) : [])

/** Fails loudly on anything but "not there yet": publishing without the saved picks would erase them. */
async function publishedHistory(name: string): Promise<Ticket[]> {
  const response = await fetch(`${SITE}data/${name}.json?at=${Date.now()}`, { signal: AbortSignal.timeout(30_000) })
  if (response.status === 404) return []
  if (!response.ok) throw new Error(`The published picks couldn't be read (${response.status}).`)
  return parseHistory(await response.json())
}

const data = unpackNfl(JSON.parse(await readFile(new URL('../public/data/nfl.json', import.meta.url), 'utf8')) as NflFile)
const { current } = await fetchCurrentScoreboard()

/** Null when something the picks depend on couldn't be loaded, so the earlier picks stay. */
async function freshPicks(): Promise<StyleLegs | null> {
  try {
    const games = (await fetchWeek(current)).filter(({ state }) => state === 'pre')
    const [injuries, weather, ...lines] = await Promise.all([
      fetchInjuries(), fetchWeekWeather(games.filter((game) => needsForecast(game, Date.now()))), ...games.map(({ id }) => fetchBookLines(id).catch(() => undefined)),
    ])
    const saved: LinesFile = { updatedAt: new Date().toISOString(), games: Object.fromEntries(games.flatMap(({ id }, index) => (Object.keys(lines[index] ?? {}).length > 0 ? [[id, lines[index]!]] : []))) }
    await writeFile(new URL('../public/data/lines.json', import.meta.url), JSON.stringify(saved))
    const props = games.map((game, index) => propsForGame({
      game, data, injuries, bookLines: lines[index], weather: weather[game.id] ?? null, algorithm: DEFAULT_ALGORITHM, record: new Map(),
    }))
    return Object.fromEntries(BOT_STYLE_IDS.map((style) => [style, botTicket(props, style).map(legFromPick)])) as unknown as StyleLegs
  } catch (error) {
    console.warn(`New picks couldn't be worked out, so the saved ones stay. ${error instanceof Error ? error.message : ''}`)
    return null
  }
}

const now = Date.now()
const fresh = await freshPicks()

/** Adds each style's picks to its own history, and settles what has finished. */
async function save(name: string, styles: BotStyle[]): Promise<Ticket[]> {
  const local = await readFile(fileFor(name), 'utf8').then((text) => parseHistory(JSON.parse(text)), () => [])
  const published = await publishedHistory(name)
  const merged = styles.flatMap((style) => {
    const isStyle = (ticket: Ticket) => ticket.id === botId(ticket, style)
    const histories = [published, local].map((history) => history.filter(isStyle))
    const saved = histories.map((history) => history.find(({ id }) => id === botId(current, style))).find(Boolean)
    return mergeBotPicks(histories, current, fresh?.[style] ?? saved?.legs ?? [], now, style)
  })
  const settled = (await Promise.all(merged.map((ticket) => settleTicket(ticket, data.season)))).map(({ ticket }) => ticket)
  settled.sort((first, second) => first.season - second.season || weekNumber(first) - weekNumber(second))
  await writeFile(fileFor(name), `${JSON.stringify(settled, null, 1)}\n`)
  return settled
}

const best = await save('bot', ['best'])
const others = await save('bot-styles', BOT_STYLE_IDS.filter((style) => style !== 'best'))
for (const style of BOT_STYLE_IDS) {
  const legs = [...best, ...others].find(({ id }) => id === botId(current, style))?.legs ?? []
  console.log(`${weekLabel(current)}, ${BOT_STYLES[style].label}: ${legs.length} picks saved, ${legs.filter(({ result }) => result !== 'pending').length} settled.`)
  if (style === 'best') for (const leg of legs) console.log(`  ${pickText(leg)}: ${Math.round((leg.modelProbability ?? 0) * 100)}%${leg.result === 'pending' ? '' : `, ${leg.result}`}`)
}
