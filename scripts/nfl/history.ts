import { emptyLine, MARKET_IDS, MARKETS, type MarketId, type StatLine } from '../../src/lib/model/markets.ts'
import type { Regular } from '../../src/lib/model/nflFile.ts'
import { baseline, paceOf, type Baseline, type Conditions, type DefenceRating, type FitKey, type GameLog } from '../../src/lib/model/projection.ts'
import { FULL_STRENGTH, offenceLineup, recentShare, STARTER_SHARE, UNITS, type Lineup, type OffencePlayer, type Unit } from '../../src/lib/model/lineup.ts'
import type { Position } from '../../src/types.ts'
import { gameWeather, isRoofed, loadGames, loadPlayers, loadPlays, loadSnaps, loadWeeks, type Row } from './source.ts'

export const POSITIONS: Record<string, Position> = { QB: 'QB', RB: 'RB', FB: 'RB', WR: 'WR', TE: 'TE' }
const ESPN_TEAMS: Record<string, string> = { LA: 'LAR', WAS: 'WSH' }
export const espnTeam = (team = '') => ESPN_TEAMS[team] ?? team
const toNumber = (text = '') => Number(text) || 0

export interface Appearance extends GameLog {
  playerId: string
  name: string
  position: Position
  game: Row
  conditions: Conditions
  lineup: Lineup
}

