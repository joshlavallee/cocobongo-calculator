import { Suspense, lazy, useState } from 'react'
import type { KeyPlayer, TeamNews } from '../lib/model/absences.ts'
import { impliedTotals, type Prop } from '../lib/model/candidates.ts'
import { MARKET_IDS, MARKETS, type MarketId } from '../lib/model/markets.ts'
import { setBoxed, setSlip, useBoxed } from '../state/slip.ts'
import type { Game, GameTeam, KickoffWeather } from '../types.ts'
import { Conditions } from './Conditions.tsx'
import { HeatGrid, HeatLegend } from './HeatGrid.tsx'
import { Icon } from './icons.tsx'
import styles from './GameBoard.module.css'
import propStyles from './props.module.css'
import ui from '../ui.module.css'

const GameRecap = lazy(() => import('./GameRecap.tsx'))
const kickoffFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

interface GameBoardProps {
  game: Game
  props: Prop[]
  isLoading: boolean
  weather: KickoffWeather | undefined
  weatherLoading: boolean
  market: MarketId
  onMarket: (market: MarketId) => void
  onOpen: (prop: Prop, line: number) => void
}

export function GameBoard({ game, props, isLoading, weather, weatherLoading, market, onMarket, onOpen }: GameBoardProps) {
  const [showRecap, setShowRecap] = useState(false)
  const isBoxed = useBoxed().includes(game.id)
  const upcoming = game.state === 'pre'
  const totals = upcoming ? impliedTotals(game.overUnder, game.homeSpread) : null
  const rows = props.filter((prop) => prop.market === market).sort((first, second) => second.mean - first.mean)
  const newsOf = (team: GameTeam) => props.find((prop) => prop.player.team === team.abbreviation)?.ownNews

  const toggleBox = () => {
    setBoxed((ids) => (isBoxed ? ids.filter((id) => id !== game.id) : [...ids, game.id]))
    if (!isBoxed) setSlip((legs) => legs.filter((leg) => leg.eventId !== game.id))
  }

  return (
    <article className={`${ui.card} ${ui.stack}`} aria-label={`${game.away.shortName} at ${game.home.shortName}`}>
      <div className={ui.between}>
        <div className={styles.teams}>
          <TeamName team={game.away} points={totals?.away} />
          <span className={ui.muted}>at</span>
          <TeamName team={game.home} points={totals?.home} />
        </div>
        {upcoming ? <button type="button" className={styles.box} aria-pressed={isBoxed} onClick={toggleBox}><Icon name="box" size={16} />{isBoxed ? 'Boxed' : 'Box game'}</button> : <span className={`${ui.tag} ${game.completed ? ui.muted : ui.good}`}>{game.statusText}</span>}
      </div>
      <div className={ui.row}>
        {upcoming && <Conditions game={game} weather={weather} isLoading={weatherLoading} />}
        <span className={ui.muted}>
          <time dateTime={game.kickoff}>{kickoffFormat.format(new Date(game.kickoff))}</time> · {game.venue?.name ?? 'Venue not announced'}{upcoming && game.overUnder !== null && ` · total ${game.overUnder}`}
        </span>
      </div>
      {upcoming && props.length > 0 && <div className={propStyles.columns}><News team={game.away} opponent={game.home} news={newsOf(game.away)} /><News team={game.home} opponent={game.away} news={newsOf(game.home)} /></div>}
      {upcoming && (
        <section className={ui.tight} aria-label="Heat map">
          <MarketTabs market={market} onMarket={onMarket} />
          {isLoading && <p className={ui.muted}>Loading players…</p>}
          {!isLoading && rows.length === 0 && <p className={ui.muted}>Nobody projects high enough for this prop.</p>}
          {[game.away, game.home].map((team) => {
            const own = rows.filter((prop) => prop.player.team === team.abbreviation)
            return own.length > 0 && (
              <HeatGrid
                key={team.id} corner={team.shortName} caption={`${MARKETS[market].label}, ${team.name}: percent chance of reaching each line`}
                columns={MARKETS[market].columns} onOpen={onOpen}
                rows={own.map((prop) => ({ prop, label: prop.player.name, detail: roleOf(prop) }))}
              />
            )
          })}
          <HeatLegend />
        </section>
      )}
      <div><button type="button" className={ui.button} aria-expanded={showRecap} onClick={() => setShowRecap(!showRecap)}>{upcoming ? 'Past meetings' : 'Touchdowns'}</button></div>
      {showRecap && <Suspense fallback={<p className={ui.muted}>Loading…</p>}><GameRecap game={game} /></Suspense>}
    </article>
  )
}

