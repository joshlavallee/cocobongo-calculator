import type { IconName } from '../components/icons.tsx'
import { lineText, windShade, type Shade } from './describe.ts'
import type { KeyPlayer } from './model/absences.ts'
import { chanceAt, type Prop } from './model/candidates.ts'
import { MARKETS } from './model/markets.ts'
import type { PlayerLog } from './model/nflFile.ts'
import type { FactorId } from './model/projection.ts'

export const HEAT_LEVELS = [
  { from: 0.8, level: 6, label: 'Very likely' },
  { from: 0.65, level: 5, label: 'Likely' },
  { from: 0.5, level: 4, label: 'Better than even' },
  { from: 0.35, level: 3, label: 'Under even' },
  { from: 0.2, level: 2, label: 'Unlikely' },
  { from: 0, level: 1, label: 'Long shot' },
] as const
/** Judged on the rounded percentage people see, so equal numbers always share a colour. */
export const heatOf = (chance: number) => HEAT_LEVELS.find(({ from }) => Math.round(chance * 100) >= from * 100) ?? HEAT_LEVELS.at(-1)!

export interface Reason { id: FactorId | 'line' | 'group'; icon: IconName; shade?: Shade; text: string; change: number }

const names = (players: KeyPlayer[]) => players.slice(0, 3).map(({ name, position }) => `${name} (${position})`).join(', ')
/** Below this a factor isn't worth reading. */
const WORTH_SAYING = 0.015

function reasonText(factor: FactorId, prop: Prop, isGood: boolean): Pick<Reason, 'icon' | 'shade' | 'text'> {
  const { conditions, opponent, player, ownNews, opponentNews, lineup, defenceRank } = prop
  switch (factor) {
    case 'form':
      return { icon: 'trend', text: `Recent games and role are ${isGood ? 'above' : 'below'} the usual${isGood === prop.snaps > 0 && Math.abs(prop.snaps) >= 0.1 ? `, and so is time on the field` : ''}` }
    case 'matchup':
      return { icon: 'shield', text: `${opponent.abbreviation} ${isGood ? 'allow more' : 'allow less'} to ${player.position}s than most${defenceRank === null ? '' : `, ${defenceRank <= 16 ? `number ${defenceRank} softest` : `number ${33 - defenceRank} toughest`}`}` }
    case 'teammates': {
      const missing = ownNews.out.filter(({ unit }) => unit === 'offence')
      const back = ownNews.back.filter(({ unit, id }) => unit === 'offence' && id !== player.id)
      const blockers = ownNews.out.filter(({ unit }) => unit === 'blockers')
      if (isGood) return { icon: 'people', text: missing.length > 0 ? `More work with ${names(missing)} out` : 'More work than usual is up for grabs' }
      if (lineup.backupQb && player.position !== 'QB') return { icon: 'people', text: 'A backup quarterback is expected' }
      if (back.length > 0) return { icon: 'people', text: `Shares work again with ${names(back)} back` }
      return { icon: 'people', text: blockers.length > 0 ? `Missing blockers: ${names(blockers)}` : 'Teammates who missed recent games are expected to play' }
    }
    case 'defenders': {
      const order = player.position === 'RB' ? ['front', 'safeties', 'corners'] : ['corners', 'safeties', 'front']
      const missing = opponentNews.out.filter(({ unit }) => order.includes(unit)).sort((first, second) => order.indexOf(first.unit) - order.indexOf(second.unit))
      if (!isGood || missing.length === 0) return { icon: 'injury', text: isGood ? `${opponent.abbreviation} are short of defenders` : `${opponent.abbreviation} get defenders back` }
      return { icon: 'injury', text: `${opponent.abbreviation} without ${names(missing)}${lineup.receiverRank !== null && lineup.receiverRank <= 2 && lineup.corners > 0.3 ? ', which helps the top two receivers most' : ''}` }
    }
    case 'scoring':
      return { icon: 'points', text: `${player.team} expected to score ${conditions.teamPoints ?? '?'}` }
    case 'weather': {
      const { roof, weather } = conditions
      if (roof || !weather) return { icon: 'roof', text: 'Indoors, so no weather' }
      if (weather.snow) return { icon: 'snow', shade: 'snow', text: 'Snow expected' }
      if (weather.precipitationMm >= 0.1) return { ...(weather.precipitationMm >= 1 ? { icon: 'heavyRain', shade: 'heavy-rain' } : { icon: 'rain', shade: 'rain' }), text: `${weather.precipitationMm >= 1 ? 'Heavy' : 'Light'} rain, wind ${Math.round(weather.windMph)} mph` }
      return { icon: 'wind', shade: windShade(weather.windMph), text: `Wind ${Math.round(weather.windMph)} mph` }
    }
    case 'venue':
      return { icon: 'home', text: prop.isHome ? 'Playing at home' : 'Playing away' }
  }
}

/** Everything that moved this projection, biggest first. */
export function reasonsFor(prop: Prop): Reason[] {
  const reasons: Reason[] = (Object.entries(prop.factors) as [FactorId, number][]).map(([id, factor]) => ({ id, change: factor - 1, ...reasonText(id, prop, factor > 1) }))
  if (prop.bookLine !== null) {
    const change = prop.mean / prop.own - 1
    reasons.push({ id: 'line', icon: 'line', change, text: `Sportsbooks set the line at ${prop.bookLine}, ${change >= 0 ? 'above' : 'below'} our view` })
  } else if (prop.mean !== prop.own) {
    const change = prop.mean / prop.own - 1
    reasons.push({ id: 'line', icon: 'line', change, text: prop.isUnlisted ? 'Sportsbooks left this player out, which usually means a smaller role' : `Sportsbooks expect ${change > 0 ? 'more' : 'fewer'} yards from them than we do` })
  }
  return reasons.filter(({ change }) => Math.abs(change) >= WORTH_SAYING).sort((first, second) => Math.abs(second.change) - Math.abs(first.change))
}

const isWet = ({ weather }: Pick<PlayerLog, 'weather'>) => weather !== null && (weather.snow || weather.precipitationMm >= 0.1)
const isWindy = ({ weather }: Pick<PlayerLog, 'weather'>) => weather !== null && weather.windMph >= 12

/** How often the line was reached lately, and in games like this one. */
export function trackRecord({ player, market, opponent, conditions, isHome }: Prop, line: number): string[] {
  const { value } = MARKETS[market]
  const count = (label: string, logs: PlayerLog[]) => logs.length === 0 ? [] : [`${logs.filter((log) => value(log.line) >= line).length} of ${label.replace('#', String(logs.length))}`]
  const { logs } = player
  return [
    ...count('last #', logs.slice(-10)),
    ...count(isHome ? '# at home' : '# away', logs.filter((log) => log.home === isHome)),
    ...(conditions.roof ? count('# indoors', logs.filter((log) => log.roof)) : isWet(conditions) ? count('# in rain or snow', logs.filter(isWet)) : isWindy(conditions) ? count('# in strong wind', logs.filter(isWindy)) : []),
    ...count(`# against ${opponent.abbreviation}`, logs.filter((log) => log.opponent === opponent.abbreviation)),
  ]
}

export function describeCell(prop: Prop, line: number): string {
  const chance = chanceAt(prop, line)
  return `${prop.player.name}, ${lineText(prop.market, line)}: ${Math.round(chance * 100)}%, ${heatOf(chance).label.toLowerCase()}`
}