export async function loadHistory(firstSeason: number) {
  const allGames = await loadGames()
  const lastSeason = Math.max(...allGames.filter((game) => game.home_score !== '').map((game) => Number(game.season)))
  const seasons = Array.from({ length: lastSeason - firstSeason + 1 }, (_, index) => firstSeason + index)
  const games = new Map(
    allGames.filter((game) => Number(game.season) >= firstSeason && game.home_score !== '').map((game) => [game.game_id!, game]),
  )
  const [players, ...weeks] = await Promise.all([loadPlayers(), ...seasons.map((season) => loadWeeks(season, season === lastSeason))])
  const espnIds = new Map(players.filter((player) => player.espn_id).map((player) => [player.gsis_id!, player.espn_id!.replace('.0', '')]))

  // A few stadiums at a time, to stay within the free weather service's limits.
  const weather = new Map<string, Awaited<ReturnType<typeof gameWeather>>>()
  const waiting = [...games.values()]
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let game = waiting.shift(); game; game = waiting.shift()) weather.set(game.game_id!, await gameWeather(game, lastSeason))
  }))

  const snaps = (await Promise.all(seasons.map((season) => loadSnaps(season, season === lastSeason)))).flat()
  const espnIdsByPfr = new Map(players.filter((player) => player.pfr_id && player.espn_id).map((player) => [player.pfr_id!, player.espn_id!.replace('.0', '')]))
  const { missing, regulars } = trackStarters(snaps, espnIdsByPfr, lastSeason)

  const snapShares = new Map(snaps.flatMap((row) => { const id = espnIdsByPfr.get(row.pfr_player_id!); return id ? [[`${id}|${row.season}|${Number(row.week)}`, Math.round(toNumber(row.offense_pct) * 100)] as const] : [] }))

  const appearanceOf = (row: Row, playerId: string | undefined, name: string, opponent: string, line: StatLine): Appearance[] => {
    const position = POSITIONS[row.position!]
    const game = games.get(row.game_id!)
    if (!position || !game || !playerId) return []
    const home = row.team === game.home_team
    const favouredBy = toNumber(game.spread_line) * (home ? 1 : -1)
    return [{
      playerId, position, game, home,
      name,
      season: Number(row.season), week: Number(row.week),
      team: espnTeam(row.team), opponent: espnTeam(opponent),
      lineup: FULL_STRENGTH,
      conditions: {
        home: game.location === 'Home' ? home : null,
        teamPoints: game.total_line ? (toNumber(game.total_line) + favouredBy) / 2 : null,
        favouredBy: game.spread_line ? favouredBy : null,
        roof: isRoofed(game), weather: weather.get(game.game_id!) ?? null,
      },
      line,
    }]
  }
  // The weekly stats leave out the longest play. One season at a time, since each is a large file.
  const longest = new Map<string, { lc: number; lr: number }>()
  for (const season of seasons) {
    for (const play of await loadPlays(season, season === lastSeason)) {
      for (const [stat, id, yards] of [['lc', play.receiver_player_id, play.receiving_yards], ['lr', play.rusher_player_id, play.rushing_yards]] as const) {
        if (!id || !yards) continue
        const key = `${play.game_id}|${id}`
        const own = longest.get(key) ?? { lc: 0, lr: 0 }
        own[stat] = Math.max(own[stat], toNumber(yards))
        longest.set(key, own)
      }
    }
  }
  const recorded = weeks.flat().flatMap((row) => {
    const playerId = espnIds.get(row.player_id!)
    return appearanceOf(row, playerId, row.player_display_name!, row.opponent_team!, {
      pa: toNumber(row.attempts), pc: toNumber(row.completions), py: toNumber(row.passing_yards), pt: toNumber(row.passing_tds),
      ra: toNumber(row.carries), ry: toNumber(row.rushing_yards), rt: toNumber(row.rushing_tds),
      tg: toNumber(row.targets), rc: toNumber(row.receptions), cy: toNumber(row.receiving_yards), ct: toNumber(row.receiving_tds),
      ay: toNumber(row.receiving_air_yards), sn: snapShares.get(`${playerId}|${row.season}|${Number(row.week)}`) ?? 0,
      ...(longest.get(`${row.game_id}|${row.player_id}`) ?? { lc: 0, lr: 0 }),
    })
  })
  // The weekly stats leave out anyone who played without a target or carry, which flattered part-time players.
  // Snaps come out before stats, so a game only counts once its stats are in. Quarterbacks were tested and got worse.
  const names = new Map(players.map((player) => [player.pfr_id!, player.display_name!]))
  const reported = new Set(weeks.flat().map((row) => `${row.game_id}|${row.team}`))
  const hasStats = new Set(recorded.map(({ playerId, season, week }) => `${playerId}|${season}|${week}`))
  const quiet = snaps.flatMap((row) => {
    const playerId = espnIdsByPfr.get(row.pfr_player_id!)
    if (row.position === 'QB' || !(toNumber(row.offense_snaps) > 0) || !reported.has(`${row.game_id}|${row.team}`) || hasStats.has(`${playerId}|${row.season}|${Number(row.week)}`)) return []
    return appearanceOf(row, playerId, names.get(row.pfr_player_id!) ?? row.player!, row.opponent!, { ...emptyLine(), sn: Math.round(toNumber(row.offense_pct) * 100) })
  })
  const appearances = [...recorded, ...quiet].sort((first, second) => first.season - second.season || first.week - second.week)
  addLineups(appearances, missing)
  const plays = countPlays(appearances)
  for (const appearance of appearances) {
    const before = (team: string) => paceOf([...plays.get(`${appearance.season}|${team}`) ?? []].filter(([week]) => week < appearance.week).map(([, count]) => count))
    appearance.conditions.pace = { own: before(appearance.team), opponent: before(appearance.opponent) }
  }
  // Someone who changed teams hasn't played for the new one yet, so their last game has the wrong team.
  const currentTeams = new Map(players.filter((player) => player.espn_id && player.latest_team && Number(player.last_season) === lastSeason)
    .map((player) => [player.espn_id!.replace('.0', ''), espnTeam(player.latest_team)]))
  return { appearances, lastSeason, regulars, currentTeams, plays }
}

/** Passes and carries by "season|team", then week, in order. */
function countPlays(appearances: Appearance[]): Map<string, Map<number, number>> {
  const plays = new Map<string, Map<number, number>>()
  for (const { season, team, week, line } of appearances) {
    const key = `${season}|${team}`
    if (!plays.has(key)) plays.set(key, new Map())
    const weeks = plays.get(key)!
    weeks.set(week, (weeks.get(week) ?? 0) + line.pa + line.ra)
  }
  return plays
}

