import type { Game, GameTeam } from '../types.ts'
import type { KeyPlayer, TeamNews } from './model/absences.ts'
import { FIT, type Prop } from './model/candidates.ts'
import { FULL_STRENGTH } from './model/lineup.ts'
import type { StatLine } from './model/markets.ts'
import type { FactorId } from './model/projection.ts'

/* Made-up receivers for the Playbook, built like real ones so the heat map and its reasons work as usual. */

const team = (name: string): GameTeam => ({ id: name, abbreviation: name, name, shortName: name, logo: null, colors: [], score: null })
const game: Game = {
  id: 'example', season: 2026, seasonType: 2, week: 11, kickoff: '2026-11-22T18:00Z', state: 'pre', completed: false, statusText: '',
  venue: null, home: team('Team A'), away: team('Team B'), overUnder: null, homeSpread: null, oddsProvider: null,
}
const news = (out: KeyPlayer[] = []): TeamNews => ({ offence: new Map(), missing: { corners: 0, safeties: 0, front: 0, blockers: 0 }, out, back: [] })
const starterOut: KeyPlayer = { id: 'starter', name: 'Player D', position: 'WR', unit: 'offence', share: 0.24, work: 'targets', status: 'Out' }
const EMPTY: StatLine = { pa: 0, pc: 0, py: 0, pt: 0, ra: 0, ry: 0, rt: 0, tg: 0, rc: 0, cy: 0, ct: 0, ay: 0, lc: 0, lr: 0 }
const NO_CHANGE: Record<FactorId, number> = { form: 1, matchup: 1, teammates: 1, defenders: 1, scoring: 1, weather: 1, venue: 1 }

function receiver(name: string, receiverRank: number, yards: number[], changes: Partial<Record<FactorId, number>>, out: KeyPlayer[] = []): Prop {
  const fit = FIT['recYds:WR']!
  const average = yards.reduce((sum, value) => sum + value, 0) / yards.length
  const factors = { ...NO_CHANGE, ...changes }
  const mean = Object.values(factors).reduce((product, factor) => product * factor, average * fit.scale)
  const logs = yards.map((cy, index) => ({
    season: 2026, week: index + 1, team: 'Team A', opponent: index === 3 ? 'Team B' : 'Team C', home: index % 2 === 0, roof: true, weather: null,
    line: { ...EMPTY, cy },
  }))
  return {
    key: name, game, player: { id: name, name, position: 'WR', team: 'Team A', logs }, opponent: game.away, isHome: true, market: 'recYds',
    fit, own: mean, mean, average, bookLine: null, factors, defenceRank: (changes.matchup ?? 1) >= 1 ? 4 : 29, injury: null, due: null,
    snaps: 0, isUnlisted: false, lineup: { ...FULL_STRENGTH, receiverRank }, conditions: { home: true, teamPoints: null, favouredBy: null, roof: null, weather: null },
    ownNews: news(out), opponentNews: news(), edge: 0, tilt: 0, score: 0,
  }
}

export const EXAMPLE_PROPS: Prop[] = [
  receiver('Player A', 1, [92, 61, 104, 75, 83, 48, 97, 70, 88, 72], { matchup: 1.08 }),
  receiver('Player B', 3, [18, 31, 12, 27, 22, 9, 35, 24, 16, 26], { teammates: 1.45, matchup: 1.08 }, [starterOut]),
  receiver('Player C', 2, [55, 38, 62, 41, 29, 58, 47, 36, 51, 43], { form: 0.88 }),
]
