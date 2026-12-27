/**
 * Refreshes public/data/nfl.json with the latest player games and defence ratings.
 *   npm run data      (after each week's games; the source updates overnight)
 */
import './nfl/steady.ts'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { MARKET_IDS, MARKETS } from '../src/lib/model/markets.ts'
import { dueFor } from '../src/lib/due.ts'
import { LINE_KEYS, packPlayers, type LabelTally, type NflFile } from '../src/lib/model/nflFile.ts'
import { chanceOfReaching, paceOf, project, type FitKey, type MarketFit } from '../src/lib/model/projection.ts'
import modelFile from '../src/lib/model/fit.json' with { type: 'json' }
import { fitKey, loadHistory, rateDefence, replay, roleKey, type Priors } from './nfl/history.ts'

const KEEP_SEASONS = 3
const { appearances, lastSeason, regulars, currentTeams, plays } = await loadHistory(new Date().getFullYear() - 4)
const priors: Priors = Object.fromEntries(Object.entries(modelFile.fit).map(([key, fit]) => [key, fit.prior]))
const { samples, defences } = replay(appearances, priors)
const throughWeek = Math.max(...appearances.filter(({ season }) => season === lastSeason).map(({ week }) => week))
const teams = [...new Set(appearances.filter(({ season }) => season === lastSeason).map(({ team }) => team))].sort()
const tidy = (value: number) => Number(value.toFixed(3))

const players: Parameters<typeof packPlayers>[0] = []
for (const [id, played] of Map.groupBy(appearances, ({ playerId }) => playerId)) {
  const latest = played.at(-1)!
  // Keeps recent retirees too, so old tickets can still be graded.
  const kept = played.filter(({ season }) => season > lastSeason - KEEP_SEASONS)
  if (kept.length === 0 || kept.every(({ line }) => line.pa + line.ra + line.tg === 0)) continue
  players.push([
    id, latest.name, latest.position, currentTeams.get(id) ?? latest.team,
    kept.map(({ season, week, team, opponent, home, conditions, line }) => [
      season, week, team, opponent, home ? 1 : 0,
      conditions.roof ? null : conditions.weather ? [Math.round(conditions.weather.temperatureF), Math.round(conditions.weather.windMph), tidy(conditions.weather.precipitationMm), conditions.weather.snow ? 1 : 0] : 0,
      ...LINE_KEYS.map((key) => line[key] ?? 0),
    ]),
  ])
}

/** Replays this season to see what happened after every DUE label, next to what the model expected. */
const FIT = modelFile.fit as unknown as Partial<Record<FitKey, MarketFit>>
const due: NflFile['due'] = { touchdowns: { games: 0, reached: 0, expected: 0 }, others: { games: 0, reached: 0, expected: 0 } }
const byPlayer = Map.groupBy(appearances, ({ playerId }) => playerId)
for (const { appearance, market, key, base, defence, actual } of samples) {
  const fit = FIT[key]
  if (!fit || appearance.season !== lastSeason) continue
  const played = byPlayer.get(appearance.playerId)!
  const found = dueFor(played.slice(0, played.indexOf(appearance)), lastSeason, market, { defence: defence.overall, backupQb: appearance.lineup.backupQb })
  if (!found) continue
  const tally: LabelTally = market === 'td' ? due.touchdowns : due.others
  tally.games += 1
  tally.reached += Number(actual >= found.line)
  tally.expected += chanceOfReaching(fit, project(fit, base, appearance.conditions, defence, undefined, appearance.lineup).mean, found.line)
}

const file: NflFile = {
  updatedAt: new Date().toISOString(), season: lastSeason, throughWeek, due, ...packPlayers(players),
  defences: Object.fromEntries(teams.map((team) => [team, Object.fromEntries(
    MARKET_IDS.flatMap((market) => MARKETS[market].positions.map((position) => {
      const games = defences.get(`${team}|${fitKey(market, position)}`) ?? []
      const athome = rateDefence(games, true)
      const forRole = (receiverRank: number) => tidy(rateDefence(games, true, defences.get(roleKey(`${team}|${fitKey(market, position)}`, { receiverRank })!)).forRole)
      const roles = position === 'WR' ? [forRole(1), forRole(2)] : []
      return [fitKey(market, position), [tidy(athome.overall), tidy(athome.atSite), tidy(rateDefence(games, false).atSite), ...roles]]
    })),
  )])),
  pace: Object.fromEntries(teams.map((team) => [team, tidy(paceOf([...plays.get(`${lastSeason}|${team}`)!.values()]))])),
  regulars: regulars.map(({ id, name, team, position, usual, playing, missedInARow }) => [id, name, team, position, tidy(usual), tidy(playing), missedInARow]),
}
const target = new URL('../public/data/nfl.json', import.meta.url)
await mkdir(new URL('.', target), { recursive: true })
await writeFile(fileURLToPath(target), JSON.stringify(file))
console.log(`Saved ${players.length} players through ${lastSeason} week ${throughWeek}`)