type Missing = Map<string, Partial<Record<Unit, number>>>

/** Follows every defender's and blocker's snaps, to see who a team was missing each week. */
function trackStarters(snaps: Row[], espnIds: Map<string, string>, lastSeason: number) {
  const missing: Missing = new Map()
  const regulars: Regular[] = []
  for (const [teamKey, rows] of Map.groupBy(snaps, (row) => `${row.season}|${espnTeam(row.team)}`)) {
    const tracked = new Map<string, { row: Row; unit: Unit; history: (number | null)[] }>()
    let gamesPlayed = 0
    for (const [week, played] of [...Map.groupBy(rows, (row) => Number(row.week))].sort(([first], [second]) => first - second)) {
      const shares = new Map(played.map((row) => [row.pfr_player_id!, toNumber(UNITS[row.position!] === 'blockers' ? row.offense_pct : row.defense_pct)]))
      const out: Partial<Record<Unit, number>> = {}
      if (gamesPlayed >= 2) {
        for (const [id, { unit, history }] of tracked) {
          const { usual, playing } = recentShare(history)
          if (playing >= STARTER_SHARE) out[unit] = (out[unit] ?? 0) + usual - (shares.get(id) ? playing : 0)
        }
      }
      missing.set(`${teamKey}|${week}`, out)
      for (const row of played) {
        const unit = UNITS[row.position!]
        const known = tracked.get(row.pfr_player_id!)
        if (known) known.row = row
        else if (unit) tracked.set(row.pfr_player_id!, { row, unit, history: Array<null>(gamesPlayed).fill(null) })
      }
      for (const [id, player] of tracked) player.history.push(shares.get(id) || null)
      gamesPlayed += 1
    }
    if (!teamKey.startsWith(`${lastSeason}|`)) continue
    for (const [id, { row, history }] of tracked) {
      const { usual, playing } = recentShare(history)
      const espnId = espnIds.get(id)
      if (!espnId || playing < STARTER_SHARE || usual < 0.1) continue
      const lastPlayed = history.findLastIndex((share) => share !== null)
      regulars.push({ id: espnId, name: row.player!, team: espnTeam(row.team), position: row.position!, usual, playing, missedInARow: history.length - 1 - lastPlayed })
    }
  }
  return { missing, regulars }
}

/** Replays each team's season, so a lineup only ever uses games already played. */
function addLineups(appearances: Appearance[], missing: Missing) {
  for (const [teamKey, played] of Map.groupBy(appearances, ({ season, team }) => `${season}|${team}`)) {
    const tracked = new Map<string, OffencePlayer>()
    let gamesPlayed = 0
    for (const [week, current] of Map.groupBy(played, (appearance) => appearance.week)) {
      const here = new Map(current.map((appearance) => [appearance.playerId, appearance]))
      const offence = gamesPlayed < 2 ? null : offenceLineup([...tracked.values()].map((player) => ({ ...player, isOut: !here.has(player.id) })))
      const own = missing.get(`${teamKey}|${week}`)
      for (const appearance of current) {
        const theirs = missing.get(`${appearance.season}|${appearance.opponent}|${week}`)
        appearance.lineup = {
          ...FULL_STRENGTH, ...offence?.get(appearance.playerId),
          corners: theirs?.corners ?? 0, safeties: theirs?.safeties ?? 0, front: theirs?.front ?? 0, blockers: own?.blockers ?? 0,
        }
        if (!tracked.has(appearance.playerId)) {
          const unseen = () => Array<null>(gamesPlayed).fill(null)
          tracked.set(appearance.playerId, { id: appearance.playerId, position: appearance.position, targets: unseen(), carries: unseen(), attempts: unseen(), isOut: false })
        }
      }
      for (const [id, player] of tracked) {
        const line = here.get(id)?.line
        player.targets.push(line?.tg ?? null)
        player.carries.push(line?.ra ?? null)
        player.attempts.push(line?.pa ?? null)
      }
      gamesPlayed += 1
    }
  }
}

