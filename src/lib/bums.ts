import type { Leg, Position, Ticket } from '../types.ts'
import type { LegMarket } from './model/markets.ts'
import type { GoalLineFile } from './goalLine.ts'
import { exitKey, unpackExits, type Exit, type PackedExit } from './exits.ts'
import { CLOSE_CARRY, PLAY_KINDS, type KeyPlay, type PlayKind } from './keyPlays.ts'
import { weekFromNumber, weekLabel, weekNumber } from './season.ts'

type PackedPlay = [kind: number, endZone: 0 | 1, yards: number, by?: string]
type PackedGame = [season: number, week: number, opponent: string, touchdowns: number, catches: number, receivingYards: number, rushingYards: number, plays: PackedPlay[]]

/** The compact file written by scripts/update-bums.ts. */
export interface BumFile {
  updatedAt: string
  season: number
  /** Drops are charted by hand, a few days behind the scores. */
  chartedThrough: number
  players: [id: string, name: string, position: Position, team: string, games: PackedGame[]][]
  /** Missing from files saved before December 2026. */
  exits?: PackedExit[]
  /** By team, this season. Missing from files saved before December 26, 2026. */
  goalLine?: GoalLineFile
}

export interface BumGame { season: number; week: number; opponent: string; touchdowns: number; catches: number; receivingYards: number; rushingYards: number; plays: KeyPlay[] }
export interface BumPlayer { id: string; name: string; position: Position; team: string; games: BumGame[] }
export interface BumData { updatedAt: string; season: number; chartedThrough: number; players: BumPlayer[]; /** Who left which game hurt, by exitKey. */ exits: Map<string, Exit>; goalLine?: GoalLineFile }

export const packGame = (game: BumGame): PackedGame => [
  game.season, game.week, game.opponent, game.touchdowns, game.catches, game.receivingYards, game.rushingYards,
  game.plays.map(({ kind, endZone, yards, by }) => [PLAY_KINDS.indexOf(kind), endZone ? 1 : 0, yards, ...(by ? [by] : [])] as PackedPlay),
]

export function unpackBums(file: BumFile): BumData {
  return {
    ...file,
    exits: unpackExits(file.exits),
    players: file.players.map(([id, name, position, team, games]) => ({
      id, name, position, team,
      games: games.map(([season, week, opponent, touchdowns, catches, receivingYards, rushingYards, plays]) => ({
        season, week, opponent, touchdowns, catches, receivingYards, rushingYards,
        plays: plays.map(([kind, endZone, yards, by]) => ({ kind: PLAY_KINDS[kind] ?? 'uncharted', endZone: endZone === 1, yards, by: by ?? null })),
      })),
    })),
  }
}

/** Carries from inside the 5 it takes. One stop can be the blocking. */
export const CARRIES_NEEDED = 2
/** Good games it takes to come back. */
export const REDEMPTION = { bum: 1, banned: 2 } as const

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`
const isBlownTouchdown = ({ kind, endZone }: KeyPlay) => endZone && (kind === 'drop' || kind === 'missed')

/** What the player did wrong near the goal line, whether or not they scored. */
function goalLineFaults({ plays }: BumGame): string[] {
  const count = (matches: (play: KeyPlay) => boolean) => plays.filter(matches).length
  const drops = count(({ kind, endZone }) => kind === 'drop' && endZone)
  const missed = count(({ kind }) => kind === 'missed')
  const carries = count(({ kind }) => kind === 'stuffed')
  const fumbles = count(({ kind }) => kind === 'fumble')
  return [
    ...(drops > 0 ? [drops === 1 ? 'Dropped a touchdown' : `Dropped ${drops} touchdowns`] : []),
    ...(missed > 0 ? [missed === 1 ? "Didn't catch a catchable end zone pass" : `Didn't catch ${missed} catchable end zone passes`] : []),
    ...(carries >= CARRIES_NEEDED ? [`${carries} carries from inside the ${CLOSE_CARRY}, no touchdown`] : []),
    ...(fumbles > 0 ? ['Lost a fumble near the goal line'] : []),
  ]
}

/** Anyone's offences: a touchdown in the same game makes up for all of them. */
export const offencesIn = (game: BumGame): string[] => (game.touchdowns > 0 ? [] : goalLineFaults(game))

