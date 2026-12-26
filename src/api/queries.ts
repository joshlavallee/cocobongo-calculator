import { queryOptions } from '@tanstack/react-query'
import type { Game, WeekRef } from '../types.ts'
import { unpackBums, type BumFile } from '../lib/bums.ts'
import { unpackNfl, type NflFile } from '../lib/model/nflFile.ts'
import { eventsToGrade, gradeTicket } from '../lib/tickets.ts'
import { botTickets, groupTickets } from '../state/groupTickets.ts'
import {
  fetchBookLines,
  fetchCurrentScoreboard,
  fetchGameResult,
  fetchInjuries,
  fetchMeetings,
  fetchWeek,
} from './espn.ts'
import { savedWeek, isFinished, type ScoresFile } from '../lib/scoresFile.ts'
import { fetchJson } from './http.ts'
import { fetchWeekWeather, needsForecast } from './weather.ts'

const MINUTE = 60_000

export const currentScoreboardQuery = queryOptions({
  queryKey: ['scoreboard'],
  queryFn: ({ signal }) => fetchCurrentScoreboard(signal),
  staleTime: 5 * MINUTE,
})

const isLive = (games: Game[] | undefined) =>
  games?.some((game) => !game.completed && Date.parse(game.kickoff) < Date.now()) === true

export const weekQuery = (ref: WeekRef, initial?: { games: Game[]; updatedAt: number }) =>
  queryOptions({
    queryKey: ['week', ref.season, ref.seasonType, ref.week],
    queryFn: ({ signal }) => fetchWeek(ref, signal),
    initialData: initial?.games,
    initialDataUpdatedAt: initial?.updatedAt,
    // Final scores don't change.
    staleTime: ({ state }) => (state.data?.length && state.data.every(({ completed }) => completed) ? Infinity : 5 * MINUTE),
    refetchInterval: ({ state }) => (isLive(state.data) ? MINUTE : false),
  })

const scoresQuery = queryOptions({
  queryKey: ['scores'],
  queryFn: async () => (await fetchJson(`${import.meta.env.BASE_URL}data/scores.json`)) as ScoresFile,
  staleTime: 60 * MINUTE,
  gcTime: Infinity,
})

/** A week on Past Tickets. Finished ones come with the site, and only the rest are asked of ESPN. */
export const pastWeekQuery = (ref: WeekRef) =>
  queryOptions({
    queryKey: ['past-week', ref.season, ref.seasonType, ref.week],
    queryFn: async ({ signal, client }) => savedWeek(await client.fetchQuery(scoresQuery).catch(() => null), ref) ?? fetchWeek(ref, signal),
    staleTime: ({ state }) => (state.data && isFinished(state.data) ? Infinity : 5 * MINUTE),
    refetchInterval: ({ state }) => (isLive(state.data) ? MINUTE : false),
  })

export const nflQuery = queryOptions({
  queryKey: ['nfl'],
  queryFn: async ({ signal }) => unpackNfl((await fetchJson(`${import.meta.env.BASE_URL}data/nfl.json`, signal)) as NflFile),
  staleTime: 60 * MINUTE,
  gcTime: Infinity,
})

/** Every wasted chance this season, for the bum labels. */
export const bumsQuery = queryOptions({
  queryKey: ['bums'],
  queryFn: async ({ signal }) => unpackBums((await fetchJson(`${import.meta.env.BASE_URL}data/bums.json`, signal)) as BumFile),
  staleTime: 60 * MINUTE,
  gcTime: Infinity,
})

export const injuriesQuery = queryOptions({
  queryKey: ['injuries'],
  queryFn: ({ signal }) => fetchInjuries(signal),
  staleTime: 30 * MINUTE,
})

export const bookLinesQuery = (game: Game) =>
  queryOptions({
    queryKey: ['book-lines', game.id],
    queryFn: ({ signal }) => fetchBookLines(game.id, signal),
    enabled: game.state === 'pre',
    staleTime: 15 * MINUTE,
    retry: false,
  })

export const weatherQuery = (games: Game[]) => {
  const outdoor = games.filter((game) => needsForecast(game, Date.now()))
  return queryOptions({
    queryKey: ['weather', outdoor.map((game) => `${game.id}@${game.kickoff}`)],
    queryFn: ({ signal }) => fetchWeekWeather(outdoor, signal),
    enabled: outdoor.length > 0,
    staleTime: 30 * MINUTE,
  })
}

export const gameResultQuery = (eventId: string, completed: boolean) =>
  queryOptions({
    queryKey: ['result', eventId],
    queryFn: ({ signal }) => fetchGameResult(eventId, signal),
    staleTime: completed ? Infinity : MINUTE,
  })

export const headToHeadQuery = ({ home, away, season, kickoff }: Game) =>
  queryOptions({
    queryKey: ['head-to-head', home.id, away.id, kickoff],
    queryFn: async ({ signal, client }) => {
      const meetings = await fetchMeetings(home.id, away.id, season, kickoff, signal)
      const results = await Promise.all(
        meetings.map((meeting) => client.fetchQuery(gameResultQuery(meeting.eventId, true))),
      )
      const totals = new Map<string, { id: string; name: string; touchdowns: number }>()
      for (const result of results) {
        for (const [playerId, touchdowns] of Object.entries(result.touchdownsByPlayerId)) {
          const name = result.playerNames[playerId] ?? 'Unknown player'
          const previous = totals.get(playerId)?.touchdowns ?? 0
          totals.set(playerId, { id: playerId, name, touchdowns: previous + touchdowns })
        }
      }
      return {
        dates: meetings.map((meeting) => meeting.date),
        scorers: [...totals.values()].sort((first, second) => second.touchdowns - first.touchdowns),
      }
    },
    staleTime: Infinity,
  })

/** Fetches finished games for unsettled legs, updates the tickets on screen, and reports when it ran. */
export const gradingQuery = (eventIds: string[]) =>
  queryOptions({
    queryKey: ['grading', eventIds],
    queryFn: async ({ signal }) => {
      const checks = await Promise.allSettled(
        eventIds.map((eventId) => fetchGameResult(eventId, signal)),
      )
      const games = checks.flatMap((check) => (check.status === 'fulfilled' ? check.value : []))
      if (games.some((game) => game.completed)) {
        for (const store of [groupTickets, botTickets]) store.update((tickets) => tickets.map((ticket) => gradeTicket(ticket, games)))
      }
      const failed = checks.length - games.length
      if (failed === checks.length) throw new Error("Couldn't check any scores.")
      return { failed, live: games.filter(({ state }) => state === 'in') }
    },
    enabled: eventIds.length > 0,
    refetchInterval: MINUTE,
    staleTime: MINUTE / 2,
  })

export { eventsToGrade }
