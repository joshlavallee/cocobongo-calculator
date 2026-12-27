import type { IconName } from '../components/icons.tsx'
import type { KickoffWeather } from '../types.ts'
import { isLongest, LEG_MARKETS, type LegMarket } from './model/markets.ts'

export function lineText(market: LegMarket, line: number, isUnder = false): string {
  if (isLongest(market)) return `${LEG_MARKETS[market].label}, ${isUnder ? `under ${line - 0.5}` : `${line}+`} yards`
  if (isUnder && market === 'sacks') return 'No sack'
  if (isUnder && market === 'td' && line === 1) return 'No touchdown'
  if (isUnder) return `Under ${line - 0.5} ${market === 'td' ? 'touchdowns' : LEG_MARKETS[market].unit}`
  if (market === 'td') return line === 1 ? 'Anytime touchdown' : `${line}+ touchdowns`
  if (market === 'sacks') return 'To record a sack'
  return market === 'total' ? `Over ${line - 0.5} points` : `${line}+ ${LEG_MARKETS[market].unit}`
}

/** Icon colours, each a --shade-… in index.css. Rain and cold get deeper blue, heat gets redder, wind gets deeper green. */
export type Shade = 'sun' | 'cloud' | 'roof' | 'rain' | 'heavy-rain' | 'snow' | 'calm' | 'breeze' | 'gale' | 'frigid' | 'cold' | 'cool' | 'mild' | 'warm' | 'hot'

/** The forecasts and the fitted model use Fahrenheit. People see Celsius. */
export const toCelsius = (fahrenheit: number) => Math.round(((fahrenheit - 32) * 5) / 9)
export const windShade = (windMph: number): Shade => (windMph >= 15 ? 'gale' : windMph >= 10 ? 'breeze' : 'calm')
export function temperatureShade(celsius: number): Shade {
  if (celsius < -5) return 'frigid'
  if (celsius < 5) return 'cold'
  if (celsius < 13) return 'cool'
  if (celsius < 20) return 'mild'
  return celsius < 27 ? 'warm' : 'hot'
}

export interface Sign { icon: IconName; shade: Shade; text: string; detail: string; tone: 'plain' | 'watch' | 'strong' }

/** The few things about the weather that change what you'd bet on. */
export function weatherSigns(weather: KickoffWeather): Sign[] {
  const { temperatureF, windMph, precipitationMm, snow, code, rainChance } = weather
  const signs: Sign[] = []
  const heavy = precipitationMm >= 1
  const wet = snow || precipitationMm >= 0.1
  const chance = rainChance !== null && rainChance >= 20 ? ` ${Math.round(rainChance)}%` : ''
  if (snow) signs.push({ icon: 'snow', shade: 'snow', text: `Snow${chance}`, detail: 'Snow has cut receiving yards and helped running backs.', tone: 'strong' })
  else if (heavy) signs.push({ icon: 'heavyRain', shade: 'heavy-rain', text: `Heavy rain${chance}`, detail: 'Heavy rain has cut receiving by about 10%, and rushing by only 4%.', tone: 'strong' })
  else if (wet) signs.push({ icon: 'rain', shade: 'rain', text: `Light rain${chance}`, detail: 'Light rain has a small effect, mostly on tight ends.', tone: 'watch' })
  else signs.push({ ...(code !== null && code >= 2 ? { icon: 'cloud', shade: 'cloud' } : { icon: 'sun', shade: 'sun' }), text: 'Dry', detail: 'No rain or snow expected during the game.', tone: 'plain' })
  signs.push({
    icon: 'wind', shade: windShade(windMph), text: `${Math.round(windMph)} mph`,
    detail: windMph >= 15 ? 'Strong wind has cut passing yards by about 12%.' : windMph >= 10 ? 'This much wind has cut passing by about 6%.' : 'Not enough wind to matter.',
    tone: windMph >= 15 ? 'strong' : windMph >= 10 ? 'watch' : 'plain',
  })
  signs.push({
    icon: temperatureF >= 80 ? 'hot' : 'temperature', shade: temperatureShade(toCelsius(temperatureF)), text: `${toCelsius(temperatureF)}°C`,
    detail: temperatureF < 32 ? 'Freezing. The effect on its own is small.' : 'Temperature at kickoff.',
    tone: temperatureF < 32 || temperatureF >= 85 ? 'watch' : 'plain',
  })
  return signs
}

const SHORT_STATUS: [RegExp, string][] = [
  [/^questionable/i, 'Q'], [/^doubtful/i, 'D'], [/^out/i, 'O'], [/^(probable|expected)/i, 'E'], [/^injured reserve/i, 'IR'], [/^suspen/i, 'SUS'], [/^physically unable/i, 'PUP'], [/^non-football/i, 'NFI'],
]
const STATUS_MEANING: Record<string, string> = {
  Q: 'Might not play. Check again before kickoff.', D: "Probably won't play.", O: "Won't play.", E: 'Should play.', IR: 'On injured reserve, so out for at least several weeks.',
  SUS: 'Suspended by the league or team.', PUP: "Not healthy enough to practise, so can't play yet.", NFI: "Out with an injury or illness from outside football.",
}
/** What a status means for a pick. */
export const statusMeaning = (status: string) => STATUS_MEANING[shortStatus(status) ?? ''] ?? null
/** The usual injury report letters. Null for anything else, such as "Missed last game". */
export const shortStatus = (status: string) => SHORT_STATUS.find(([pattern]) => pattern.test(status))?.[1] ?? null