const reached = (market: LegMarket, game: BumGame): number | null => {
  if (market === 'td') return game.touchdowns
  if (market === 'rec') return game.catches
  if (market === 'recYds') return game.receivingYards
  if (market === 'rushYds') return game.rushingYards
  return market === 'rushRecYds' ? game.receivingYards + game.rushingYards : null
}

/** Why a missed pick should have hit. Empty when it wasn't the player's fault. */
export function pickOffences(leg: Pick<Leg, 'market' | 'line' | 'result' | 'isUnder'>, game: BumGame): string[] {
  if (leg.result !== 'miss' || leg.isUnder) return []
  const { market, line } = leg
  if (market === 'td') {
    if (line === 1) return offencesIn(game)
    const blown = game.plays.filter(isBlownTouchdown).length
    return blown > 0 && game.touchdowns + blown >= line ? goalLineFaults(game) : []
  }
  const got = reached(market, game)
  const drops = game.plays.filter(({ kind }) => kind === 'drop')
  if (got === null || drops.length === 0 || got >= line) return []
  if (market === 'rec') return got + drops.length >= line ? [`Caught ${got} and dropped ${drops.length}, needing ${line}`] : []
  if (market === 'rushYds') return []
  const dropped = drops.reduce((sum, { yards }) => sum + Math.max(0, yards), 0)
  return got + dropped >= line ? [`${got} yards, and dropped ${plural(drops.length, 'pass', 'passes')} worth ${dropped} more, needing ${line}`] : []
}

export interface Strike { week: number; opponent: string; reasons: string[]; /** It cost us a pick. */ burnedUs: boolean }
export interface Standing {
  player: BumPlayer
  status: 'clear' | 'bum' | 'banned'
  /** Offences not made up for yet. */
  strikes: Strike[]
  /** Good games still to go. */
  toGo: number
  /** On one of our tickets this season. */
  isOurs: boolean
  /** Every time they cost us a pick this season, made up for or not. */
  burns: Strike[]
}

/** Plays a season back in order. The second offence before a player has made up for the first is a ban. */
export function standingOf(player: BumPlayer, season: number, picks: { week: number; leg: Leg }[]): Standing {
  let strikes: Strike[] = []
  let toGo = 0
  let missed: Leg | null = null
  const burns: Strike[] = []
  for (const game of player.games.filter((played) => played.season === season).toSorted((first, second) => first.week - second.week)) {
    const { week, opponent } = game
    const burned = picks.filter((pick) => pick.week === week).flatMap(({ leg }) => {
      const reasons = pickOffences(leg, game)
      return reasons.length > 0 ? [{ leg, reasons }] : []
    })
    const reasons = [...new Set([...offencesIn(game), ...burned.flatMap((pick) => pick.reasons)])]
    if (reasons.length > 0) {
      const strike = { week, opponent, reasons, burnedUs: burned.length > 0 }
      strikes.push(strike)
      if (strike.burnedUs) burns.push(strike)
      missed = burned[0]?.leg ?? null
      toGo = strikes.length > 1 ? REDEMPTION.banned : REDEMPTION.bum
    } else if (strikes.length > 0 && (game.touchdowns > 0 || (missed && (reached(missed.market, game) ?? -1) >= missed.line))) {
      toGo -= 1
      if (toGo === 0) strikes = []
    }
  }
  return { player, status: strikes.length > 1 ? 'banned' : strikes.length === 1 ? 'bum' : 'clear', strikes, toGo, isOurs: picks.length > 0, burns }
}

export interface Evidence { reasons: string[]; plays: KeyPlay[]; /** False while drops for that week are still being charted. */ isCharted: boolean }
export interface Verdicts {
  season: number
  chartedThrough: number
  /** Everyone who is a bum or banned now, or has burned us this season. */
  byId: Map<string, Standing>
  /** What went wrong on each missed pick, whoever made it, by pick id. */
  evidence: Map<string, Evidence>
  /** Missed or refunded picks whose player left the game hurt, by pick id. */
  exits: Map<string, Exit>
  /** Missed picks from games whose plays haven't been published yet, by pick id. */
  waiting: Set<string>
}

const teamGame = (season: number, week: number, team: string | null) => `${season}|${week}|${team}`

