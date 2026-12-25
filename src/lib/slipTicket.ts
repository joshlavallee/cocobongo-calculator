import type { Game, Leg, Ticket } from '../types.ts'
import { weekStart } from './season.ts'
import { isModelled } from './model/markets.ts'
import type { NflData } from './model/nflFile.ts'
import { draftToLeg, pricesMatchPayout, pricesOf, readSlip, type Draft } from './readSlip.ts'
import { DEFAULT_BUY_IN } from './validate.ts'

export interface SlipSource {
  /** The file or folder name, which also identifies the ticket. */
  name: string
  text: string
  /** Players whose bets were refunded. */
  voided: string[]
}

export interface PlannedTicket {
  source: SlipSource
  season: number
  week: number
  stake: number
  payout: number | null
  isBonus: boolean
  drafts: Draft[]
  warnings: string[]
}

export const GROUP_STAKE = 40

/** Notes beside a picture: "void: Name" lines refund a pick, and any other lines replace what was read. */
export function parseNotes(notes: string): { text: string; voided: string[] } {
  const lines = notes.split('\n').map((line) => line.trim())
  return {
    voided: lines.flatMap((line) => /^void:\s*(.+)$/i.exec(line)?.[1] ?? []),
    text: lines.filter((line) => line && !/^void:/i.test(line)).join('\n'),
  }
}

/** A plan, or the reason the slip can't become a group ticket. */
export function planTicket(source: SlipSource, data: NflData): PlannedTicket | string {
  const named = /week[\s_-]*(\d{1,2})/i.exec(source.name)?.[1]
  const namedSeason = Number(/20\d\d/.exec(source.name)?.[0] ?? data.season)
  const slip = readSlip(source.text, data, namedSeason, Number(named ?? data.throughWeek))
  const when = slip.week ?? (named ? { season: namedSeason, week: Number(named) } : null)
  if (slip.drafts.length === 0) return 'no picks could be read.'
  if (!when) return 'no date could be read. Put the week in the name, such as "2026 week 12".'
  if (slip.stake !== null && slip.stake <= DEFAULT_BUY_IN) return `it is for $${slip.stake}, so it looks like a personal parlay.`
  const warnings = [...slip.problems]
  const stake = slip.stake ?? GROUP_STAKE
  if (slip.stake === null) warnings.push(`No wager could be read, so $${GROUP_STAKE} is assumed.`)
  if (pricesMatchPayout(pricesOf(slip.drafts), stake, slip.payout) === false) {
    warnings.push("The prices don't multiply to the payout, so a pick may be missing or misread.")
  }
  return { source, ...when, stake, payout: slip.payout, isBonus: slip.isBonus, drafts: slip.drafts, warnings }
}

/** Finished weeks can be built without the schedule, unless a pick is settled by the box score. */
export const needsSchedule = ({ season, week, drafts }: PlannedTicket, data: NflData) =>
  (season === data.season && week >= data.throughWeek) || drafts.some(({ market }) => !isModelled(market))

export function buildTicket(plan: PlannedTicket, data: NflData, games: Game[] | undefined): { ticket: Ticket; warnings: string[] } | string {
  const { source, season, week, stake, payout, isBonus, drafts } = plan
  const id = `folder-${source.name}`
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
      id, season, seasonType: 2, week, createdAt: new Date(weekStart(season, week)).toISOString(), stake, isBonus, quotedPayout: payout,
      contributors: [], boxed: [], origin: 'group', legs,
    },
  }
}

/** Players without stats either sat out, which refunds the bet, or played and did nothing. */
export function settleBySnaps(ticket: Ticket, snapsFor: (leg: Leg) => number | null): { ticket: Ticket; warnings: string[] } {
  const warnings: string[] = []
  const legs = ticket.legs.map((leg): Leg => {
    if (!leg.needsReview) return leg
    const snaps = snapsFor(leg)
    if (snaps === null) {
      warnings.push(`${leg.playerName} has no stats yet. If the bet was refunded, add "void: ${leg.playerName}".`)
      return leg
    }
    if (snaps > 0) return { ...leg, result: 'miss', actual: 0, resultSource: 'auto', needsReview: false }
    warnings.push(`${leg.playerName} didn't play, so the pick counts as refunded.`)
    return { ...leg, result: 'void', resultSource: 'auto', needsReview: false }
  })
  return { ticket: { ...ticket, legs }, warnings }
}

const picksOf = (ticket: Pick<Ticket, 'season' | 'week' | 'seasonType' | 'legs'>) =>
  `${ticket.season}|${ticket.seasonType}|${ticket.week}|${ticket.legs.map(({ playerId, market, line }) => `${playerId}:${market}:${line}`).sort().join()}`

/** The group's copy wins when the same picks for the same week were also saved by hand. */
export function withGroupTickets(own: Ticket[], group: Ticket[]): Ticket[] {
  const known = new Set(group.map(picksOf))
  return [...group, ...own.filter((ticket) => !known.has(picksOf(ticket)))]
}

export const isSameTicket = (first: Ticket, second: Ticket) => picksOf(first) === picksOf(second)
