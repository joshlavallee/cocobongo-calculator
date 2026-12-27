import type { Game, Leg, Ticket } from '../types.ts'
import { isModelled, isWon } from './model/markets.ts'
import type { NflData } from './model/nflFile.ts'
import { draftToLeg, pricesMatchPayout, pricesOf, readBoost, readSlip, type Draft } from './readSlip.ts'
import { isSharedWeek } from './schedule.ts'
import { LAST_WEEK, weekFromNumber, weekNumber } from './season.ts'
import { GROUP_STAKE } from './tickets.ts'

export interface SlipSource {
  /** For tickets that don't come from the folder. */
  id?: string
  /** The file or folder name, which also identifies the ticket. */
  name: string
  text: string
  /** Players whose bets were refunded. */
  voided: string[]
  /** A profit boost someone wrote beside the picture. */
  boost?: number | undefined
}

export interface PlannedTicket {
  source: SlipSource
  season: number
  /** Counts on into the playoffs: the Wild Card round is 19. */
  week: number
  payout: number | null
  /** Null when no wager could be read. */
  stake: number | null
  boost: number | null
  drafts: Draft[]
  /** Whether the prices multiply to the payout, so nothing was missed. Null when there isn't enough to tell. */
  isBalanced: boolean | null
  warnings: string[]
}

/** Usually someone's own side parlay. In a shared week, everyone's copy of the group's ticket. */
const SMALL_STAKE = 5

/** A line that says nothing else, so chat about a boost is left alone. */
const BOOST_NOTE = /^\W*(?:(?:profit\s+)?boost\W*\d{1,3}\s*%|\d{1,3}\s*%\s*(?:profit\s+)?boost)\W*$/i

/** Notes beside a picture: "void: Name" lines refund a pick, "boost: 50%" adds a profit boost, and any other lines replace what was read. */
export function parseNotes(notes: string): { text: string; voided: string[]; boost?: number } {
  const lines = notes.split('\n').map((line) => line.trim())
  const boost = lines.filter((line) => BOOST_NOTE.test(line)).map((line) => readBoost(line)).find((percent) => percent !== null)
  return {
    ...(boost !== undefined && { boost }),
    voided: lines.flatMap((line) => /^void:\s*(.+)$/i.exec(line)?.[1] ?? []),
    text: lines.filter((line) => line && !/^void:/i.test(line) && !BOOST_NOTE.test(line)).join('\n'),
  }
}

/** For a picture whose dates can't be read, the file's name can say the week. */
function weekInName(name: string): number | null {
  const rounds: [RegExp, number][] = [[/wild[\s_-]*card/i, 1], [/division/i, 2], [/conference/i, 3], [/super[\s_-]*bowl/i, 4]]
  const round = rounds.find(([pattern]) => pattern.test(name))?.[1]
  if (round) return weekNumber({ seasonType: 3, week: round })
  const number = Number(/week[\s_-]*(\d{1,2})/i.exec(name)?.[1])
  return number >= 1 && number <= LAST_WEEK ? number : null
}

/** A plan, or the reason the slip can't become a ticket. Someone's own ticket can be for any amount, which must never be published as it is. */
export function planTicket(source: SlipSource, data: NflData, { isPersonal = false } = {}): PlannedTicket | string {
  const named = weekInName(source.name)
  const namedSeason = Number(/20\d\d/.exec(source.name)?.[0] ?? data.season)
  const slip = readSlip(source.text, data, namedSeason, named ?? data.throughWeek)
  const when = slip.week ?? (named ? { season: namedSeason, week: named } : null)
  if (slip.drafts.length === 0) return 'no picks could be read.'
  if (!when) return 'no date could be read. Put the week in the name, such as "2026 week 12".'
  const { seasonType, week } = weekFromNumber(when.season, when.week)
  const isShared = !isPersonal && isSharedWeek(when.season, seasonType, week)
  if (!isPersonal && !isShared && slip.stake !== null && slip.stake <= SMALL_STAKE) return `it is for $${slip.stake}, so it looks like a personal parlay.`
  const warnings = [...slip.problems]
  const usualStake = isShared ? SMALL_STAKE : GROUP_STAKE
  const stake = slip.stake ?? usualStake
  const boost = source.boost ?? slip.boost
  if (slip.stake === null && !isPersonal) warnings.push(`No wager could be read, so $${usualStake} is assumed.`)
  const isBalanced = slip.stake !== null || !isPersonal ? pricesMatchPayout(pricesOf(slip.drafts), stake, slip.payout, boost) : null
  if (isBalanced === false) {
    warnings.push("The prices don't multiply to the payout, so a pick may be missing or misread." + (boost === null ? ' If you used a profit boost, edit your post to add a line such as "boost: 50%".' : ''))
  }
  // Eight $5 copies are worth one $40 ticket, so every week's payout compares fairly.
  const payout = isShared && slip.payout !== null ? Math.round(slip.payout * (GROUP_STAKE / stake) * 100) / 100 : slip.payout
  return { source, ...when, payout, stake: slip.stake, boost, drafts: slip.drafts, isBalanced, warnings }
}

