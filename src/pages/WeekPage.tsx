import { useDeferredValue, useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { useSuspenseQuery } from '@tanstack/react-query'
import { currentScoreboardQuery, weekQuery } from '../api/queries.ts'
import { BumTag } from '../components/Bums.tsx'
import { ChartTitle } from '../components/ChartTitle.tsx'
import { ConditionIcons } from '../components/Conditions.tsx'
import { GameBoard, MarketTabs, roleOf } from '../components/GameBoard.tsx'
import boardStyles from '../components/GameBoard.module.css'
import { GameStrip } from '../components/GameStrip.tsx'
import { HeatGrid, HeatLegend } from '../components/HeatGrid.tsx'
import { PlayerDialog } from '../components/PlayerDialog.tsx'
import propStyles from '../components/props.module.css'
import { Sweating } from '../components/Sweating.tsx'
import { SuggestPanel } from '../components/SuggestPanel.tsx'
import type { Prop } from '../lib/model/candidates.ts'
import { MARKET_IDS, MARKETS, type MarketId } from '../lib/model/markets.ts'
import type { Style } from '../lib/model/suggest.ts'
import { BotTicket } from '../components/BotTicket.tsx'
import { useBums } from '../state/bums.tsx'
import { useIsPhone, useIsWide } from '../state/useIsWide.ts'
import { useWeekProps, type WeekProps } from '../state/useWeekProps.ts'
import type { StyleLegs } from '../lib/botHistory.ts'
import { BOT_STYLE_IDS } from '../lib/model/bot.ts'
import { isSharedWeek, placerFor } from '../lib/schedule.ts'
import { useBotWeek, useGroupTickets } from '../state/tickets.ts'
import type { Game, KickoffWeather, WeekRef } from '../types.ts'
import { WeekTicket } from '../components/SeasonWeeks.tsx'
import { matchColours } from '../components/teamColours.ts'
import { ticketWeeks, type TicketWeek } from '../lib/season.ts'
import styles from './WeekPage.module.css'
import ui from '../ui.module.css'

const sameWeek = (first: WeekRef, second: WeekRef) =>
  first.season === second.season &&
  first.seasonType === second.seasonType &&
  first.week === second.week

const hasStarted = (picks: StyleLegs) => BOT_STYLE_IDS.some((style) => picks[style].length > 0)

type OpenProp = { prop: Prop; line: number }

/** This week only. Finished weeks are on Our Tickets, and the next one takes over on Tuesday. */
export function WeekPage() {
  const { data: scoreboard, dataUpdatedAt } = useSuspenseQuery(currentScoreboardQuery)
  const { calendar, current } = scoreboard
  const label = calendar.find((entry) => sameWeek(entry, current))?.label ?? `Week ${current.week}`
  // ESPN's default scoreboard is already this week's games, unless it is showing preseason or last week.
  const initial = scoreboard.games.some((game) => sameWeek(game, current)) ? { games: scoreboard.games, updatedAt: dataUpdatedAt } : undefined
  const { data: games } = useSuspenseQuery(weekQuery(current, initial))

  const [gameId, setGameId] = useState<string | null>(null)
  const [open, setOpen] = useState<OpenProp | null>(null)
  const board = useWeekProps(games, [gameId ?? undefined, open?.prop.game.id])
  const isWide = useIsWide()
  const openProp = (prop: Prop, line: number) => setOpen({ prop, line })
  const botWeek = useBotWeek(current)
  const upcomingIds = new Set(board.upcoming.map(({ id }) => id))
  const botStarted = Object.fromEntries(BOT_STYLE_IDS.map((style) => [style, botWeek[style].filter(({ eventId }) => !upcomingIds.has(eventId ?? ''))])) as unknown as StyleLegs
  const hasSide = isWide && (board.hasUpcoming || hasStarted(botStarted))
  const { tickets } = useGroupTickets()
  const ticketWeek = useMemo(
    () => ticketWeeks(tickets, current, dataUpdatedAt).find((entry) => sameWeek(entry, current)),
    [tickets, current, dataUpdatedAt],
  )

  return (
    <div className={styles.layout} data-side={hasSide}>
      <WeekGames
        key={`${current.season}-${current.seasonType}-${current.week}`}
        current={current} label={label} games={games} ticketWeek={ticketWeek} board={board} botStarted={botStarted} gameId={gameId} onGame={setGameId} onOpen={openProp}
      />
      {hasSide && <div className={styles.side}><BotTicket props={board.botProps} games={board.upcoming.length} started={botStarted} weekGames={games} startsOpen onOpen={openProp} /></div>}
      {open && (
        <PlayerDialog key={open.prop.key} props={board.propsByGame.get(open.prop.game.id) ?? []} others={[...board.propsByGame.values()].flat()} initial={open} onClose={() => setOpen(null)} />
      )}
    </div>
  )
}

interface WeekGamesProps {
  current: WeekRef
  label: string
  games: Game[]
  ticketWeek: TicketWeek | undefined
  board: WeekProps
  botStarted: StyleLegs
  gameId: string | null
  onGame: (gameId: string | null) => void
  onOpen: (prop: Prop, line: number) => void
}

function WeekGames({ current, label, games, ticketWeek, board, botStarted, gameId, onGame, onOpen }: WeekGamesProps) {
  const [style, setStyle] = useState<Style>('balanced')
  const [markets, setMarkets] = useState<ReadonlySet<MarketId>>(new Set(MARKET_IDS))
  const [hidden, setHidden] = useState<ReadonlySet<Hidden>>(new Set())
  const [market, setMarket] = useState<MarketId>('td')
  const { upcoming, hasUpcoming, nfl, weather, lines, injuries, propsByGame, botProps } = board
  const isWide = useIsWide()
  const isPhone = useIsPhone()
  const bums = useBums()
  const allProps = useMemo(() => [...propsByGame.values()], [propsByGame])
  // Only hides them. They still take their share of the work, so everyone else's chances stay the same.
  const isShown = (prop: Prop) => {
    const status = bums?.byId.get(prop.player.id)?.status
    return !(status === 'bum' && hidden.has('bum')) && !(status === 'banned' && hidden.has('banned')) && !(prop.injury && hidden.has('injured'))
  }
  const shownProps = hidden.size === 0 ? allProps : allProps.map((props) => props.filter(isShown))
  const picker = placerFor(current.season, current.seasonType, current.week)
  // Between Sunday's kickoffs and Tuesday, this week's ticket is either in or missing.
  const isPlaced = ticketWeek !== undefined && ticketWeek.tickets.length > 0
  const placing = picker
    ? `${picker} ${isPlaced ? 'placed' : 'places'} the bet this week.`
    : isSharedWeek(current.season, current.seasonType, current.week)
      ? `Everyone ${isPlaced ? 'placed' : 'places'} the same $5 ticket this week.`
      : null
  const game = games.find(({ id }) => id === gameId)
  const picks = <SuggestPanel games={shownProps} style={style} onStyle={setStyle} markets={markets} onMarkets={setMarkets} onOpen={onOpen} />
  const isStale = nfl.data && current.seasonType === 2 && nfl.data.season === current.season && nfl.data.throughWeek < current.week - 1

  return (
    <section className={ui.stack} aria-label={label}>
      <div className={ui.between}>
        <div>
          <h2>{label}</h2>
          {placing && <p className={ui.muted}>{placing}</p>}
        </div>
        <span role="status" className={ui.muted}>
          {lines.isLoading ? 'Loading sportsbook lines…' : lines.savedAt && `Sportsbook lines from ${dayFormat.format(new Date(lines.savedAt))}. Open a game for its latest.`}
        </span>
      </div>
      {nfl.isError && <p role="alert" className={ui.bad}>Player history couldn't be loaded, so there are no picks. Reload to try again.</p>}
      {isStale && <p className={ui.warn}>Player history stops at week {nfl.data.throughWeek}, so recent games are missing. Run <code>npm run data</code> to update it.</p>}
      {hasUpcoming && injuries.isError && <p className={ui.warn}>Injury reports are unavailable, so check that players are active.</p>}
      {hasUpcoming && !lines.isLoading && lines.missing > 0 && (
        <p className={ui.muted}>No sportsbook lines yet for {lines.missing} of {upcoming.length} games. Those estimates use player history only.</p>
      )}
      {games.length === 0 && <p>No games are scheduled for this week yet.</p>}
      <Sweating />
      {ticketWeek && ticketWeek.status !== 'due' && (
        <section className={`${ui.card} ${ui.tight}`}>
          <h3>{ticketWeek.status === 'pending' ? 'Our ticket' : 'How our ticket did'}</h3>
          <WeekTicket entry={ticketWeek} />
        </section>
      )}
      {!isWide && (hasUpcoming || hasStarted(botStarted)) && <BotTicket props={botProps} games={upcoming.length} started={botStarted} weekGames={games} startsOpen={false} onOpen={onOpen} />}
      {games.length > 0 && <WeekStrip games={games} chosen={gameId} onChoose={onGame} weather={weather.data} />}
      {hasUpcoming && nfl.isSuccess && (!game || game.state === 'pre') && <HideFilters hidden={hidden} onHidden={setHidden} />}
      <div className={ui.stack}>
        {game ? (
          <GameBoard
            key={game.id} game={game} props={propsByGame.get(game.id) ?? []} isShown={isShown} isLoading={nfl.isPending}
            weather={weather.data?.[game.id]} weatherLoading={weather.isLoading} market={market} onMarket={setMarket} onOpen={onOpen}
          />
        ) : hasUpcoming && nfl.isSuccess && (
          <>
            <PlayerSearch props={allProps} onOpen={onOpen} />
            {/* The heat map is long on a phone, so the picks go first there. */}
            {isPhone && picks}
            <Hottest props={shownProps} market={market} onMarket={setMarket} onOpen={onOpen} />
            {!isPhone && picks}
          </>
        )}
      </div>
    </section>
  )
}

type Hidden = 'bum' | 'banned' | 'injured'
const HIDE: Record<Hidden, string> = { bum: '🍑 Hide bums', banned: '🚔 Hide banned', injured: 'Hide questionable' }

function HideFilters({ hidden, onHidden }: { hidden: ReadonlySet<Hidden>; onHidden: Dispatch<SetStateAction<ReadonlySet<Hidden>>> }) {
  const toggle = (id: Hidden) => onHidden((current) => {
    const next = new Set(current)
    if (!next.delete(id)) next.add(id)
    return next
  })
  return (
    <div className={ui.row} role="group" aria-label="Players to hide">
      {(Object.keys(HIDE) as Hidden[]).map((id) => <button key={id} type="button" className={propStyles.chip} aria-pressed={hidden.has(id)} onClick={() => toggle(id)}>{HIDE[id]}</button>)}
      {hidden.size > 0 && <span className={ui.muted}>From the picks and heat maps. Nobody else's chances change, because hidden players still play. The bot ticket and search still have everyone.</span>}
    </div>
  )
}

const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })

/** Every game at a glance, so the call can go through them one by one. */
function WeekStrip({ games, chosen, onChoose, weather }: { games: Game[]; chosen: string | null; onChoose: (gameId: string | null) => void; weather: Record<string, KickoffWeather> | undefined }) {
  return (
    <GameStrip
      games={games} label="Games"
      first={<button type="button" className={propStyles.chip} aria-pressed={chosen === null} onClick={() => onChoose(null)}>All games</button>}
      renderGame={(game) => (
        <button key={game.id} type="button" className={boardStyles.chip} style={matchColours(game)} aria-pressed={chosen === game.id} onClick={() => onChoose(game.id)}>
          <b>{game.away.abbreviation} at {game.home.abbreviation}</b>
          <small>{game.state === 'pre' ? <ConditionIcons game={game} weather={weather?.[game.id]} /> : game.statusText}</small>
        </button>
      )}
    />
  )
}

function Hottest({ props, market, onMarket, onOpen }: { props: Prop[][]; market: MarketId; onMarket: (market: MarketId) => void; onOpen: (prop: Prop, line: number) => void }) {
  const [count, setCount] = useState(12)
  const rows = props.flat().filter((prop) => prop.market === market).sort((first, second) => second.mean - first.mean)
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <ChartTitle lesson="heat">Hottest players this week</ChartTitle>
      <p className={ui.muted}>Percent chance of reaching each line. Hover a square for the reasons, or choose it for the player's history.</p>
      <MarketTabs market={market} onMarket={onMarket} />
      {rows.length === 0 ? <p>Nobody to show for this prop.</p> : (
        <HeatGrid
          corner="Player" caption={`${MARKETS[market].label} across the week`} columns={MARKETS[market].columns} onOpen={onOpen}
          rows={rows.slice(0, count).map((prop) => ({ prop, label: prop.player.name, detail: `${prop.player.team} ${prop.isHome ? 'vs' : 'at'} ${prop.opponent.abbreviation} · ${roleOf(prop)}` }))}
        />
      )}
      <div className={ui.between}><HeatLegend />{rows.length > count && <button type="button" className={ui.button} onClick={() => setCount(count + 20)}>Show more</button>}</div>
    </section>
  )
}

