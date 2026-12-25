import { weatherSigns, type Sign } from '../lib/describe.ts'
import { hasRoof } from '../lib/venues.ts'
import type { Game, KickoffWeather } from '../types.ts'
import { Icon } from './icons.tsx'
import styles from './props.module.css'
import ui from '../ui.module.css'

const ROOF: Sign = { icon: 'roof', text: 'Indoors', detail: 'Weather is not a factor. Receivers do about 5% better indoors.', tone: 'plain' }

export function Conditions({ game, weather, isLoading }: { game: Game; weather: KickoffWeather | undefined; isLoading: boolean }) {
  if (!game.venue) return null
  const roofed = hasRoof(game.venue)
  if (!roofed && !weather) return <p className={ui.muted}>{isLoading ? 'Checking the forecast…' : 'No forecast yet'}</p>
  return (
    <ul className={styles.signs} aria-label="Conditions at kickoff">
      {(roofed ? [ROOF] : weatherSigns(weather!)).map((sign) => (
        <li key={sign.icon} className={styles.sign} data-tone={sign.tone} title={sign.detail}><Icon name={sign.icon} />{sign.text}</li>
      ))}
    </ul>
  )
}

/** Just the icons, for tight spaces. The names are read out. */
export function ConditionIcons({ game, weather }: { game: Game; weather: KickoffWeather | undefined }) {
  if (!game.venue) return null
  const signs = hasRoof(game.venue) ? [ROOF] : weather ? weatherSigns(weather).filter(({ icon, tone }) => tone !== 'plain' || icon === 'sun' || icon === 'cloud') : []
  return signs.map(({ icon, text, tone }) => <span key={icon} className={styles.bare} data-tone={tone} title={text}><Icon name={icon} size={16} /><span className="visually-hidden">{text}</span></span>)
}
