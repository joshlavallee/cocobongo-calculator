import { queryOptions } from '@tanstack/react-query'
import type { Game, GameResult, Ticket, WeekRef } from '../types.ts'
import { latestCheck, parseCheck } from '../lib/checks.ts'
import { unpackBums, type BumFile } from '../lib/bums.ts'
import { parseSwings } from '../lib/swings.ts'
import { NFL_FORMAT, unpackNfl, type NflFile, type OlderFile } from '../lib/model/nflFile.ts'
import { eventsToGrade, eventsToReview, gamesInPlay, gradeTicket, settleByRoster } from '../lib/tickets.ts'
import { botStyleTickets, botTickets, groupTickets, personalTickets } from '../state/groupTickets.ts'
import {
  fetchBookLines,
  fetchCurrentScoreboard,
  fetchGameResult,
  fetchInactives,
  fetchInjuries,
  fetchMeetings,
  fetchSchedule,
  fetchWeek,
  fetchWhoPlayed,
} from './espn.ts'
import { headToHead, savedWeek, isFinished, scoringFileName, type ScoresFile, type ScoringFile } from '../lib/scoresFile.ts'
import { LINES_LAST, type LinesFile } from '../lib/linesFile.ts'
import { fetchJson } from './http.ts'
import { fetchWeekWeather, needsForecast } from './weather.ts'

const MINUTE = 60_000
/** How often games being played are checked. Each check loads every such game, so much faster would burn through phone data. */
const LIVE = MINUTE / 2

/** Checks that found nothing don't publish the site, so the bot notes those on a branch of their own. */
const CHECK_NOTES = 'https://raw.githubusercontent.com/joshlavallee/cocobongo-calculator/bot-status/check.json'

export const checkQuery = queryOptions({
  queryKey: ['check'],
  queryFn: async ({ signal }) => latestCheck(await Promise.all(
    [`${import.meta.env.BASE_URL}data/check.json`, CHECK_NOTES].map((url) => fetchJson(`${url}?at=${Math.floor(Date.now() / MINUTE)}`, signal).then(parseCheck, () => null)),
  )),
  refetchInterval: MINUTE,
  staleTime: MINUTE / 2,
})

/** Looks for newly added tickets every minute, and when someone comes back to the page. */
export const newTicketsQuery = queryOptions({
  queryKey: ['new-tickets'],
  queryFn: async () => {
    await Promise.all([groupTickets, botTickets, botStyleTickets, personalTickets].map((store) => store.refresh()))
    return Date.now()
  },
  // The files were just loaded with the page.
  initialData: () => Date.now(),
  refetchInterval: MINUTE,
  staleTime: MINUTE / 2,
  refetchOnWindowFocus: true,
})

export const currentScoreboardQuery = queryOptions({
  queryKey: ['scoreboard'],
  queryFn: ({ signal }) => fetchCurrentScoreboard(signal),
  staleTime: 5 * MINUTE,
  // A page left open has to notice when the week changes.
  refetchInterval: 5 * MINUTE,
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
    // Slower before kickoff, so a page left open still notices when a game starts.
    refetchInterval: ({ state }) => (isLive(state.data) ? LIVE : state.data?.some(({ state: progress }) => progress === 'pre') ? 5 * MINUTE : false),
  })

const scoresQuery = queryOptions({
  queryKey: ['scores'],
  queryFn: async () => (await fetchJson(`${import.meta.env.BASE_URL}data/scores.json`)) as ScoresFile,
  staleTime: 60 * MINUTE,
  gcTime: Infinity,
})

/** A week on Our Tickets. Finished ones come with the site, and only the rest are asked of ESPN. */
export const pastWeekQuery = (ref: WeekRef) =>
  queryOptions({
    queryKey: ['past-week', ref.season, ref.seasonType, ref.week],
    queryFn: async ({ signal, client }) => savedWeek(await client.fetchQuery(scoresQuery).catch(() => null), ref) ?? fetchWeek(ref, signal),
    staleTime: ({ state }) => (state.data && isFinished(state.data) ? Infinity : 5 * MINUTE),
    refetchInterval: ({ state }) => (isLive(state.data) ? LIVE : false),
  })

export const nflQuery = queryOptions({
  queryKey: ['nfl'],
  queryFn: async ({ signal }) => unpackNfl((await fetchJson(`${import.meta.env.BASE_URL}data/nfl.json?format=${NFL_FORMAT}`, signal)) as NflFile),
  staleTime: 60 * MINUTE,
  gcTime: Infinity,
})

/** Games before each player's newest 34, for the pages that look back that far. */
export const olderQuery = queryOptions({
  queryKey: ['nfl-older'],
  queryFn: async ({ signal }) => (await fetchJson(`${import.meta.env.BASE_URL}data/nfl-older.json?format=${NFL_FORMAT}`, signal)) as OlderFile,
  staleTime: 60 * MINUTE,
  gcTime: Infinity,
})

