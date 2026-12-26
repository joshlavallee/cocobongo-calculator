/**
 * Refreshes public/data/bums.json with the chances players wasted: drops, failed carries near the goal line and lost fumbles.
 * Also who left a game hurt.
 *   npm run bums      (part of npm run data)
 */
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { packGame, type BumFile, type BumGame } from '../src/lib/bums.ts'
import { keyPlaysOn, type KeyPlay } from '../src/lib/keyPlays.ts'
import { espnTeam, POSITIONS } from './nfl/history.ts'
import type { PackedExit } from '../src/lib/exits.ts'
import { findExits } from './nfl/exits.ts'
import { loadCharting, loadGames, loadInjuryReports, loadPlayers, loadPlays, loadSnaps, loadWeeks } from './nfl/source.ts'

/** The first season with group tickets. Older plays would only make the download bigger. */
const FIRST_SEASON = 2026
const toNumber = (text = '') => Number(text) || 0

const [games, players] = await Promise.all([loadGames(), loadPlayers()])
const exits: PackedExit[] = []
const lastSeason = Math.max(...games.filter((game) => game.home_score !== '').map((game) => Number(game.season)))
const byPlayer = new Map<string, BumGame[]>()
let chartedThrough = 0

for (let season = FIRST_SEASON; season <= lastSeason; season++) {
  const isCurrent = season === lastSeason
  const [plays, charting, weeks, snaps, reports] = await Promise.all([
    loadPlays(season, isCurrent),
    // Before a season's first charting is published there is no file. Drops wait, and the rest still works.
    loadCharting(season, isCurrent).catch(() => { console.log(`No drop charting for ${season}.`); return [] }),
    loadWeeks(season, isCurrent),
    loadSnaps(season, isCurrent),
    loadInjuryReports(season, isCurrent).catch(() => { console.log(`No injury reports for ${season}.`); return [] }),
  ])
  exits.push(...findExits(season, { plays, snaps, reports, players }))
  if (isCurrent) chartedThrough = Math.max(0, ...charting.map(({ week }) => toNumber(week)))
  const charted = new Map(charting.map((row) => [`${row.nflverse_game_id}|${toNumber(row.nflverse_play_id)}`, row]))
  const touchdowns = new Map<string, number>()
  const wasted = new Map<string, KeyPlay[]>()
  for (const row of plays) {
    const scorer = `${row.td_player_id}|${toNumber(row.week)}`
    if (row.td_player_id) touchdowns.set(scorer, (touchdowns.get(scorer) ?? 0) + 1)
    for (const { playerId, play } of keyPlaysOn(row, charted.get(`${row.game_id}|${toNumber(row.play_id)}`))) {
      const key = `${playerId}|${toNumber(row.week)}`
      wasted.set(key, [...(wasted.get(key) ?? []), play])
    }
  }
  for (const row of weeks) {
    const week = toNumber(row.week)
    const key = `${row.player_id}|${week}`
    const game: BumGame = {
      season, week, opponent: espnTeam(row.opponent_team), touchdowns: touchdowns.get(key) ?? 0,
      catches: toNumber(row.receptions), receivingYards: toNumber(row.receiving_yards), rushingYards: toNumber(row.rushing_yards), plays: wasted.get(key) ?? [],
    }
    byPlayer.set(row.player_id!, [...(byPlayer.get(row.player_id!) ?? []), game])
  }
}

const file: BumFile = {
  updatedAt: new Date().toISOString(), season: lastSeason, chartedThrough, exits,
  players: players.flatMap((row): BumFile['players'] => {
    const position = POSITIONS[row.position!]
    const own = byPlayer.get(row.gsis_id!)
    if (!position || !row.espn_id || !own?.some(({ plays }) => plays.length > 0)) return []
    return [[row.espn_id.replace('.0', ''), row.display_name!, position, espnTeam(row.latest_team), own.toSorted((first, second) => first.season - second.season || first.week - second.week).map(packGame)]]
  }),
}
await writeFile(fileURLToPath(new URL('../public/data/bums.json', import.meta.url)), JSON.stringify(file))
console.log(`Saved ${file.players.length} players. ${exits.length} left a game hurt. Drops are charted through ${lastSeason} week ${chartedThrough}`)
