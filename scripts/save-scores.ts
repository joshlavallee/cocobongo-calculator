/**
 * Saves every finished week's scores to public/data/scores.json, for Past Tickets.
 *   npm run scores      (part of npm run data)
 */
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { fetchCurrentScoreboard, fetchWeek } from '../src/api/espn.ts'
import { isFinished, type ScoresFile } from '../src/lib/scoresFile.ts'
import { weekNumber } from '../src/lib/season.ts'

const { current, calendar } = await fetchCurrentScoreboard()
const weeks = calendar.filter((week) => weekNumber(week) <= weekNumber(current))
const played = await Promise.all(weeks.map((week) => fetchWeek(week)))
const file: ScoresFile = { updatedAt: new Date().toISOString(), games: played.filter(isFinished).flat() }
if (file.games.length === 0) console.log('No finished weeks yet, so the saved scores stay.')
else {
  await writeFile(fileURLToPath(new URL('../public/data/scores.json', import.meta.url)), JSON.stringify(file))
  console.log(`Saved ${file.games.length} games from ${played.filter(isFinished).length} weeks.`)
}