/** How each ticket's chance has moved. The watcher saves it every couple of minutes while games are on. */
export const swingsQuery = queryOptions({
  queryKey: ['swings'],
  queryFn: async ({ signal }) => parseSwings(await fetchJson(`https://raw.githubusercontent.com/joshlavallee/cocobongo-calculator/bot-status/swings.json?at=${Math.floor(Date.now() / (2 * MINUTE))}`, signal).catch(() => null)),
  refetchInterval: 2 * MINUTE,
  staleTime: MINUTE,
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

/** Every game's lines from the morning's publish, in one small file. Null when it is missing or old. */
export const savedLinesQuery = queryOptions({
  queryKey: ['saved-lines'],
  queryFn: async () => {
    const file = (await fetchJson(`${import.meta.env.BASE_URL}data/lines.json`).catch(() => null)) as LinesFile | null
    return file && Date.now() - Date.parse(file.updatedAt) < LINES_LAST ? file : null
  },
  staleTime: 15 * MINUTE,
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

const gameResultQuery = (eventId: string, completed: boolean) =>
  queryOptions({
    queryKey: ['result', eventId],
    queryFn: ({ signal }) => fetchGameResult(eventId, signal),
    staleTime: completed ? Infinity : MINUTE,
  })

/** Null for a week that isn't saved yet, which is then asked of ESPN. */
const savedScoringQuery = (ref: WeekRef) =>
  queryOptions({
    queryKey: ['scoring', ref.season, ref.seasonType, ref.week],
    queryFn: async () => (await fetchJson(`${import.meta.env.BASE_URL}data/scoring/${scoringFileName(ref)}`).catch(() => null)) as ScoringFile | null,
    staleTime: 60 * MINUTE,
  })

/** Every score in a game that has started. */
export const scoringQuery = (game: Game) =>
  queryOptions({
    queryKey: ['scoring-of', game.id, game.completed],
    queryFn: async ({ client }): Promise<Pick<GameResult, 'completed' | 'statusText' | 'scoring'>> => {
      const saved = game.completed ? (await client.fetchQuery(savedScoringQuery(game)))?.[game.id] : undefined
      return saved ? { completed: true, statusText: game.statusText, scoring: saved.scoring } : client.fetchQuery(gameResultQuery(game.id, game.completed))
    },
    staleTime: game.completed ? Infinity : MINUTE,
  })

export const headToHeadQuery = (game: Game) =>
  queryOptions({
    queryKey: ['head-to-head', game.home.id, game.away.id, game.kickoff],
    queryFn: async ({ signal, client }) => {
      const saved = game.completed ? (await client.fetchQuery(savedScoringQuery(game)))?.[game.id] : undefined
      if (saved) return saved.meetings
      const meetings = await fetchMeetings(game, (teamId, year) => fetchSchedule(teamId, year, signal))
      return headToHead(meetings.map(({ date }) => date), await Promise.all(meetings.map(({ eventId }) => client.fetchQuery(gameResultQuery(eventId, true)))))
    },
    staleTime: Infinity,
  })

/** Everyone ruled out of these games. Asked again every few minutes, because the lists come in one team at a time. */
export const inactivesQuery = (eventIds: string[]) =>
  queryOptions({
    queryKey: ['inactives', eventIds],
    queryFn: async ({ signal }) => {
      const lists = await Promise.allSettled(eventIds.map((eventId) => fetchInactives(eventId, signal)))
      return new Set(lists.flatMap((list) => (list.status === 'fulfilled' ? [...list.value] : [])))
    },
    enabled: eventIds.length > 0,
    refetchInterval: 5 * MINUTE,
    staleTime: 5 * MINUTE,
  })

/** Fetches finished games for unsettled legs, updates the tickets on screen, and reports when it ran. */
export const gradingQuery = (eventIds: string[]) =>
  queryOptions({
    queryKey: ['grading', eventIds],
    queryFn: async ({ signal, client, queryKey }): Promise<{ failed: number; live: GameResult[] }> => {
      const checks = await Promise.allSettled(
        eventIds.map((eventId) => fetchGameResult(eventId, signal)),
      )
      const games = checks.flatMap((check) => (check.status === 'fulfilled' ? check.value : []))
      if (games.some((game) => game.completed)) {
        const stores = [groupTickets, botTickets, botStyleTickets, personalTickets]
        const graded = stores.flatMap((store) => (store.getSnapshot().tickets as Ticket[]).map((ticket) => gradeTicket(ticket, games)))
        const unsure = eventsToReview(graded).filter((eventId) => eventIds.includes(eventId))
        const rosters = await Promise.allSettled(unsure.map(async (eventId) => [eventId, await fetchWhoPlayed(eventId, signal)] as const))
        const playedIn = new Map(rosters.flatMap((roster) => (roster.status === 'fulfilled' ? [roster.value] : [])))
        // All in one go: saving results changes which games are left, which stops this check.
        for (const store of stores) store.update((ticket) => settleByRoster(gradeTicket(ticket, games), playedIn))
      }
      const failed = checks.length - games.length
      if (failed === checks.length) throw new Error("Couldn't check any scores.")
      return { failed, live: gamesInPlay(games, client.getQueryData<{ live: GameResult[] }>(queryKey)?.live ?? []) }
    },
    enabled: eventIds.length > 0,
    refetchInterval: LIVE,
    staleTime: LIVE / 2,
  })

export { eventsToGrade }
