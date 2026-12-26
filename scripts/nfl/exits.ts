import { exitFrom, injuryNotes, packExit, reportAfter, type ExitClues, type PackedExit } from '../../src/lib/exits.ts'
import { POSITIONS } from './history.ts'
import type { Row } from './source.ts'

type Moment = NonNullable<ExitClues['lastTouch']>
const ROLES = ['receiver', 'rusher', 'passer'] as const
const RECENT_GAMES = 4

/** Every quarterback, runner and receiver who seems to have left a game hurt. */
export function findExits(season: number, { plays, snaps, reports, players }: { plays: Row[]; snaps: Row[]; reports: Row[]; players: Row[] }): PackedExit[] {
  // Notes use a short name, so it is matched to whoever has had the ball under that name for that team.
  const idsByName = new Map<string, Set<string>>()
  for (const play of plays) {
    for (const role of ROLES) {
      const id = play[`${role}_player_id`]
      const name = `${play.posteam}|${play[`${role}_player_name`]}`
      if (id) idsByName.set(name, (idsByName.get(name) ?? new Set()).add(id))
    }
  }
  const idOf = (name: string) => { const ids = idsByName.get(name); return ids?.size === 1 ? [...ids][0]! : null }

  const touches = new Map<string, Moment>()
  const notes = new Map<string, Moment>()
  for (const play of plays) {
    const moment = { quarter: Number(play.qtr), clock: play.time ?? '' }
    for (const role of ROLES) {
      const id = play[`${role}_player_id`]
      if (!id) continue
      const key = `${id}|${Number(play.week)}`
      touches.set(key, moment)
      // Having the ball again means they came back.
      notes.delete(key)
    }
    const { hurt, returned } = injuryNotes(play.desc ?? '')
    for (const name of returned) notes.delete(`${idOf(name)}|${Number(play.week)}`)
    for (const name of hurt) if (idOf(name)) notes.set(`${idOf(name)}|${Number(play.week)}`, moment)
  }

  const snapsByPlayer = Map.groupBy(snaps, (row) => row.pfr_player_id!)
  const reportsByPlayer = Map.groupBy(reports, (row) => row.gsis_id!)
  return players.flatMap((player) => {
    const id = player.gsis_id!
    const espnId = player.espn_id?.replace('.0', '')
    if (!espnId || !POSITIONS[player.position!]) return []
    const games = (snapsByPlayer.get(player.pfr_id!) ?? []).map((row) => ({ week: Number(row.week), share: Number(row.offense_pct) || 0 })).toSorted((first, second) => first.week - second.week)
    return games.flatMap(({ week, share }, index) => {
      const before = games.slice(Math.max(0, index - RECENT_GAMES), index)
      const exit = exitFrom({
        note: notes.get(`${id}|${week}`) ?? null, lastTouch: touches.get(`${id}|${week}`) ?? null, snaps: share,
        usualSnaps: before.length > 0 ? before.reduce((sum, game) => sum + game.share, 0) / before.length : null,
        report: reportAfter(reportsByPlayer.get(id) ?? [], week),
      })
      return exit ? [packExit(espnId, season, week, exit)] : []
    })
  })
}