function PlayerSearch({ props, onOpen }: { props: Prop[][]; onOpen: (prop: Prop, line: number) => void }) {
  const [searchText, setSearchText] = useState('')
  // Typing stays instant; the result list catches up.
  const wanted = useDeferredValue(searchText).trim().toLowerCase()
  const matches = wanted.length < 2 ? [] : [...new Map(props.flat()
    .filter(({ player }) => `${player.name} ${player.team} ${player.position}`.toLowerCase().includes(wanted))
    .map((prop) => [prop.player.id, prop])).values()].slice(0, 16)
  return (
    <div className={ui.tight}>
      <label className={ui.field}>
        Find a player
        <input type="search" value={searchText} placeholder="Name, team or position" onChange={(event) => setSearchText(event.target.value)} />
      </label>
      {wanted.length >= 2 && (
        <>
          <p role="status" className={ui.muted}>{matches.length === 0 ? 'No available player matches.' : `${matches.length} shown. Choose one for their heat map.`}</p>
          <div className={ui.row}>{matches.map((prop) => <button key={prop.player.id} type="button" className={propStyles.chip} onClick={() => onOpen(prop, MARKETS[prop.market].columns[0]!)}>{prop.player.name} · {prop.player.team}&nbsp;<BumTag playerId={prop.player.id} tip="inButton" /></button>)}</div>
        </>
      )}
    </div>
  )
}
