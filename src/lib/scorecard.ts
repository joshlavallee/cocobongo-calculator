import type { Ticket } from '../types.ts'
import { standingOf, type BumData } from './bums.ts'
import { typicalChance } from './model/candidates.ts'
import { MARKETS } from './model/markets.ts'
import type { LabelTally, NflData } from './model/nflFile.ts'
import { weekNumber } from './season.ts'

/** Below this, someone has no real part in the offence, and counting them would only water down the rest. */
const PLAYS_A_PART = 0.1

/** Plays the season back: how often players scored in games they went into as a bum, banned or in the clear, against what their form said. */
export function bumScorecard(bums: BumData, nfl: NflData, tickets: Ticket[]): Record<'clear' | 'bum' | 'banned', LabelTally> {
  const { season } = bums
  const tallies = { clear: { games: 0, reached: 0, expected: 0 }, bum: { games: 0, reached: 0, expected: 0 }, banned: { games: 0, reached: 0, expected: 0 } }
  const known = new Map(bums.players.map((player) => [player.id, player]))
  const picks = Map.groupBy(
    tickets.filter((ticket) => ticket.season === season).flatMap((ticket) => ticket.legs.map((leg) => ({ week: weekNumber(ticket), leg }))),
    ({ leg }) => leg.playerId,
  )
  for (const history of nfl.players) {
    const player = known.get(history.id)
    for (const log of history.logs) {
      if (log.season !== season) continue
      const chance = typicalChance(history, 'td', 1, season, log.week)
      if (chance === null || chance < PLAYS_A_PART) continue
      const status = player ? standingOf({ ...player, games: player.games.filter(({ week }) => week < log.week) }, season, picks.get(history.id) ?? []).status : 'clear'
      const tally = tallies[status]
      tally.games += 1
      tally.expected += chance
      tally.reached += Number(MARKETS.td.value(log.line) >= 1)
    }
  }
  return tallies
}
