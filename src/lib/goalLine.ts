/* Who gets the ball near the goal line, and when that has changed. A warning only: tested on 25,000 player games, it never made the chances better. */

/** Carries and targets this close to the goal line count. */
export const GOAL_LINE = 5
/** Close enough for a set play, such as a direct snap to a tight end. */
export const SET_PLAY = 3
export const LAST_GAMES = 3

type Looks = [season: number, recent: number]
/** One player's season so far, and the team's last few games. */
export interface GoalLinePlayer {
  id: string
  name: string
  position: string
  /** Carries and targets from inside the 5. */
  looks: Looks
  /** Carries from the 1 to the 3, and the touchdowns on them. */
  shortCarries: number
  shortTouchdowns: number
}
export type GoalLineFile = Record<string, GoalLinePlayer[]>

const sum = (players: GoalLinePlayer[], count: (player: GoalLinePlayer) => number) => players.reduce((total, player) => total + count(player), 0)
const isBack = ({ position }: GoalLinePlayer) => position === 'RB' || position === 'FB'

/** What to know before picking a running back to score. Players who are out are left out, and one who is back from an absence hasn't lost the job. */
export function goalLineWarnings(players: GoalLinePlayer[], outIds: ReadonlySet<string> = new Set(), backIds: ReadonlySet<string> = new Set()): string[] {
  const warnings: string[] = []
  const active = players.filter(({ id }) => !outIds.has(id))
  const before = ({ looks: [season, recent] }: GoalLinePlayer) => season - recent
  const [allBefore, allRecent] = [sum(players, before), sum(players, ({ looks }) => looks[1])]
  const leader = active.toSorted((first, second) => before(second) - before(first))[0]
  const lately = active.toSorted((first, second) => second.looks[1] - first.looks[1])[0]
  const hasTakenOver = leader && lately && leader !== lately
    && before(leader) >= 4 && before(leader) / allBefore >= 0.35 && lately.looks[1] >= 3 && lately.looks[1] / allRecent >= 0.4 && leader.looks[1] / allRecent <= 0.2
  if (hasTakenOver && lately.position !== 'QB' && !backIds.has(leader.id)) {
    warnings.push(`${lately.name} (${lately.position}) has taken over inside the ${GOAL_LINE}: ${lately.looks[1]} of the last ${allRecent} chances. ${leader.name} had ${before(leader)} of ${allBefore} before that, and ${leader.looks[1] === 0 ? 'none' : leader.looks[1]} since.`)
  }
  const teamCarries = sum(players, ({ shortCarries }) => shortCarries)
  for (const player of active) {
    const { name, position, shortCarries, shortTouchdowns } = player
    const scored = shortTouchdowns === 0 ? 'no touchdowns' : `${shortTouchdowns} ${shortTouchdowns === 1 ? 'touchdown' : 'touchdowns'}`
    if (position === 'QB' && shortCarries >= 5 && shortCarries / teamCarries >= 0.4) warnings.push(`${name} (QB) often keeps it near the goal line: ${shortCarries} of ${teamCarries} carries from the 1 to the ${SET_PLAY}, ${scored}.`)
    if (position !== 'QB' && !isBack(player) && shortCarries >= 3) warnings.push(`${name} (${position}) has a set play near the goal line: ${shortCarries} carries from the 1 to the ${SET_PLAY}, ${scored}.`)
  }
  return warnings
}
