import { useDeferredValue, useMemo, useState, useTransition } from 'react'
import { useQueries, useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { bookLinesQuery, currentScoreboardQuery, injuriesQuery, nflQuery, weatherQuery, weekQuery } from '../api/queries.ts'
import { ConditionIcons } from '../components/Conditions.tsx'
import { GameBoard, MarketTabs, roleOf } from '../components/GameBoard.tsx'
import boardStyles from '../components/GameBoard.module.css'
import { HeatGrid, HeatLegend } from '../components/HeatGrid.tsx'
import { PlayerDialog } from '../components/PlayerDialog.tsx'
import propStyles from '../components/props.module.css'
import { Slip } from '../components/Slip.tsx'
import { SuggestPanel } from '../components/SuggestPanel.tsx'
import { propsForGame, type Prop } from '../lib/model/candidates.ts'
import { recordFrom } from '../lib/model/groupRecord.ts'
import { MARKET_IDS, MARKETS, type MarketId } from '../lib/model/markets.ts'
import type { Style } from '../lib/model/suggest.ts'
import { pickerForWeek } from '../lib/rotation.ts'
import { useAppData } from '../state/data.ts'
import { useBoxed, useSlip } from '../state/slip.ts'
import type { CalendarWeek, Game, KickoffWeather, WeekRef } from '../types.ts'
import { WeekTicket, weekStatus } from '../components/SeasonWeeks.tsx'
import { ticketWeeks, type TicketWeek } from '../lib/season.ts'
import styles from './WeekPage.module.css'
import ui from '../ui.module.css'

const sameWeek = (first: WeekRef, second: WeekRef) =>
  first.season === second.season &&
  first.seasonType === second.seasonType &&
  first.week === second.week

export function WeekPage() {
  const { data: scoreboard, dataUpdatedAt } = useSuspenseQuery(currentScoreboardQuery)
  const { calendar, current } = scoreboard
  const [selected, setSelected] = useState<WeekRef>(current)
  const [isChanging, startTransition] = useTransition()
  const label = calendar.find((entry) => sameWeek(entry, selected))?.label ?? `Week ${selected.week}`
  // ESPN's default scoreboard is already this week's games, unless it is showing preseason.
  const isDefault =
    sameWeek(selected, current) && scoreboard.games.some((game) => sameWeek(game, current))
  const initial = isDefault ? { games: scoreboard.games, updatedAt: dataUpdatedAt } : undefined
  const { data: games } = useSuspenseQuery(weekQuery(selected, initial))

  const { tickets } = useAppData()
  const ticketsByWeek = useMemo(() => new Map(ticketWeeks(tickets, current, dataUpdatedAt).map((entry) => [entry.week, entry])), [tickets, current, dataUpdatedAt])

  return (
    <div className={styles.layout}>
      <div className={ui.stack}>
        <WeekPicker
          ticketsByWeek={ticketsByWeek}
          calendar={calendar}
          current={current}
          selected={selected}
          // The old week stays on screen, dimmed, until the new one has loaded.
          onSelect={(week) => startTransition(() => setSelected(week))}
        />
        <WeekGames
          key={`${selected.season}-${selected.seasonType}-${selected.week}`}
          selected={selected}
          label={label}
          games={games}
          ticketWeek={selected.seasonType === 2 ? ticketsByWeek.get(selected.week) : undefined}
          isChanging={isChanging}
        />
      </div>
      <Slip games={games} />
    </div>
  )
}

interface WeekPickerProps {
  ticketsByWeek: Map<number, TicketWeek>
  calendar: CalendarWeek[]
  current: WeekRef
  selected: WeekRef
  onSelect: (week: WeekRef) => void
}

function WeekPicker({ ticketsByWeek, calendar, current, selected, onSelect }: WeekPickerProps) {
  const data = useAppData()
  return (
    <div className={styles.weeks} role="group" aria-label={`Weeks of the ${selected.season} season`}>
      {calendar.map((entry) => {
        const isSelected = sameWeek(entry, selected)
        const placed = entry.seasonType === 2 ? ticketsByWeek.get(entry.week) : undefined
        const picker = pickerForWeek(data, entry.season, entry.seasonType, entry.week)
        return (
          <button
            key={`${entry.seasonType}-${entry.week}`}
            type="button"
            className={styles.week}
            aria-pressed={isSelected}
            ref={isSelected ? centreInStrip : undefined}
            onClick={() =>
              onSelect({ season: entry.season, seasonType: entry.seasonType, week: entry.week })
            }
          >
            <span>{entry.label}</span>
            <small>{sameWeek(entry, current) ? `Now · ${picker ?? 'open'}` : (picker ?? 'Open')}</small>
            {placed && <small data-status={placed.status}>{weekStatus(placed)}</small>}
          </button>
        )
      })}
    </div>
  )
}

function centreInStrip(button: HTMLButtonElement | null) {
  const strip = button?.parentElement
  if (button && strip) {
    strip.scrollLeft = button.offsetLeft - strip.offsetLeft - (strip.clientWidth - button.offsetWidth) / 2
  }
}

interface WeekGamesProps {
  selected: WeekRef
  label: string
  games: Game[]
  ticketWeek: TicketWeek | undefined
  isChanging: boolean
}

type OpenProp = { prop: Prop; line: number }

function WeekGames({ selected, label, games, ticketWeek, isChanging }: WeekGamesProps) {
  const [style, setStyle] = useState<Style>('balanced')
  const [markets, setMarkets] = useState<ReadonlySet<MarketId>>(new Set(MARKET_IDS))
  const [open, setOpen] = useState<OpenProp | null>(null)
  const [gameId, setGameId] = useState<string | null>(null)
  const [market, setMarket] = useState<MarketId>('recYds')
  const data = useAppData()
  const upcoming = useMemo(() => games.filter((game) => game.state === 'pre'), [games])
  const hasUpcoming = upcoming.length > 0
  const nfl = useQuery({ ...nflQuery, enabled: hasUpcoming })
  const weather = useQuery(weatherQuery(games))
  const lines = useQueries({
    queries: upcoming.map(bookLinesQuery),
    combine: (results) => ({
      byGame: results.map((result) => result.data),
      isLoading: results.some((result) => result.isLoading),
      missing: results.filter((result) => !result.isLoading && Object.keys(result.data ?? {}).length === 0).length,
    }),
  })
  // The injury feed is the largest download, so it waits until there is something to annotate.
  const injuries = useQuery({ ...injuriesQuery, enabled: hasUpcoming && nfl.isSuccess })

  const record = useMemo(() => recordFrom(data.tickets), [data.tickets])
  const propsByGame = useMemo(
    () => new Map(nfl.data && upcoming.map((game, index) => [
      game.id,
      propsForGame({
        game, data: nfl.data, bookLines: lines.byGame[index], weather: weather.data?.[game.id] ?? null,
        injuries: injuries.data, algorithm: data.algorithm, record,
      }),
    ])),
    [nfl.data, upcoming, lines.byGame, weather.data, injuries.data, data.algorithm, record],
  )
  const allProps = useMemo(() => [...propsByGame.values()], [propsByGame])
  const picker = pickerForWeek(data, selected.season, selected.seasonType, selected.week)
  const game = games.find(({ id }) => id === gameId)
  const openProp = (prop: Prop, line: number) => setOpen({ prop, line })
  const isStale = nfl.data && selected.seasonType === 2 && nfl.data.season === selected.season && nfl.data.throughWeek < selected.week - 1

  return (
    <section className={ui.stack} aria-label={label}>
      <div className={ui.between}>
        <div>
          <h2>{label}</h2>
          <p className={ui.muted}>{picker ? ticketWeek && ticketWeek.status !== 'due' ? `${picker} was down to place the bet.` : `${picker} places the bet this week.` : 'Nobody is down to place the bet this week.'}</p>
        </div>
        <span role="status" className={ui.muted}>
          {isChanging ? 'Loading week…' : lines.isLoading ? 'Loading sportsbook lines…' : ''}
        </span>
      </div>
      {nfl.isError && <p role="alert" className={ui.bad}>Player history couldn't be loaded, so there are no picks. Reload to try again.</p>}
      {isStale && <p className={ui.warn}>Player history stops at week {nfl.data.throughWeek}, so recent games are missing. Run <code>npm run data</code> to update it.</p>}
      {hasUpcoming && injuries.isError && <p className={ui.warn}>Injury reports are unavailable, so check that players are active.</p>}
      {hasUpcoming && !lines.isLoading && lines.missing > 0 && (
        <p className={ui.muted}>No sportsbook lines yet for {lines.missing} of {upcoming.length} games. Those estimates use player history only.</p>
      )}
      {games.length === 0 && <p>No games are scheduled for this week yet.</p>}
      {ticketWeek && ticketWeek.status !== 'due' && (
        <section className={`${ui.card} ${ui.tight}`}>
          <h3>How our ticket did</h3>
          <WeekTicket entry={ticketWeek} />
        </section>
      )}
      {games.length > 0 && <GameStrip games={games} chosen={gameId} onChoose={setGameId} weather={weather.data} />}
      <div className={`${ui.stack} ${isChanging ? styles.stale : ''}`}>
        {game ? (
          <GameBoard
            key={game.id} game={game} props={propsByGame.get(game.id) ?? []} isLoading={nfl.isPending}
            weather={weather.data?.[game.id]} weatherLoading={weather.isLoading} market={market} onMarket={setMarket} onOpen={openProp}
          />
        ) : hasUpcoming && nfl.isSuccess && (
          <>
            <PlayerSearch props={allProps} onOpen={openProp} />
            <Hottest props={allProps} market={market} onMarket={setMarket} onOpen={openProp} />
            <SuggestPanel games={allProps} style={style} onStyle={setStyle} markets={markets} onMarkets={setMarkets} onOpen={openProp} />
          </>
        )}
      </div>
      {open && (
        <PlayerDialog key={open.prop.key} props={propsByGame.get(open.prop.game.id) ?? []} initial={open} onClose={() => setOpen(null)} />
      )}
    </section>
  )
}

const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })

