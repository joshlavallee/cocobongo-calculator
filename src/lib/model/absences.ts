import type { Game, Injury, InjuryReport } from '../../types.ts'
import { offenceLineup, recentShare, UNITS, type OffenceLineup, type Unit } from './lineup.ts'
import type { NflData } from './nflFile.ts'

const RULED_OUT = /^(out|doubtful|injured reserve|suspen|physically unable|non-football)/i
export const isRuledOut = (injury: Pick<Injury, 'status'> | null | undefined) => injury != null && RULED_OUT.test(injury.status)

/** Someone whose absence, or return, changes what others can expect. */
export interface KeyPlayer {
  id: string
  name: string
  position: string
  unit: Unit | 'offence'
  /** Snap share for defenders and blockers. Share of the team's targets or carries for the rest. */
  share: number
  work: 'snaps' | 'targets' | 'carries' | 'throws'
  status: string
}

export interface TeamNews {
  offence: Map<string, OffenceLineup>
  /** Starters missing per unit, beyond what the recent past already reflects. */
  missing: Record<Unit, number>
  out: KeyPlayer[]
  back: KeyPlayer[]
}

const NOTABLE_TARGETS = 0.08
const NOTABLE_CARRIES = 0.15
/** Missed for long enough that recent results already include it. */
const OLD_NEWS = 0.2

export function teamNews(data: NflData, team: string, game: Pick<Game, 'season' | 'seasonType' | 'week'>, injuries: InjuryReport | undefined, expected: ReadonlySet<string> = new Set()): TeamNews {
  const news: TeamNews = { offence: new Map(), missing: { corners: 0, safeties: 0, front: 0, blockers: 0 }, out: [], back: [] }
  if (game.season !== data.season) return news
  // A sportsbook line means they're playing. Otherwise, someone who sat out last time and has no
  // injury note since has usually lost the job or left the team, so nothing says they're back.
  const isMissing = (id: string, missedInARow: number) => !expected.has(id) && (isRuledOut(injuries?.[id]) || (missedInARow >= 1 && !injuries?.[id]))
  const statusOf = (id: string, missedInARow: number, hasLeft = false) => {
    if (hasLeft) return 'Left the team'
    const status = injuries?.[id]?.status
    if (status && status !== 'Active') return status
    return missedInARow > 0 ? `Missed last ${missedInARow === 1 ? 'game' : `${missedInARow} games`}` : 'Left the team'
  }

  for (const { id, name, team: regularTeam, position, usual, playing, missedInARow } of data.regulars) {
    const unit = UNITS[position]
    if (regularTeam !== team || !unit) continue
    const isOut = isMissing(id, missedInARow)
    news.missing[unit] += usual - (isOut ? 0 : playing)
    if (isOut ? usual >= OLD_NEWS : missedInARow > 0) news[isOut ? 'out' : 'back'].push({ id, name, position, unit, share: playing, work: 'snaps', status: statusOf(id, missedInARow) })
  }

  const isBefore = (log: { season: number; week: number }) => log.season === game.season && (game.seasonType === 3 || log.week < game.week)
  const roster = data.players.flatMap((player) => {
    const logs = player.logs.filter((log) => log.team === team && isBefore(log))
    return logs.length > 0 ? [{ player, logs }] : []
  })
  const weeks = [...new Set(roster.flatMap(({ logs }) => logs.map((log) => log.week)))].sort((first, second) => first - second)
  if (weeks.length < 2) return news
  const tracked = roster.map(({ player, logs }) => {
    const byWeek = new Map(logs.map((log) => [log.week, log.line]))
    const lastPlayed = weeks.findLastIndex((week) => byWeek.has(week))
    return {
      id: player.id, name: player.name, position: player.position, missedInARow: weeks.length - 1 - lastPlayed,
      targets: weeks.map((week) => byWeek.get(week)?.tg ?? null),
      carries: weeks.map((week) => byWeek.get(week)?.ra ?? null),
      attempts: weeks.map((week) => byWeek.get(week)?.pa ?? null),
      hasLeft: player.team !== team,
      isOut: player.team !== team || isMissing(player.id, weeks.length - 1 - lastPlayed),
    }
  })
  news.offence = offenceLineup(tracked)

  const kinds = [['throws', 'attempts', 0.3], ['carries', 'carries', NOTABLE_CARRIES], ['targets', 'targets', NOTABLE_TARGETS]] as const
  const noted = new Set<string>()
  for (const [work, field, notable] of kinds) {
    const usage = tracked.map((player) => ({ player, ...recentShare(player[field]) }))
    const total = usage.reduce((sum, { usual }) => sum + usual, 0) || 1
    for (const { player, usual, playing } of usage) {
      if (noted.has(player.id) || playing / total < notable) continue
      if (player.isOut ? usual / playing < OLD_NEWS : player.missedInARow === 0) continue
      // Backup quarterbacks sit out most weeks, so only a starter's return is news.
      if (player.position === 'QB' && !player.isOut && !expected.has(player.id)) continue
      noted.add(player.id)
      news[player.isOut ? 'out' : 'back'].push({
        id: player.id, name: player.name, position: player.position, unit: 'offence', work,
        share: Math.min(1, playing / total), status: statusOf(player.id, player.missedInARow, player.hasLeft),
      })
    }
  }
  for (const list of [news.out, news.back]) list.sort((first, second) => Number(second.unit === 'offence') - Number(first.unit === 'offence') || second.share - first.share)
  return news
}
