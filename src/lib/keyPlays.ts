/* Reads one play from nflverse's play-by-play, with FTN's hand charting of the same play, and says whose fault it was. */

/** What happened when a chance went begging. The first four are the player's own doing. */
export const PLAY_KINDS = ['drop', 'missed', 'stuffed', 'fumble', 'contested', 'defended', 'offTarget', 'uncharted'] as const
export type PlayKind = (typeof PLAY_KINDS)[number]

export interface KeyPlay {
  kind: PlayKind
  /** Thrown into the end zone, so a catch was a touchdown. */
  endZone: boolean
  /** For throws, yards in the air. Otherwise yards from the goal line. */
  yards: number
  /** The defender who broke it up. */
  by: string | null
}

export const CLOSE_CARRY = 5
const CLOSE_FUMBLE = 10

type Row = Record<string, string>
const isSet = (value: string | undefined) => value === '1'
const isTrue = (value: string | undefined) => value?.toUpperCase() === 'TRUE'

/** Real snaps only: nothing wiped out by a penalty, no two-point tries, kneel-downs or spikes. */
const counts = (play: Row) =>
  (play.play_type === 'pass' || play.play_type === 'run') && !isSet(play.two_point_attempt) && !isSet(play.qb_kneel) && !isSet(play.qb_spike)

function throwKind(play: Row, charting: Row | undefined): PlayKind {
  if (isTrue(charting?.is_drop)) return 'drop'
  if (play.pass_defense_1_player_id || isSet(play.interception)) return 'defended'
  if (!charting) return 'uncharted'
  if (isTrue(charting.is_contested_ball)) return 'contested'
  return isTrue(charting.is_catchable_ball) ? 'missed' : 'offTarget'
}

/** The chances wasted on one play, by nflverse player id. */
export function keyPlaysOn(play: Row, charting: Row | undefined): { playerId: string; play: KeyPlay }[] {
  if (!counts(play) || !play.yardline_100) return []
  const found: { playerId: string; play: KeyPlay }[] = []
  const toGoal = Number(play.yardline_100)
  const spot = toGoal - (Number(play.yards_gained) || 0)

  const fumbler = play.fumbled_1_player_id
  const isLost = isSet(play.fumble_lost) && play.fumbled_1_team === play.posteam && play.fumble_recovery_1_team !== play.posteam && !isSet(play.aborted_play)
  const isCloseFumble = isLost && Math.min(toGoal, spot) <= CLOSE_FUMBLE
  if (fumbler && isCloseFumble) found.push({ playerId: fumbler, play: { kind: 'fumble', endZone: false, yards: Math.max(0, Math.min(toGoal, spot)), by: null } })

  const receiver = play.receiver_player_id
  if (receiver && !isSet(play.complete_pass)) {
    const yards = Number(play.air_yards) || 0
    const endZone = play.air_yards !== '' && yards >= toGoal
    const kind = throwKind(play, charting)
    if (endZone || kind === 'drop') {
      const by = kind === 'defended' ? play.pass_defense_1_player_name || play.interception_player_name || null : null
      found.push({ playerId: receiver, play: { kind, endZone, yards, by } })
    }
  }

  const runner = play.rusher_player_id
  // An aborted snap goes down as a carry, but nobody got to run.
  if (runner && toGoal <= CLOSE_CARRY && play.td_player_id !== runner && !isSet(play.aborted_play) && !(isCloseFumble && fumbler === runner)) {
    found.push({ playerId: runner, play: { kind: 'stuffed', endZone: false, yards: toGoal, by: null } })
  }
  return found
}