/** Every game at a glance, so the call can go through them one by one. */
function GameStrip({ games, chosen, onChoose, weather }: { games: Game[]; chosen: string | null; onChoose: (gameId: string | null) => void; weather: Record<string, KickoffWeather> | undefined }) {
  const boxed = useBoxed()
  const slip = useSlip()
  const stateOf = (game: Game) => (slip.some((leg) => leg.eventId === game.id) ? 'picked' : boxed.includes(game.id) ? 'boxed' : 'open')
  return (
    <div className={boardStyles.strip} role="group" aria-label="Games">
      <button type="button" className={boardStyles.chip} aria-pressed={chosen === null} onClick={() => onChoose(null)}><b>All games</b><small>Hottest picks</small></button>
      {games.map((game) => {
        const state = stateOf(game)
        return (
          <button key={game.id} type="button" className={boardStyles.chip} data-state={state} aria-pressed={chosen === game.id} onClick={() => onChoose(game.id)}>
            <b>{game.away.abbreviation} at {game.home.abbreviation}</b>
            <small>{game.state === 'pre' ? dayFormat.format(new Date(game.kickoff)) : game.statusText}</small>
            {game.state === 'pre' && <small><ConditionIcons game={game} weather={weather?.[game.id]} /> {state === 'open' ? '' : state === 'picked' ? 'Picked' : 'Boxed'}</small>}
          </button>
        )
      })}
    </div>
  )
}

function Hottest({ props, market, onMarket, onOpen }: { props: Prop[][]; market: MarketId; onMarket: (market: MarketId) => void; onOpen: (prop: Prop, line: number) => void }) {
  const [count, setCount] = useState(12)
  const rows = props.flat().filter((prop) => prop.market === market).sort((first, second) => second.mean - first.mean)
  return (
    <section className={`${ui.card} ${ui.tight}`}>
      <h3>Hottest players this week</h3>
      <p className={ui.muted}>Percent chance of reaching each line. Hover a square for the reasons, choose it to add it to the ticket, or choose a name for their full map.</p>
      <MarketTabs market={market} onMarket={onMarket} />
      {rows.length === 0 ? <p>Nobody projects high enough for this prop.</p> : (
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
          <div className={ui.row}>{matches.map((prop) => <button key={prop.player.id} type="button" className={propStyles.chip} onClick={() => onOpen(prop, MARKETS[prop.market].columns[0]!)}>{prop.player.name} · {prop.player.team}</button>)}</div>
        </>
      )}
    </div>
  )
}
