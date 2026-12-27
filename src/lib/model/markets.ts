import type { Position } from '../../types.ts'

/** One player's numbers in one game. Short keys keep the downloaded file small. */
export interface StatLine {
  /** Pass attempts, completions, yards, touchdowns. */
  pa: number; pc: number; py: number; pt: number
  /** Carries, rushing yards, rushing touchdowns. */
  ra: number; ry: number; rt: number
  /** Targets, receptions, receiving yards, receiving touchdowns. */
  tg: number; rc: number; cy: number; ct: number
  /** How far downfield those targets were thrown, added up. */
  ay: number
  /** Longest catch and longest run, in yards. */
  lc: number; lr: number
  /** Share of the team's snaps, in percent. Missing or 0 when nobody recorded it. */
  sn?: number
}

/** A game with nothing in it. */
export const emptyLine = (): StatLine => ({ pa: 0, pc: 0, py: 0, pt: 0, ra: 0, ry: 0, rt: 0, tg: 0, rc: 0, cy: 0, ct: 0, ay: 0, lc: 0, lr: 0 })

export type MarketId = 'td' | 'recYds' | 'rec' | 'rushYds' | 'rushRecYds' | 'passYds' | 'passTds' | 'cmp' | 'longRec' | 'longRush'

export interface Market {
  id: MarketId
  label: string
  short: string
  /** Read out after a line: "60+ receiving yards". */
  unit: string
  positions: readonly Position[]
  /** Below this projection a player isn't worth listing. */
  minimum: number
  /** Gap between the alternate lines sportsbooks usually offer. */
  step: number
  /** The smallest line worth putting on a ticket. */
  lowest: number
  /** The lines shown across a heat map. */
  columns: readonly number[]
  value: (line: StatLine) => number
}

export const MARKETS: Record<MarketId, Market> = {
  td: { id: 'td', label: 'Anytime touchdown', short: 'TD', unit: 'touchdown', positions: ['QB', 'RB', 'WR', 'TE'], minimum: 0.12, step: 1, lowest: 1, columns: [1, 2, 3], value: (line) => line.rt + line.ct },
  recYds: { id: 'recYds', label: 'Receiving yards', short: 'Rec yds', unit: 'receiving yards', positions: ['RB', 'WR', 'TE'], minimum: 15, step: 10, lowest: 20, columns: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 125], value: (line) => line.cy },
  rec: { id: 'rec', label: 'Receptions', short: 'Catches', unit: 'receptions', positions: ['RB', 'WR', 'TE'], minimum: 1.8, step: 1, lowest: 2, columns: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], value: (line) => line.rc },
  rushYds: { id: 'rushYds', label: 'Rushing yards', short: 'Rush yds', unit: 'rushing yards', positions: ['QB', 'RB'], minimum: 15, step: 10, lowest: 20, columns: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 125], value: (line) => line.ry },
  rushRecYds: { id: 'rushRecYds', label: 'Rushing & receiving yards', short: 'Rush & rec', unit: 'rushing & receiving yards', positions: ['RB'], minimum: 25, step: 10, lowest: 30, columns: [20, 30, 40, 50, 60, 70, 80, 90, 100, 125, 150], value: (line) => line.ry + line.cy },
  passYds: { id: 'passYds', label: 'Passing yards', short: 'Pass yds', unit: 'passing yards', positions: ['QB'], minimum: 120, step: 25, lowest: 150, columns: [150, 175, 200, 225, 250, 275, 300, 325, 350], value: (line) => line.py },
  passTds: { id: 'passTds', label: 'Passing touchdowns', short: 'Pass TDs', unit: 'passing touchdowns', positions: ['QB'], minimum: 0.7, step: 1, lowest: 1, columns: [1, 2, 3, 4], value: (line) => line.pt },
  cmp: { id: 'cmp', label: 'Completions', short: 'Comp', unit: 'completions', positions: ['QB'], minimum: 12, step: 2, lowest: 12, columns: [14, 16, 18, 20, 22, 24, 26, 28, 30], value: (line) => line.pc },
  longRec: { id: 'longRec', label: 'Longest reception', short: 'Long catch', unit: 'yards', positions: ['RB', 'WR', 'TE'], minimum: 8, step: 5, lowest: 10, columns: [5, 10, 15, 20, 25, 30, 35, 40, 50], value: (line) => line.lc },
  longRush: { id: 'longRush', label: 'Longest run', short: 'Long run', unit: 'yards', positions: ['QB', 'RB'], minimum: 5, step: 5, lowest: 5, columns: [5, 10, 15, 20, 25, 30, 40], value: (line) => line.lr },
}
export const MARKET_IDS = Object.keys(MARKETS) as MarketId[]

/** Bets that turn up on tickets but aren't projected: a defender's sack, and both teams' points. */
export type LegMarket = MarketId | 'sacks' | 'total'
export const LEG_MARKETS: Record<LegMarket, Pick<Market, 'label' | 'short' | 'unit'>> = {
  ...MARKETS,
  sacks: { label: 'Sack', short: 'Sack', unit: 'sacks' },
  total: { label: 'Game total', short: 'Total', unit: 'points' },
}
export const LEG_MARKET_IDS = Object.keys(LEG_MARKETS) as LegMarket[]
/** One play decides these, so they swing more than anything counted over a whole game. */
/** The prop menu, by what the player does with the ball. */
export const PROP_GROUPS: { label: string; markets: MarketId[] }[] = [
  { label: 'Touchdowns', markets: ['td'] },
  { label: 'Receiving', markets: ['recYds', 'rec', 'longRec'] },
  { label: 'Rushing', markets: ['rushYds', 'rushRecYds', 'longRush'] },
  { label: 'Passing', markets: ['passYds', 'passTds', 'cmp'] },
]

export const isLongest = (market: LegMarket) => market === 'longRec' || market === 'longRush'
export const isModelled = (market: LegMarket): market is MarketId => market in MARKETS

/** Whether a pick wins with this number. An under wins by staying below its line. */
export const isWon = ({ line, isUnder }: { line: number; isUnder?: boolean }, actual: number) => (isUnder ? actual < line : actual >= line)
