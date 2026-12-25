import { useMemo } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { bookLinesQuery, injuriesQuery, nflQuery, weatherQuery } from '../api/queries.ts'
import { botTicket } from '../lib/model/bot.ts'
import { propsForGame, type Prop } from '../lib/model/candidates.ts'
import { recordFrom } from '../lib/model/groupRecord.ts'
import { DEFAULT_ALGORITHM } from '../lib/validate.ts'
import type { Algorithm, Game } from '../types.ts'
import { useAlgorithm } from './algorithm.ts'
import { useGroupTickets } from './tickets.ts'

const isUsual = (algorithm: Algorithm) => (Object.keys(DEFAULT_ALGORITHM) as (keyof Algorithm)[]).every((part) => algorithm[part] === DEFAULT_ALGORITHM[part])

/** Everything the week's games need: downloads, every prop, and the bot's picks. */
export function useWeekProps(games: Game[]) {
  const { tickets } = useGroupTickets()
  const algorithm = useAlgorithm()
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

  const record = useMemo(() => recordFrom(tickets), [tickets])
  const propsWith = useMemo(() => (chosen: Algorithm) => new Map<string, Prop[]>(nfl.data && upcoming.map((game, index) => [
    game.id,
    propsForGame({
      game, data: nfl.data, bookLines: lines.byGame[index], weather: weather.data?.[game.id] ?? null,
      injuries: injuries.data, algorithm: chosen, record,
    }),
  ])), [nfl.data, upcoming, lines.byGame, weather.data, injuries.data, record])
  const propsByGame = useMemo(() => propsWith(algorithm), [propsWith, algorithm])

  // The bot waits for lines and injuries, so its picks don't change in front of people.
  const isBotReady = nfl.isSuccess && !lines.isLoading && !injuries.isLoading && !weather.isLoading
  const botPicks = useMemo(
    // Everyone sees the same bot, whatever their own sliders say.
    () => (isBotReady ? botTicket([...(isUsual(algorithm) ? propsByGame : propsWith(DEFAULT_ALGORITHM)).values()]) : null),
    [isBotReady, algorithm, propsByGame, propsWith],
  )
  return { upcoming, hasUpcoming, nfl, weather, lines, injuries, propsByGame, botPicks }
}
export type WeekProps = ReturnType<typeof useWeekProps>
