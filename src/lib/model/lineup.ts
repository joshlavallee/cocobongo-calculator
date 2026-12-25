import type { Position } from '../../types.ts'

/*
 * Who is missing, and how much that opens up. Everything is measured against the recent past,
 * so a star who has been out for two months is no longer news, and one who returns counts too.
 */
export interface Lineup {
  /** Share of the team's usual targets that teammates leave behind. Negative when someone returns. */
  targetsGone: number
  carriesGone: number
  backupQb: boolean
  /** 1 for the team's most-targeted available receiver. Null for other positions. */
  receiverRank: number | null
  /** Starters missing: the opponent's corners, safeties and front, and the player's own blockers. */
  corners: number
  safeties: number
  front: number
  blockers: number
}
export const FULL_STRENGTH: Lineup = {
  targetsGone: 0, carriesGone: 0, backupQb: false, receiverRank: null, corners: 0, safeties: 0, front: 0, blockers: 0,
}

const LOOKBACK = 10
const FADE = 0.85

/** Oldest first, null for a missed game. `usual` counts misses as zero; `playing` leaves them out. */
export function recentShare(history: (number | null)[]): { usual: number; playing: number } {
  let total = 0
  let weight = 0
  let played = 0
  history.slice(-LOOKBACK).reverse().forEach((value, age) => {
    const share = FADE ** age
    weight += share
    if (value === null) return
    total += share * value
    played += share
  })
  return { usual: weight > 0 ? total / weight : 0, playing: played > 0 ? total / played : 0 }
}

export interface OffencePlayer {
  id: string
  position: Position
  targets: (number | null)[]
  carries: (number | null)[]
  attempts: (number | null)[]
  isOut: boolean
}
export type OffenceLineup = Pick<Lineup, 'targetsGone' | 'carriesGone' | 'backupQb' | 'receiverRank'>

/** What each available player gains or loses from the rest of the offence. */
export function offenceLineup(players: OffencePlayer[]): Map<string, OffenceLineup> {
  const usage = players.map((player) => ({
    ...player, target: recentShare(player.targets), carry: recentShare(player.carries), attempt: recentShare(player.attempts),
  }))
  const gone = ({ usual, playing }: { usual: number; playing: number }, isOut: boolean) => usual - (isOut ? 0 : playing)
  const totalTargets = usage.reduce((sum, { target }) => sum + target.usual, 0) || 1
  const totalCarries = usage.reduce((sum, { carry }) => sum + carry.usual, 0) || 1
  const allTargetsGone = usage.reduce((sum, { target, isOut }) => sum + gone(target, isOut), 0)
  const allCarriesGone = usage.reduce((sum, { carry, isOut }) => sum + gone(carry, isOut), 0)
  const receivers = usage.filter(({ position, isOut }) => position === 'WR' && !isOut).sort((first, second) => second.target.playing - first.target.playing)
  const usualQb = usage.filter(({ position }) => position === 'QB').sort((first, second) => second.attempt.usual - first.attempt.usual)[0]
  return new Map(usage.filter(({ isOut }) => !isOut).map((player) => {
    const rank = receivers.indexOf(player)
    return [player.id, {
      targetsGone: (allTargetsGone - gone(player.target, false)) / totalTargets,
      carriesGone: (allCarriesGone - gone(player.carry, false)) / totalCarries,
      backupQb: usualQb?.isOut === true,
      receiverRank: rank === -1 ? null : rank + 1,
    }]
  }))
}

export type Unit = 'corners' | 'safeties' | 'front' | 'blockers'
export const UNITS: Record<string, Unit> = {
  CB: 'corners', DB: 'corners', S: 'safeties', FS: 'safeties', SS: 'safeties', DE: 'front', DT: 'front', NT: 'front', DL: 'front', LB: 'front',
  T: 'blockers', G: 'blockers', C: 'blockers', OT: 'blockers', OL: 'blockers',
}
/** Snap share, when playing, that makes someone a starter. */
export const STARTER_SHARE = 0.5
