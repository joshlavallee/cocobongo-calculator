import { weatherSigns, type Shade, type Sign } from '../lib/describe.ts'
import { hasRoof } from '../lib/venues.ts'
import type { Game, KickoffWeather } from '../types.ts'
import { Icon, type IconName } from './icons.tsx'
import styles from './GameBoard.module.css'

const ROOF: Sign = { icon: 'roof', shade: 'roof', text: 'Indoors', detail: 'Weather is not a factor. Receivers do about 5% better indoors.', tone: 'plain' }

const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' })
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })

const LABELS: Partial<Record<IconName, string>> = { wind: 'Wind', temperature: 'Temperature', hot: 'Temperature' }

/** "CHI by 3", from the home team's spread. */
function favourite({ homeSpread, home, away }: Game): string | null {
  if (homeSpread === null) return null
  return homeSpread === 0 ? 'Even' : `${homeSpread < 0 ? home.abbreviation : away.abbreviation} by ${Math.abs(homeSpread)}`
}

interface Fact { icon: IconName; shade?: Shade; label: string; value: string; detail?: string | null; isStrong?: boolean }

/** When, where, the weather and the betting line, one tile each. */
export function GameFacts({ game, weather, isLoading }: { game: Game; weather: KickoffWeather | undefined; isLoading: boolean }) {
  const { venue, kickoff, overUnder, state } = game
  const signs = !venue ? [] : hasRoof(venue) ? [ROOF] : weather ? weatherSigns(weather) : null
  const line = favourite(game)
  const facts: Fact[] = [
    { icon: 'clock', label: 'Kickoff', value: timeFormat.format(new Date(kickoff)), detail: dayFormat.format(new Date(kickoff)) },
    { icon: 'pin', label: 'Venue', value: venue?.name ?? 'Not announced', detail: venue?.city ?? null },
  ]
  if (state === 'pre') {
    facts.push(...(signs?.map(({ icon, shade, text, detail, tone }) => ({ icon, shade, label: LABELS[icon] ?? 'Weather', value: text, detail, isStrong: tone === 'strong' }))
      ?? [{ icon: 'cloud' as const, label: 'Weather', value: isLoading ? 'Checking…' : 'No forecast yet' }]))
    if (line !== null || overUnder !== null) {
      facts.push({ icon: 'points', label: 'Betting line', value: line ?? `Total ${overUnder}`, detail: line !== null && overUnder !== null ? `${overUnder} total points` : null })
    }
  }
  return (
    <dl className={styles.facts} aria-label="Game details">
      {facts.map(({ icon, shade, label, value, detail, isStrong }) => (
        <div key={label} data-strong={isStrong}>
          <dt><Icon name={icon} shade={shade} />{label}</dt>
          <dd>{value}</dd>
          {detail && <dd>{detail}</dd>}
        </div>
      ))}
    </dl>
  )
}

/** Just the icons, for tight spaces. The names are read out. */
export function ConditionIcons({ game, weather }: { game: Game; weather: KickoffWeather | undefined }) {
  if (!game.venue) return null
  const signs = hasRoof(game.venue) ? [ROOF] : weather ? weatherSigns(weather).filter(({ icon, tone }) => tone !== 'plain' || icon !== 'wind') : []
  return signs.map(({ icon, shade, text }) => <span key={icon} className={styles.bare} title={text}><Icon name={icon} size={16} shade={shade} /><span className="visually-hidden">{text}</span></span>)
}