export interface Sample {
  key: FitKey
  market: MarketId
  actual: number
  base: Baseline
  defence: DefenceRating
  appearance: Appearance
}

interface DefenceGame { actual: number; expected: number; home: boolean; unit: number }
/** Receivers are split into the top target and everyone else. */
export const roleKey = (key: string, { receiverRank }: Pick<Lineup, 'receiverRank'>) => (receiverRank === null ? null : `${key}|${receiverRank === 1 ? 'top' : 'rest'}`)
export type Priors = Partial<Record<FitKey, number>>
export const fitKey = (market: MarketId, position: Position): FitKey => `${market}:${position}`

/** A typical bench-to-starter average per position, used before a player has much history. */
export function measurePriors(appearances: Appearance[]): Priors {
  const priors: Priors = {}
  for (const market of MARKET_IDS) {
    for (const position of MARKETS[market].positions) {
      const values = appearances
        .filter(({ line, ...player }) => player.position === position && line.tg + line.ra + line.pa >= 3)
        .map(({ line }) => MARKETS[market].value(line))
      priors[fitKey(market, position)] = (0.7 * values.reduce((sum, value) => sum + value, 0)) / values.length
    }
  }
  return priors
}

export function rateDefence(games: DefenceGame[], home: boolean, roleGames: DefenceGame[] = []): DefenceRating {
  const TYPICAL_GAMES = 6
  const compare = (chosen: DefenceGame[], scale: number) => {
    let actual = TYPICAL_GAMES
    let expected = TYPICAL_GAMES
    chosen.slice(-20).reverse().forEach((game, age) => {
      const share = 0.94 ** age
      actual += (share * game.actual) / game.unit
      expected += (share * game.expected * scale) / game.unit
    })
    return actual / expected
  }
  const overall = compare(games, 1)
  return { overall, atSite: compare(games.filter((game) => game.home === home), overall), forRole: compare(roleGames, overall) }
}

/** Replays every week in order. Each sample holds only what was known before kickoff. */
export function replay(appearances: Appearance[], priors: Priors) {
  const samples: Sample[] = []
  const logs = new Map<string, GameLog[]>()
  const defences = new Map<string, DefenceGame[]>()
  const weeks = Map.groupBy(appearances, ({ season, week }) => season * 100 + week)
  for (const played of weeks.values()) {
    const allowed = new Map<string, DefenceGame>()
    for (const appearance of played) {
      const past = logs.get(appearance.playerId)
      if (!past || past.length < 3) continue
      for (const market of MARKET_IDS) {
        if (!MARKETS[market].positions.includes(appearance.position)) continue
        const key = fitKey(market, appearance.position)
        const prior = priors[key]!
        const base = baseline(past, appearance.season, market, prior)
        if (base.average < MARKETS[market].minimum * 0.6) continue
        const actual = MARKETS[market].value(appearance.line)
        const defenceKey = `${appearance.opponent}|${key}`
        const roleDefenceKey = roleKey(defenceKey, appearance.lineup)
        samples.push({ key, market, actual, base, appearance, defence: rateDefence(defences.get(defenceKey) ?? [], !appearance.home, roleDefenceKey ? defences.get(roleDefenceKey) : []) })
        for (const group of [defenceKey, roleDefenceKey]) {
          if (group === null) continue
          const total = allowed.get(group) ?? { actual: 0, expected: 0, home: !appearance.home, unit: prior * 2 }
          total.actual += actual
          total.expected += base.average
          allowed.set(group, total)
        }
      }
    }
    for (const [key, game] of allowed) defences.set(key, [...(defences.get(key) ?? []), game])
    for (const appearance of played) logs.set(appearance.playerId, [...(logs.get(appearance.playerId) ?? []), appearance])
  }
  return { samples, defences }
}