export const roleOf = ({ player, lineup, mean, market }: Prop) => `${player.position}${lineup.receiverRank && lineup.receiverRank <= 3 ? lineup.receiverRank : ''} · expect ${mean.toFixed(mean < 10 ? 1 : 0)}${market === 'td' ? ' TD' : ''}`

export function MarketTabs({ market, onMarket }: { market: MarketId; onMarket: (market: MarketId) => void }) {
  return (
    <div className={propStyles.segments} role="group" aria-label="Prop">
      {MARKET_IDS.map((id) => <button key={id} type="button" aria-pressed={id === market} onClick={() => onMarket(id)}>{MARKETS[id].short}</button>)}
    </div>
  )
}

function TeamName({ team, points }: { team: GameTeam; points: number | undefined }) {
  return (
    <span className={styles.team}>
      {team.logo && <img src={smallLogo(team.logo)} alt="" width={32} height={32} />}
      <span><b>{team.shortName}</b>{points !== undefined && <small>{points} points expected</small>}</span>
      {team.score !== null && <b className={styles.score}>{team.score}</b>}
    </span>
  )
}

const WORK = { snaps: 'of snaps', targets: 'of targets', carries: 'of carries', throws: 'of throws' }
const GROUPS: { title: string; matches: (player: KeyPlayer) => boolean; effect: (opponent: string) => string }[] = [
  { title: 'Quarterback', matches: ({ position }) => position === 'QB', effect: () => 'Hurts their own scorers most.' },
  { title: 'Runners and receivers', matches: ({ unit, position }) => unit === 'offence' && position !== 'QB', effect: () => 'Their work moves to teammates.' },
  { title: 'Corners', matches: ({ unit }) => unit === 'corners', effect: (opponent) => `Helps ${opponent}'s top two receivers.` },
  { title: 'Safeties', matches: ({ unit }) => unit === 'safeties', effect: () => 'Little effect on its own.' },
  { title: 'Front', matches: ({ unit }) => unit === 'front', effect: (opponent) => `Helps ${opponent}'s running backs a little.` },
  { title: 'Blockers', matches: ({ unit }) => unit === 'blockers', effect: () => 'Hurts their own running backs a little.' },
]

/** Who is out or back, and whom that helps. */
function News({ team, opponent, news }: { team: GameTeam; opponent: GameTeam; news: TeamNews | undefined }) {
  const describe = ({ name, position, share, work, status }: KeyPlayer) => `${name} (${position}, ${Math.round(share * 100)}% ${WORK[work]}, ${status.toLowerCase()})`
  const groups = GROUPS.flatMap((group) => { const out = (news?.out ?? []).filter(group.matches); return out.length > 0 ? [{ ...group, out }] : [] })
  const back = (news?.back ?? []).filter(({ unit }) => unit === 'offence' || unit === 'corners')
  return (
    <section className={ui.tight}>
      <h3 className={styles.newsTitle}><Icon name="injury" size={16} /> {team.shortName}: who's missing</h3>
      {groups.length === 0 && <p className={ui.muted}>No key players missing.</p>}
      <ul className={styles.news}>
        {groups.map(({ title, out, effect }) => <li key={title}><b>{title}:</b> {out.map(describe).join('; ')}. <span className={ui.muted}>{effect(opponent.abbreviation)}</span></li>)}
        {back.length > 0 && <li><b className={ui.good}>Back:</b> {back.map(({ name, position }) => `${name} (${position})`).join(', ')}</li>}
      </ul>
    </section>
  )
}

/** ESPN's own resizer: a few KB instead of a 500px original. */
export function smallLogo(url: string): string {
  return `https://a.espncdn.com/combiner/i?img=${encodeURIComponent(new URL(url).pathname)}&w=64&h=64`
}
