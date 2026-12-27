import { Suspense, lazy, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { bumsQuery } from '../api/queries.ts'
import { goalLineWarnings } from '../lib/goalLine.ts'
import type { KeyPlayer, TeamNews } from '../lib/model/absences.ts'
import { impliedTotals, type Prop } from '../lib/model/candidates.ts'
import { MARKETS, PROP_GROUPS, type MarketId } from '../lib/model/markets.ts'
import type { Game, GameTeam, KickoffWeather } from '../types.ts'
import { BumsInGame } from './Bums.tsx'
import { ChartTitle } from './ChartTitle.tsx'
import { GameFacts } from './Conditions.tsx'
import { HeatGrid, HeatLegend } from './HeatGrid.tsx'
import { matchColours } from './teamColours.ts'
import { LineMoves, Pairs } from './Pairs.tsx'
import { PriceChecker } from './PriceChecker.tsx'
import { InjuryTag } from './InjuryTag.tsx'
import { shortStatus } from '../lib/describe.ts'
import { smallLogo } from './logo.ts'
import styles from './GameBoard.module.css'
import propStyles from './props.module.css'
import ui from '../ui.module.css'

const GameRecap = lazy(() => import('./GameRecap.tsx'))

interface GameBoardProps {
  game: Game
  props: Prop[]
  /** False for players the filters hide from the heat maps. */
  isShown: (prop: Prop) => boolean
  isLoading: boolean
  weather: KickoffWeather | undefined
  weatherLoading: boolean
  market: MarketId
  onMarket: (market: MarketId) => void
  onOpen: (prop: Prop, line: number) => void
}

export function GameBoard({ game, props, isShown, isLoading, weather, weatherLoading, market, onMarket, onOpen }: GameBoardProps) {
  const [showRecap, setShowRecap] = useState(false)
  const upcoming = game.state === 'pre'
  const rows = props.filter((prop) => prop.market === market && isShown(prop)).sort((first, second) => second.mean - first.mean)
  const players = [...new Map(props.map(({ player }) => [player.id, player])).values()]
  const newsOf = (team: GameTeam) => props.find((prop) => prop.player.team === team.abbreviation)?.ownNews

  return (
    <article className={`${ui.card} ${ui.stack} ${styles.board}`} aria-label={`${game.away.shortName} at ${game.home.shortName}`}>
      <Matchup game={game} />
      <GameFacts game={game} weather={weather} isLoading={weatherLoading} />
      {upcoming && props.length > 0 && (
        <section className={styles.section}>
          <h3>Who's missing</h3>
          <div className={styles.newsColumns}>
            <News team={game.away} opponent={game.home} news={newsOf(game.away)} />
            <News team={game.home} opponent={game.away} news={newsOf(game.home)} />
          </div>
        </section>
      )}
      {upcoming && props.length > 0 && <GoalLine teams={[game.away, game.home].map((team) => ({ team, news: newsOf(team) }))} />}
      {upcoming && <BumsInGame players={players} />}
      {upcoming && (
        <section className={styles.section}>
          <ChartTitle lesson="heat">Chance of reaching each line</ChartTitle>
          <MarketTabs market={market} onMarket={onMarket} />
          {isLoading && <p className={ui.muted}>Loading players…</p>}
          {!isLoading && rows.length === 0 && <p className={ui.muted}>Nobody to show for this prop.</p>}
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
      {upcoming && props.length > 0 && <PriceChecker game={game} props={props.filter(isShown)} onOpen={onOpen} />}
      {upcoming && <Pairs props={props.filter(isShown)} onOpen={onOpen} />}
      {upcoming && <LineMoves props={props} onOpen={onOpen} />}
      <section className={styles.section}>
        {upcoming && <div><button type="button" className={ui.button} aria-expanded={showRecap} onClick={() => setShowRecap(!showRecap)}>Previous Meetings</button></div>}
        {(!upcoming || showRecap) && <Suspense fallback={<p className={ui.muted}>Loading…</p>}><GameRecap game={game} /></Suspense>}
      </section>
    </article>
  )
}

/** A touchdown pick can lose the ball to a teammate right where it counts. Says so, and leaves the chances alone. */
function GoalLine({ teams }: { teams: { team: GameTeam; news: TeamNews | undefined }[] }) {
  const { data } = useQuery(bumsQuery)
  const found = teams.flatMap(({ team, news }) => goalLineWarnings(data?.goalLine?.[team.abbreviation] ?? [], new Set(news?.out.map(({ id }) => id)), new Set(news?.back.map(({ id }) => id))).map((text) => ({ team, text })))
  if (found.length === 0) return null
  return (
    <section className={styles.goalLine}>
      <h3><span aria-hidden="true">⚠️</span> Watch the goal line</h3>
      <ul>{found.map(({ team, text }) => <li key={text}><b>{team.abbreviation}</b> {text}</li>)}</ul>
      <small>Worth knowing before a touchdown pick. It doesn't change the chances.</small>
    </section>
  )
}

/** A finished game: the score, where it was, who scored, and earlier meetings. */
export function PastGame({ game }: { game: Game }) {
  return (
    <article className={`${styles.pastGame} ${ui.stack} ${styles.board}`} aria-label={`${game.away.shortName} at ${game.home.shortName}`}>
      <Matchup game={game} />
      <GameFacts game={game} weather={undefined} isLoading={false} />
      <Suspense fallback={<p className={ui.muted}>Loading…</p>}><GameRecap game={game} /></Suspense>
    </article>
  )
}

function Matchup({ game }: { game: Game }) {
  const upcoming = game.state === 'pre'
  const totals = upcoming ? impliedTotals(game.overUnder, game.homeSpread) : null
  return (
    <header className={styles.matchup} style={matchColours(game)}>
      <TeamName team={game.away} points={totals?.away} />
      <div className={styles.middle}>
        {game.away.score !== null && game.home.score !== null && !upcoming
          ? <b className={styles.score}>{game.away.score}<span aria-hidden="true"> – </span><span className="visually-hidden"> to </span>{game.home.score}</b>
          : <span className={styles.at}>at</span>}
        {!upcoming && <span className={`${ui.tag} ${game.completed ? ui.muted : ui.good}`}>{game.statusText}</span>}
      </div>
      <TeamName team={game.home} points={totals?.home} />
    </header>
  )
}

export const roleOf = ({ player, lineup, mean, market }: Prop) => `${player.position}${lineup.receiverRank && lineup.receiverRank <= 3 ? lineup.receiverRank : ''} · expect ${mean.toFixed(mean < 10 ? 1 : 0)}${market === 'td' ? ' TD' : ''}`

export function MarketTabs({ market, onMarket }: { market: MarketId; onMarket: (market: MarketId) => void }) {
  const options = PROP_GROUPS.find(({ markets }) => markets.includes(market))?.markets ?? []
  return (
    <div className={ui.row}>
      <div className={propStyles.segments} role="group" aria-label="Kind of prop">
        {PROP_GROUPS.map(({ label, markets }) => <button key={label} type="button" aria-pressed={markets.includes(market)} onClick={() => { if (!markets.includes(market)) onMarket(markets[0]!) }}>{label}</button>)}
      </div>
      {options.length > 1 && (
        <div className={propStyles.segments} role="group" aria-label="Prop">
          {options.map((id) => <button key={id} type="button" aria-pressed={id === market} onClick={() => onMarket(id)}>{MARKETS[id].short}</button>)}
        </div>
      )}
    </div>
  )
}

function TeamName({ team, points }: { team: GameTeam; points: number | undefined }) {
  return (
    <div className={styles.team}>
      {team.logo && <img src={smallLogo(team.logo, 72)} alt="" width={72} height={72} />}
      <b>{team.shortName}</b>
      {points !== undefined && <small>{points} points expected</small>}
    </div>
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
  const groups = GROUPS.flatMap((group) => { const out = (news?.out ?? []).filter(group.matches); return out.length > 0 ? [{ ...group, out }] : [] })
  const back = (news?.back ?? []).filter(({ unit }) => unit === 'offence' || unit === 'corners')
  return (
    <section className={styles.news} aria-label={`${team.shortName}: who's missing`}>
      <h4>{team.shortName}</h4>
      {groups.length === 0 && <p className={ui.muted}>No key players missing.</p>}
      {groups.map(({ title, out, effect }) => (
        <div key={title}>
          <h5>{title}</h5>
          <ul>
            {out.map(({ id, name, position, share, work, status }) => (
              <li key={id}>
                <span><b>{name}</b> <InjuryTag status={status} /> <small>{position} · {Math.round(share * 100)}% {WORK[work]}</small></span>
                {!shortStatus(status) && <small className={styles.status}>{status}</small>}
              </li>
            ))}
          </ul>
          <p>{effect(opponent.abbreviation)}</p>
        </div>
      ))}
      {back.length > 0 && <p className={styles.back}><b className={ui.good}>Back:</b> {back.map(({ name, position }) => `${name} (${position})`).join(', ')}</p>}
    </section>
  )
}