/** Finished weeks can be built without the schedule, unless a pick is settled by the box score. */
export const needsSchedule = ({ season, week, drafts }: PlannedTicket, data: NflData) =>
  (season === data.season && week >= data.throughWeek) || drafts.some(({ market }) => !isModelled(market))

export function buildTicket(plan: PlannedTicket, data: NflData, games: Game[] | undefined): { ticket: Ticket; warnings: string[] } | string {
  const { source, season, week, payout, boost, drafts } = plan
  const id = source.id ?? `folder-${source.name}`
  const warnings = [...plan.warnings]
  const legs: Leg[] = []
  for (const [index, draft] of drafts.entries()) {
    const leg = draftToLeg(draft, data, games, season, week)
    // Leaving a pick out could turn a lost ticket into a won one.
    if (!leg) return `"${draft.playerText}" couldn't be matched to a player or game.`
    const isVoid = source.voided.some((name) => [leg.playerName, draft.playerText].some((known) => known.toLowerCase() === name.toLowerCase()))
    legs.push({ ...leg, id: `${id}-${index}`, ...(isVoid && { result: 'void' as const, resultSource: 'manual' as const, needsReview: false }) })
  }
  return {
    warnings,
    ticket: {
      id, ...weekFromNumber(season, week), payout, boost, legs,
    },
  }
}

/** Picks on someone who changed teams, saved with the old team's game. Only this week's can still be moved. */
const isMisplaced = (leg: Leg, ticket: Ticket, data: NflData) => {
  if (leg.playerId === null || leg.actual !== null || leg.resultSource === 'manual' || ticket.season !== data.season || weekNumber(ticket) < data.throughWeek) return false
  const player = data.players.find(({ id }) => id === leg.playerId)
  return player !== undefined && player.team !== leg.teamAbbreviation && !player.logs.some(({ season, week }) => season === ticket.season && week === weekNumber(ticket))
}
export const hasMisplaced = (ticket: Ticket, data: NflData) => ticket.legs.some((leg) => isMisplaced(leg, ticket, data))

/** Moves those picks to the new team's game and opens them again, unless that game is over too. */
export function followMoves<Kind extends Ticket>(ticket: Kind, data: NflData, games: Game[]): Kind {
  return {
    ...ticket,
    legs: ticket.legs.map((leg): Leg => {
      if (!isMisplaced(leg, ticket, data)) return leg
      const team = data.players.find(({ id }) => id === leg.playerId)!.team
      const game = games.find(({ home, away, completed }) => !completed && [home.abbreviation, away.abbreviation].includes(team))
      if (!game) return leg
      return {
        ...leg, teamAbbreviation: team, opponentAbbreviation: (game.home.abbreviation === team ? game.away : game.home).abbreviation,
        eventId: game.id, kickoff: game.kickoff, result: 'pending', resultSource: null, needsReview: false,
      }
    }),
  }
}

/** Players without stats either sat out, which refunds the bet, or played and did nothing. Any snap counts, special teams too. */
export function settleBySnaps<Kind extends Ticket>(ticket: Kind, snapsFor: (leg: Leg) => number | null): { ticket: Kind; warnings: string[] } {
  const warnings: string[] = []
  const legs = ticket.legs.map((leg): Leg => {
    if (!leg.needsReview) return leg
    const snaps = snapsFor(leg)
    if (snaps === null) {
      warnings.push(`${leg.playerName} has no stats yet. If the bet was refunded, add "void: ${leg.playerName}".`)
      return leg
    }
    if (snaps > 0) return { ...leg, result: isWon(leg, 0) ? 'hit' : 'miss', actual: 0, resultSource: 'auto', needsReview: false }
    warnings.push(`${leg.playerName} didn't play, so the pick counts as refunded.`)
    return { ...leg, result: 'void', resultSource: 'auto', needsReview: false }
  })
  return { ticket: { ...ticket, legs }, warnings }
}

/** Two pictures of the same bet. */
export function isSameTicket(first: Ticket, second: Ticket): boolean {
  const picksOf = ({ season, legs, ...ref }: Ticket) => `${season}|${weekNumber(ref)}|${legs.map(({ playerId, playerName, market, line, isUnder }) => `${playerId ?? playerName}:${market}:${isUnder ? 'under ' : ''}${line}`).sort().join()}`
  return picksOf(first) === picksOf(second)
}