/** The bot's misses, and those on people's own tickets, are explained like ours. Only the group's tickets decide who burned us. */
export function judge(data: BumData, tickets: Ticket[], otherTickets: Ticket[] = []): Verdicts {
  const picksOn = (from: Ticket[]) => from.flatMap((ticket) => ticket.legs.flatMap((leg) => (leg.playerId ? [{ season: ticket.season, week: weekNumber(ticket), leg, playerId: leg.playerId }] : [])))
  const ours = picksOn(tickets)
  const picks = [...ours, ...picksOn(otherTickets)]
  const picksById = Map.groupBy(ours, ({ playerId }) => playerId)
  const standings = data.players
    .map((player) => standingOf(player, data.season, (picksById.get(player.id) ?? []).filter(({ season }) => season === data.season)))
    .filter(({ status, burns }) => status !== 'clear' || burns.length > 0)
  const playersById = new Map(data.players.map((player) => [player.id, player]))
  const evidence = new Map(picks.flatMap(({ season, week, leg, playerId }): [string, Evidence][] => {
    const game = playersById.get(playerId)?.games.find((played) => played.season === season && played.week === week)
    if (!game || game.plays.length === 0 || leg.result !== 'miss' || leg.isUnder) return []
    return [[leg.id, { reasons: pickOffences(leg, game), plays: game.plays, isCharted: season < data.season || week <= data.chartedThrough }]]
  }))
  const exits = new Map(picks.flatMap(({ season, week, leg, playerId }): [string, Exit][] => {
    const exit = leg.result === 'miss' || leg.result === 'void' ? data.exits.get(exitKey(playerId, season, week)) : undefined
    return exit ? [[leg.id, exit]] : []
  }))
  // Every team is somebody's opponent, so that says whose games are in.
  const published = new Set(data.players.flatMap(({ games }) => games.map(({ season, week, opponent }) => teamGame(season, week, opponent))))
  const waiting = new Set(picks.filter(({ season, week, leg }) => leg.result === 'miss' && leg.teamAbbreviation !== null && !published.has(teamGame(season, week, leg.teamAbbreviation))).map(({ leg }) => leg.id))
  return { season: data.season, chartedThrough: data.chartedThrough, exits, waiting, byId: new Map(standings.map((standing) => [standing.player.id, standing])), evidence }
}

/** Banned first, then whoever cost us picks, then the latest offence. */
export const worstFirst = (first: Standing, second: Standing) =>
  Number(second.status === 'banned') - Number(first.status === 'banned')
  || second.burns.length - first.burns.length
  || second.strikes.length - first.strikes.length
  || (second.strikes.at(-1)?.week ?? 0) - (first.strikes.at(-1)?.week ?? 0)
  || first.player.name.localeCompare(second.player.name)

export const strikeWeek = (season: number, { week, opponent }: Strike) => `${weekLabel(weekFromNumber(season, week))} against ${opponent}`

/** What each kind of play means, and whether it is held against the player. */
export const VERDICTS: Record<PlayKind, { label: string; isFault: boolean; why: string }> = {
  drop: { label: 'End zone drop', isFault: true, why: 'A catchable pass, dropped.' },
  missed: { label: 'Catchable, not caught', isFault: true, why: 'On target, with nobody contesting it.' },
  stuffed: { label: `Two or more carries from inside the ${CLOSE_CARRY}`, isFault: true, why: 'One stop can be the blocking. Two is on the runner.' },
  fumble: { label: 'Fumble lost inside the 10', isFault: true, why: 'They gave the ball away near the goal line.' },
  contested: { label: 'Contested end zone pass', isFault: false, why: 'A defender was fighting for it.' },
  defended: { label: 'Broken up or intercepted', isFault: false, why: 'Good defence.' },
  offTarget: { label: 'Bad throw', isFault: false, why: "Nobody could have caught it." },
  uncharted: { label: 'Not charted', isFault: false, why: "Nobody has recorded whether it was a drop, so nobody is blamed." },
}

/** One play in a few words, for under a missed pick. */
export function playText({ kind, endZone, yards, by }: KeyPlay): string {
  if (kind === 'stuffed') return `Carry from the ${yards}: stopped`
  if (kind === 'fumble') return yards === 0 ? 'Fumbled it away at the goal line' : `Fumbled it away at the ${yards}`
  if (kind === 'drop') return endZone ? 'End zone pass: dropped' : yards > 0 ? `Dropped a pass ${plural(yards, 'yard')} downfield` : 'Dropped a short pass'
  const outcome = { missed: 'catchable, not caught', contested: 'contested by a defender', defended: `broken up${by ? ` by ${by}` : ''}`, offTarget: 'bad throw', uncharted: 'not charted yet' }[kind]
  return `End zone pass: ${outcome}`
}
