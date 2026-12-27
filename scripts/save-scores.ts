/**
 * Saves every finished week to public/data, so Our Tickets doesn't need ESPN: the scores in scores.json,
 * and who scored in scoring/, one file a week.
 *   npm run scores      (part of npm run data)
 */
import './nfl/steady.ts'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fetchCurrentScoreboard, fetchGameResult, fetchMeetings, fetchSchedule, fetchWeek, type RawSchedule } from '../src/api/espn.ts'
import { headToHead, isFinished, scoringFileName, type ScoresFile, type ScoringFile } from '../src/lib/scoresFile.ts'
import { weekNumber } from '../src/lib/season.ts'
import type { Game, GameResult } from '../src/types.ts'

const PUBLISHED = 'https://joshlavallee.github.io/cocobongo-calculator/data/scoring/'
const folder = new URL('../public/data/', import.meta.url)
/** Games at a time, to go easy on ESPN. */
const AT_ONCE = 4

const { current, calendar } = await fetchCurrentScoreboard()
const weeks = calendar.filter((week) => weekNumber(week) <= weekNumber(current))
const played = (await Promise.all(weeks.map((week) => fetchWeek(week)))).filter(isFinished)
const file: ScoresFile = { updatedAt: new Date().toISOString(), games: played.flat() }
if (file.games.length === 0) console.log('No finished weeks yet, so the saved scores stay.')
else {
  await writeFile(new URL('scores.json', folder), JSON.stringify(file))
  console.log(`Saved ${file.games.length} games from ${played.length} weeks.`)
}

const schedules = new Map<string, Promise<RawSchedule>>()
const results = new Map<string, Promise<GameResult>>()
function once<Value>(known: Map<string, Promise<Value>>, key: string, load: () => Promise<Value>): Promise<Value> {
  const loading = known.get(key) ?? load()
  known.set(key, loading)
  return loading
}
const resultOf = (eventId: string) => once(results, eventId, () => fetchGameResult(eventId))

async function detailsOf(game: Game): Promise<ScoringFile[string]> {
  const meetings = await fetchMeetings(game, (teamId, year) => once(schedules, `${teamId}|${year}`, () => fetchSchedule(teamId, year)))
  const [{ scoring }, ...earlier] = await Promise.all([resultOf(game.id), ...meetings.map(({ eventId }) => resultOf(eventId))])
  const { dates, scorers } = headToHead(meetings.map(({ date }) => date), earlier)
  return { scoring, meetings: { dates, scorers: scorers.slice(0, 8) } }
}

/** A finished week doesn't change, so it is only worked out once: here, or by an earlier publish. */
async function savedScoring(name: string, games: Game[]): Promise<ScoringFile | null> {
  const isWhole = (saved: ScoringFile | null) => saved !== null && games.every(({ id }) => id in saved)
  const local = await readFile(new URL(`scoring/${name}`, folder), 'utf8').then((text) => JSON.parse(text) as ScoringFile, () => null)
  if (isWhole(local)) return local
  const published = await fetch(`${PUBLISHED}${name}`, { signal: AbortSignal.timeout(20_000) })
    .then(async (response) => (response.ok ? (await response.json()) as ScoringFile : null)).catch(() => null)
  return isWhole(published) ? published : null
}

await mkdir(new URL('scoring/', folder), { recursive: true })
for (const games of played) {
  const name = scoringFileName(games[0]!)
  let scoring = await savedScoring(name, games)
  if (!scoring) {
    scoring = {}
    const waiting = [...games]
    const found = scoring
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (let game = waiting.shift(); game; game = waiting.shift()) found[game.id] = await detailsOf(game)
    }))
    console.log(`Saved who scored in ${games.length} games to ${name}.`)
  }
  await writeFile(new URL(`scoring/${name}`, folder), JSON.stringify(scoring))
}
