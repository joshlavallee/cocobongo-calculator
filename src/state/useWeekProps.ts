import { useMemo } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { bookLinesQuery, injuriesQuery, nflQuery, savedLinesQuery, weatherQuery } from '../api/queries.ts'
import type { BookLines } from '../api/espn.ts'
import { propsForGame, type Prop } from '../lib/model/candidates.ts'
import { recordFrom } from '../lib/model/groupRecord.ts'
import { DEFAULT_ALGORITHM } from '../lib/validate.ts'
import type { Algorithm, Game } from '../types.ts'
import { useAlgorithm } from './algorithm.ts'
import { useGroupTickets } from './tickets.ts'

const isUsual = (algorithm: Algorithm) => (Object.keys(DEFAULT_ALGORITHM) as (keyof Algorithm)[]).every((part) => algorithm[part] === DEFAULT_ALGORITHM[part])

/**
 * Everything the week's games need: downloads, every prop, and what the bot picks from.
 * Lines come from the morning's file. `openedIds` are the games someone is looking at, which get the latest.
 */
export function useWeekProps(games: Game[], openedIds: (string | undefined)[]) {
  const { tickets } = useGroupTickets()
  const algorithm = useAlgorithm()
  const upcoming = useMemo(() => games.filter((game) => game.state === 'pre'), [games])
  const hasUpcoming = upcoming.length > 0
  const nfl = useQuery({ ...nflQuery, enabled: hasUpcoming })
  const weather = useQuery(weatherQuery(games))
  const { data: savedLines, isLoading: isLoadingSaved } = useQuery({ ...savedLinesQuery, enabled: hasUpcoming })
  const isSaved = (game: Game) => savedLines?.games[game.id] !== undefined
  const live = useQueries({
    queries: upcoming.map((game) => ({ ...bookLinesQuery(game), enabled: savedLines !== undefined && (!isSaved(game) || openedIds.includes(game.id)) })),
    combine: (results) => ({ byGame: results.map(({ data }) => data), loading: results.map(({ isLoading }) => isLoading) }),
  })
  const isLoadingLines = isLoadingSaved || upcoming.some((game, index) => live.loading[index] && !isSaved(game))
  const latestLines = useMemo(() => upcoming.map((game, index) => live.byGame[index] ?? savedLines?.games[game.id]), [upcoming, live.byGame, savedLines])
  const lines = {
    isLoading: isLoadingLines,
    missing: latestLines.filter((own) => Object.keys(own ?? {}).length === 0).length,
    /** When the morning's lines were saved, if any game still uses them. */
    savedAt: upcoming.some((game, index) => isSaved(game) && !live.byGame[index]) ? savedLines!.updatedAt : null,
  }
  // The injury feed is the largest download, so it waits until there is something to annotate.
  const injuries = useQuery({ ...injuriesQuery, enabled: hasUpcoming && nfl.isSuccess })

  const record = useMemo(() => recordFrom(tickets), [tickets])
  const propsWith = useMemo(() => (chosen: Algorithm, bookLines: (BookLines | undefined)[]) => new Map<string, Prop[]>(nfl.data && upcoming.map((game, index) => [
    game.id,
    propsForGame({
      game, data: nfl.data, bookLines: bookLines[index], weather: weather.data?.[game.id] ?? null,
      injuries: injuries.data, algorithm: chosen, record,
    }),
  ])), [nfl.data, upcoming, weather.data, injuries.data, record])
  const propsByGame = useMemo(() => propsWith(algorithm, latestLines), [propsWith, algorithm, latestLines])

  // The bot waits for lines and injuries, so its picks don't change in front of people.
  const isBotReady = nfl.isSuccess && !lines.isLoading && !injuries.isLoading && !weather.isLoading
  // Everyone sees the same bot, whatever their own sliders say and whichever games they have opened.
  const botProps = useMemo(() => {
    if (!isBotReady) return null
    const botLines = upcoming.map((game, index) => savedLines?.games[game.id] ?? live.byGame[index])
    const isSame = isUsual(algorithm) && botLines.every((own, index) => own === latestLines[index])
    return [...(isSame ? propsByGame : propsWith(DEFAULT_ALGORITHM, botLines)).values()]
  }, [isBotReady, algorithm, upcoming, savedLines, live.byGame, latestLines, propsByGame, propsWith])
  return { upcoming, hasUpcoming, nfl, weather, lines, injuries, propsByGame, botProps }
}
export type WeekProps = ReturnType<typeof useWeekProps>
