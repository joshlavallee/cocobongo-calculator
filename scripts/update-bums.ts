/**
 * Refreshes public/data/bums.json with the chances players wasted: drops, failed carries near the goal line and lost fumbles.
 * Also who left a game hurt.
 *   npm run bums      (part of npm run data)
 */
import './nfl/steady.ts'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { packGame, type BumFile, type BumGame } from '../src/lib/bums.ts'
import { keyPlaysOn, type KeyPlay } from '../src/lib/keyPlays.ts'
import { GOAL_LINE, LAST_GAMES, SET_PLAY, type GoalLineFile, type GoalLinePlayer } from '../src/lib/goalLine.ts'
import { espnTeam, POSITIONS } from './nfl/history.ts'
import type { PackedExit } from '../src/lib/exits.ts'
import { findExits } from './nfl/exits.ts'
import { loadCharting, loadGames, loadInjuryReports, loadPlayers, loadPlays, loadSnaps, loadWeeks, type Row } from './nfl/source.ts'

/** The first season with group tickets. Older plays would only make the download bigger. */
const FIRST_SEASON = 2026
const toNumber = (text = '') => Number(text) || 0

const [games, players] = await Promise.all([loadGames(), loadPlayers()])
const exits: PackedExit[] = []
const lastSeason = Math.max(...games.filter((game) => game.home_score !== '').map((game) => Number(game.season)))
const byPlayer = new Map<string, BumGame[]>()
let chartedThrough = 0
let goalLine: GoalLineFile = {}

/** Who got the ball near the goal line, for each team: all season, and in its last few games. */
function findGoalLine(plays: Row[]): GoalLineFile {
  const known = new Map(players.map((row) => [row.gsis_id!, row]))
  const isChance = (play: Row) => play.two_point_attempt !== '1' && play.qb_kneel !== '1' && play.qb_spike !== '1' && Boolean(play.receiver_player_id || (play.play_type === 'run' && play.rusher_player_id))
  return Object.fromEntries([...Map.groupBy(plays.filter((play) => play.posteam), (play) => espnTeam(play.posteam))].map(([team, own]) => {
    const recentWeeks = new Set([...new Set(own.map(({ week }) => toNumber(week)))].sort((first, second) => first - second).slice(-LAST_GAMES))
    const found = new Map<string, GoalLinePlayer>()
    for (const play of own.filter((candidate) => isChance(candidate) && candidate.yardline_100 && toNumber(candidate.yardline_100) <= GOAL_LINE)) {
      const id = (play.receiver_player_id || play.rusher_player_id)!
      const row = known.get(id)
      if (!row?.espn_id) continue
      const player = found.get(id) ?? { id: row.espn_id.replace('.0', ''), name: row.display_name!, position: row.position!, looks: [0, 0], shortCarries: 0, shortTouchdowns: 0 }
      found.set(id, player)
      player.looks[0] += 1
      if (recentWeeks.has(toNumber(play.week))) player.looks[1] += 1
      if (play.receiver_player_id || toNumber(play.yardline_100) > SET_PLAY) continue
      player.shortCarries += 1
      if (play.td_player_id === id) player.shortTouchdowns += 1
    }
    return [team, [...found.values()]]
  }))
}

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
  if (isCurrent) goalLine = findGoalLine(plays)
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
  updatedAt: new Date().toISOString(), season: lastSeason, chartedThrough, exits, goalLine,
  players: players.flatMap((row): BumFile['players'] => {
    const position = POSITIONS[row.position!]
    const own = byPlayer.get(row.gsis_id!)
    if (!position || !row.espn_id || !own?.some(({ plays }) => plays.length > 0)) return []
    return [[row.espn_id.replace('.0', ''), row.display_name!, position, espnTeam(row.latest_team), own.toSorted((first, second) => first.season - second.season || first.week - second.week).map(packGame)]]
  }),
}
await writeFile(fileURLToPath(new URL('../public/data/bums.json', import.meta.url)), JSON.stringify(file))
console.log(`Saved ${file.players.length} players. ${exits.length} left a game hurt. Drops are charted through ${lastSeason} week ${chartedThrough}`)
