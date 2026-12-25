import type { IconName } from '../components/icons.tsx'
import type { KickoffWeather } from '../types.ts'
import { LEG_MARKETS, type LegMarket } from './model/markets.ts'

export function lineText(market: LegMarket, line: number): string {
  if (market === 'td') return line === 1 ? 'Anytime touchdown' : `${line}+ touchdowns`
  if (market === 'sacks') return 'To record a sack'
  return market === 'total' ? `Over ${line - 0.5} points` : `${line}+ ${LEG_MARKETS[market].unit}`
}

export interface Sign { icon: IconName; text: string; detail: string; tone: 'plain' | 'watch' | 'strong' }

/** The few things about the weather that change what you'd bet on. */
export function weatherSigns(weather: KickoffWeather): Sign[] {
  const { temperatureF, windMph, precipitationMm, snow, code, rainChance } = weather
  const signs: Sign[] = []
  const heavy = precipitationMm >= 1
  const wet = snow || precipitationMm >= 0.1
  const chance = rainChance !== null && rainChance >= 20 ? ` ${Math.round(rainChance)}%` : ''
  if (snow) signs.push({ icon: 'snow', text: `Snow${chance}`, detail: 'Snow has cut receiving yards and helped running backs.', tone: 'strong' })
  else if (heavy) signs.push({ icon: 'heavyRain', text: `Heavy rain${chance}`, detail: 'Heavy rain has cut receiving by about 10%, and rushing by only 4%.', tone: 'strong' })
  else if (wet) signs.push({ icon: 'rain', text: `Light rain${chance}`, detail: 'Light rain has a small effect, mostly on tight ends.', tone: 'watch' })
  else signs.push({ icon: code !== null && code >= 2 ? 'cloud' : 'sun', text: 'Dry', detail: 'No rain or snow expected during the game.', tone: 'plain' })
  signs.push({
    icon: 'wind', text: `${Math.round(windMph)} mph`,
    detail: windMph >= 15 ? 'Strong wind has cut passing yards by about 12%.' : windMph >= 10 ? 'This much wind has cut passing by about 6%.' : 'Not enough wind to matter.',
    tone: windMph >= 15 ? 'strong' : windMph >= 10 ? 'watch' : 'plain',
  })
  signs.push({
    icon: temperatureF >= 80 ? 'hot' : 'temperature', text: `${Math.round(temperatureF)}°F`,
    detail: temperatureF < 32 ? 'Freezing. The effect on its own is small.' : 'Temperature at kickoff.',
    tone: temperatureF < 32 || temperatureF >= 85 ? 'watch' : 'plain',
  })
  return signs
}
