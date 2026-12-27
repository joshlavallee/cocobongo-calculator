/* Works out who left a game hurt, from the play-by-play's injury notes, snap counts and the next injury reports. */

/** Nobody publishes who left and when, so this is as close as public data gets. */
export interface Exit {
  /** True when a note names the player being hurt on a play. Otherwise it is pieced together from snaps and injury reports. */
  isNoted: boolean
  /** When they were hurt, or the last time they had the ball. Null when they never touched it. */
  quarter: number | null
  clock: string
  /** From the injury report that followed, such as "Hamstring". */
  injury: string | null
  /** Share of the team's snaps they played, 0 to 1. Null when the count isn't published yet. */
  snaps: number | null
}

export type PackedExit = [playerId: string, season: number, week: number, isNoted: 0 | 1, quarter: number, clock: string, injury: string, snapPercent: number]
export const exitKey = (playerId: string, season: number, week: number) => `${playerId}|${season}|${week}`

export const packExit = (playerId: string, season: number, week: number, { isNoted, quarter, clock, injury, snaps }: Exit): PackedExit =>
  [playerId, season, week, isNoted ? 1 : 0, quarter ?? 0, clock, injury ?? '', snaps === null ? -1 : Math.round(snaps * 100)]

export const unpackExits = (packed: PackedExit[] = []): Map<string, Exit> => new Map(packed.map(([playerId, season, week, isNoted, quarter, clock, injury, snapPercent]) => [
  exitKey(playerId, season, week),
  { isNoted: isNoted === 1, quarter: quarter || null, clock, injury: injury || null, snaps: snapPercent < 0 ? null : snapPercent / 100 },
]))

type Row = Record<string, string>
const HURT = /\b([A-Z]{2,3})-\d+-([^*;()]{3,40}?) was injured/g
const RETURNED = /\b([A-Z]{2,3})-\d+-([^*;()]{3,40}?) has returned/g

/** Who a play's notes say was hurt, or came back, as "TEAM|F.Lastname". */
export const injuryNotes = (description: string) => ({
  hurt: [...description.matchAll(HURT)].map(([, team, name]) => `${team}|${name}`),
  returned: [...description.matchAll(RETURNED)].map(([, team, name]) => `${team}|${name}`),
})

/** Below this share of their usual snaps, something took them out of the game. */
const CUT_SHORT = 0.6
/** Someone who barely plays can halve their snaps without being hurt. */
const REGULAR = 0.25

export interface ExitClues {
  /** The last time a note said they were hurt, unless they came back or had the ball later. */
  note: { quarter: number; clock: string } | null
  lastTouch: { quarter: number; clock: string } | null
  snaps: number | null
  /** Their typical share of snaps before this game. */
  usualSnaps: number | null
  /** The first injury report after the game. */
  report: { injury: string | null; isOut: boolean; isLimited: boolean } | null
}

export function exitFrom({ note, lastTouch, snaps, usualSnaps, report }: ExitClues): Exit | null {
  const cutShort = snaps !== null && usualSnaps !== null && usualSnaps >= REGULAR && snaps < usualSnaps * CUT_SHORT
  const injury = report?.injury ?? null
  if (note && (cutShort || report?.isOut)) return { isNoted: true, ...note, injury, snaps }
  // Fewer snaps alone can be a benching or a blowout, so an injury has to follow.
  if (cutShort && injury && (report?.isOut || report?.isLimited)) return { isNoted: false, quarter: lastTouch?.quarter ?? null, clock: lastTouch?.clock ?? '', injury, snaps }
  return null
}

/** The first line on the injury report after a game, from the next two weeks: a bye can come first. */
export function reportAfter(rows: Row[], week: number): ExitClues['report'] {
  const next = rows.filter((row) => Number(row.week) > week && Number(row.week) <= week + 2).toSorted((first, second) => Number(first.week) - Number(second.week))[0]
  if (!next) return null
  const injury = [next.report_primary_injury, next.practice_primary_injury].find((name) => name && !/not injury related|illness|rest/i.test(name)) ?? null
  return { injury, isOut: /out|doubtful/i.test(next.report_status ?? ''), isLimited: /limited|did not/i.test(next.practice_status ?? '') || /questionable/i.test(next.report_status ?? '') }
}

/** Only when a note says they were hurt in the first half and they played no more than half the snaps. Piecing it together isn't sure enough to change a result. */
export const leftBeforeHalf = ({ isNoted, quarter, snaps }: Exit): boolean => isNoted && quarter !== null && quarter <= 2 && snaps !== null && snaps <= 0.5

const QUARTERS = ['1st', '2nd', '3rd', '4th']
const quarterName = (quarter: number) => QUARTERS[quarter - 1] ?? 'overtime'
const tidyClock = (clock: string) => clock.replace(/^0(?=\d:)/, '')

/** "Left hurt (hamstring) with 7:42 left in the 4th. Played 86% of snaps." */
export function exitText({ isNoted, quarter, clock, injury, snaps }: Exit): string {
  const named = injury ? ` (${injury.toLowerCase()})` : ''
  const when = quarter === null ? '' : `${tidyClock(clock)} left in ${quarter > 4 ? '' : 'the '}${quarterName(quarter)}`
  const played = snaps === null ? '' : ` Played ${Math.round(snaps * 100)}% of snaps.`
  if (isNoted) return `Left hurt${named} with ${when}.${played}`
  return `Probably left hurt${named}. ${when ? `Last had the ball with ${when}.` : 'Never had the ball.'}${played}`
}
