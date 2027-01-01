import type {
  CalendarWeek,
  Game,
  GameResult,
  GameTeam,
  InjuryReport,
  WeekRef,
} from '../types.ts'
import { emptyLine, type MarketId, type StatLine } from '../lib/model/markets.ts'
import { fetchJson, giveUpAfter } from './http.ts'

/*
 * ESPN's public but undocumented JSON. Shapes below cover only the fields used.
 * Parsing is separate from fetching so tests and the back-test can reuse it.
 */
const SITE = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl'
/** Scores are small and asked for again and again, so a slow answer isn't worth waiting for. */
const SCORES_LIMIT = 15_000
const CORE = 'https://sports.core.api.espn.com/v2/sports/football/leagues/nfl'

interface RawTeam {
  id: string
  abbreviation: string
  displayName: string
  shortDisplayName?: string
  logo?: string
  color?: string
  alternateColor?: string
}
interface RawCompetitor {
  homeAway: 'home' | 'away'
  score?: string | { displayValue?: string }
  team: RawTeam
}
interface RawOdds {
  overUnder?: number
  spread?: number
  provider?: { name?: string }
}
interface RawEvent {
  id: string
  date: string
  season: { year: number; type?: number }
  week?: { number: number }
  status: { type: { state: Game['state']; completed: boolean; shortDetail?: string; name?: string } }
  competitions: {
    venue?: { id: string; fullName: string; indoor?: boolean; address?: { city?: string } }
    competitors: RawCompetitor[]
    odds?: (RawOdds | null)[]
  }[]
}
export interface RawScoreboard {
  season?: { year: number; type: number }
  week?: { number: number }
  leagues: {
    season: { year: number }
    calendar: {
      label: string
      value: string
      entries?: { label: string; value: string; startDate: string; endDate: string }[]
    }[]
  }[]
  events: RawEvent[]
}

export interface Scoreboard {
  current: WeekRef
  calendar: CalendarWeek[]
  games: Game[]
}

function parseTeam(competitor: RawCompetitor, state: Game['state']): GameTeam {
  const { team, score } = competitor
  const points = typeof score === 'string' && score !== '' ? Number(score) : NaN
  return {
    id: team.id,
    abbreviation: team.abbreviation,
    name: team.displayName,
    shortName: team.shortDisplayName ?? team.abbreviation,
    logo: team.logo ?? null,
    colors: [team.color, team.alternateColor].filter((color) => color !== undefined && /^[0-9a-f]{6}$/i.test(color)) as string[],
    score: state === 'pre' || Number.isNaN(points) ? null : points,
  }
}

export function parseGames(events: RawEvent[]): Game[] {
  return events
    .flatMap((event): Game[] => {
      const competition = event.competitions[0]
      const home = competition?.competitors.find((competitor) => competitor.homeAway === 'home')
      const away = competition?.competitors.find((competitor) => competitor.homeAway === 'away')
      if (!competition || !home || !away) return []
      const status = event.status.type
      const odds = competition.odds?.find((entry) => entry?.overUnder != null) ?? null
      const venue = competition.venue
      return [
        {
          id: event.id,
          season: event.season.year,
          seasonType: event.season.type ?? 2,
          week: event.week?.number ?? 0,
          kickoff: event.date,
          state: status.state,
          completed: status.completed,
          statusText: status.shortDetail ?? '',
          venue: venue
            ? {
                id: venue.id,
                name: venue.fullName,
                city: venue.address?.city ?? null,
                indoor: venue.indoor === true,
              }
            : null,
          home: parseTeam(home, status.state),
          away: parseTeam(away, status.state),
          overUnder: odds?.overUnder ?? null,
          homeSpread: odds?.spread ?? null,
          oddsProvider: odds?.provider?.name ?? null,
        },
      ]
    })
    .sort((first, second) => first.kickoff.localeCompare(second.kickoff))
}

const DAY = 86_400_000

export function parseScoreboard(raw: RawScoreboard, now = Date.now()): Scoreboard {
  const league = raw.leagues[0]
  const season = league?.season.year ?? raw.season?.year ?? new Date().getFullYear()
  const calendar = (league?.calendar ?? [])
    .filter((section) => section.value === '2' || section.value === '3')
    .flatMap((section) =>
      (section.entries ?? []).map((entry) => ({
        season,
        seasonType: Number(section.value),
        week: Number(entry.value),
        label: entry.label,
        startDate: entry.startDate,
        endDate: entry.endDate,
      })),
    )
  const live = { seasonType: raw.season?.type ?? 0, week: raw.week?.number ?? 0 }
  const games = parseGames(raw.events)
  const listed =
    calendar.find((entry) => entry.seasonType === live.seasonType && entry.week === live.week) ??
    // Preseason or offseason: open on whichever week starts next, else the last one played.
    calendar.find((entry) => Date.parse(entry.endDate) > now) ??
    calendar.at(-1)
  // ESPN moves on early on Wednesday. We move on a day sooner, on Tuesday, once every game is over.
  const own = listed ? games.filter(({ seasonType, week }) => seasonType === listed.seasonType && week === listed.week) : []
  const isOver = listed !== undefined && now >= Date.parse(listed.endDate) - DAY && own.length > 0 && own.every(({ state }) => state === 'post')
  const current = (isOver && calendar[calendar.indexOf(listed) + 1]) || listed
  return {
    current: current ?? { season, seasonType: 2, week: 1 },
    calendar,
    games,
  }
}

export async function fetchCurrentScoreboard(signal?: AbortSignal): Promise<Scoreboard> {
  return parseScoreboard((await fetchJson(`${SITE}/scoreboard`, giveUpAfter(SCORES_LIMIT, signal))) as RawScoreboard)
}

export async function fetchWeek(ref: WeekRef, signal?: AbortSignal): Promise<Game[]> {
  const query = `dates=${ref.season}&seasontype=${ref.seasonType}&week=${ref.week}`
  const raw = (await fetchJson(`${SITE}/scoreboard?${query}`, giveUpAfter(SCORES_LIMIT, signal))) as RawScoreboard
  return parseGames(raw.events)
}

export interface RawInjuries {
  injuries: {
    injuries: {
      status: string
      shortComment?: string
      athlete: { id?: string; links?: { href: string }[] }
    }[]
  }[]
}

export function parseInjuries(raw: RawInjuries): InjuryReport {
  const report: InjuryReport = {}
  for (const { status, shortComment, athlete } of raw.injuries.flatMap((team) => team.injuries)) {
    // The league-wide feed leaves out athlete ids, but every profile link contains one.
    const id = athlete.id ?? /\/id\/(\d+)/.exec(athlete.links?.[0]?.href ?? '')?.[1]
    if (id) report[id] ??= { status, detail: shortComment ?? null }
  }
  return report
}

export async function fetchInjuries(signal?: AbortSignal): Promise<InjuryReport> {
  return parseInjuries((await fetchJson(`${SITE}/injuries`, signal)) as RawInjuries)
}

export interface RawSummary {
  header: { id: string; competitions: { date: string; status: { type: { completed: boolean; state?: Game['state']; shortDetail?: string } }; competitors?: { score?: string }[] }[] }
  boxscore?: {
    players?: {
      team: { id: string }
      statistics: {
        name: string
        keys: string[]
        athletes: { athlete: { id: string; displayName: string }; stats: string[] }[]
      }[]
    }[]
  }
  scoringPlays?: {
    id?: string; text: string; scoringType?: { name: string }; type?: { text: string }
    period?: { number: number }; clock?: { displayValue: string }; team?: { id: string }; awayScore?: number; homeScore?: number
  }[]
}

const TOUCHDOWN_COLUMNS: Record<string, string> = {
  rushing: 'rushingTouchdowns',
  receiving: 'receivingTouchdowns',
  kickReturns: 'kickReturnTouchdowns',
  puntReturns: 'puntReturnTouchdowns',
  defensive: 'defensiveTouchdowns',
}

const STAT_COLUMNS: Record<string, Partial<Record<keyof StatLine, string>>> = {
  passing: { py: 'passingYards', pt: 'passingTouchdowns' },
  rushing: { ra: 'rushingAttempts', ry: 'rushingYards', rt: 'rushingTouchdowns', lr: 'longRushing' },
  receiving: { rc: 'receptions', cy: 'receivingYards', ct: 'receivingTouchdowns', tg: 'receivingTargets', lc: 'longReception' },
}

export function parseGameResult(raw: RawSummary): GameResult {
  const touchdownsByPlayerId: Record<string, number> = {}
  const statsByPlayerId: Record<string, StatLine> = {}
  const playerNames: Record<string, string> = {}
  const sacksByPlayerId: Record<string, number> = {}
  const [competition] = raw.header.competitions
  const scores = (competition?.competitors ?? []).flatMap(({ score }) => (score ? Number(score) : []))
  for (const table of (raw.boxscore?.players ?? []).flatMap((team) => team.statistics)) {
    const column = table.keys.indexOf(TOUCHDOWN_COLUMNS[table.name] ?? '')
    for (const { athlete, stats } of table.athletes) {
      playerNames[athlete.id] = athlete.displayName
      const line = (statsByPlayerId[athlete.id] ??= emptyLine())
      for (const [stat, key] of Object.entries(STAT_COLUMNS[table.name] ?? {})) {
        line[stat as keyof StatLine] = Number(stats[table.keys.indexOf(key)] ?? 0) || 0
      }
      if (table.name === 'defensive') sacksByPlayerId[athlete.id] = Number(stats[table.keys.indexOf('sacks')] ?? 0) || 0
      if (table.name === 'passing') {
        const [completions = 0, attempts = 0] = (stats[table.keys.indexOf('completions/passingAttempts')] ?? '').split('/').map(Number)
        line.pc = completions || 0
        line.pa = attempts || 0
      }
      const touchdowns = Number(stats[column] ?? 0)
      if (touchdowns > 0) {
        touchdownsByPlayerId[athlete.id] = (touchdownsByPlayerId[athlete.id] ?? 0) + touchdowns
      }
    }
  }
  return {
    eventId: raw.header.id,
    completed: competition?.status.type.completed === true,
    state: competition?.status.type.state ?? 'pre',
    statusText: competition?.status.type.shortDetail ?? '',
    touchdownsByPlayerId,
    statsByPlayerId,
    sacksByPlayerId,
    totalPoints: scores.length === 2 ? scores[0]! + scores[1]! : null,
    playerNames,
    touchdownDescriptions: (raw.scoringPlays ?? [])
      .filter((play) => play.scoringType?.name === 'touchdown')
      .map((play) => play.text),
    scoring: (raw.scoringPlays ?? []).flatMap(({ id, text, type, scoringType, period, clock, team, awayScore, homeScore }, index) => (!period ? [] : [{
      id: id ?? String(index), period: period.number, clock: clock?.displayValue ?? '', teamId: team?.id ?? '', type: type?.text ?? '',
      isTouchdown: scoringType?.name === 'touchdown', text, awayScore: awayScore ?? 0, homeScore: homeScore ?? 0,
    }])),
  }
}

export async function fetchGameResult(eventId: string, signal?: AbortSignal): Promise<GameResult> {
  return parseGameResult((await fetchJson(`${SITE}/summary?event=${eventId}`, giveUpAfter(SCORES_LIMIT, signal))) as RawSummary)
}

export interface RawRoster { entries?: { playerId: number | string; valid?: boolean; didNotPlay?: boolean }[] }

/** Who got on the field, special teams included, by player id. Empty until ESPN has filled the rosters in. */
export function parseWhoPlayed(rosters: RawRoster[]): Map<string, boolean> {
  const entries = rosters.flatMap((roster) => roster.entries ?? [])
  const played = entries.map(({ playerId, valid, didNotPlay }) => [String(playerId), valid === true && didNotPlay !== true] as const)
  return new Map(played.some(([, isIn]) => isIn) ? played : [])
}

/** The box score leaves out anyone without a stat. The game's rosters don't, and they are ready as soon as it ends. */
export async function fetchWhoPlayed(eventId: string, signal?: AbortSignal): Promise<Map<string, boolean>> {
  return parseWhoPlayed(await fetchRosters(eventId, signal))
}

/** Players a team has ruled out of a game that hasn't started. Teams have to name them 90 minutes before kickoff. */
export const parseInactives = (rosters: RawRoster[]): Set<string> =>
  new Set(rosters.flatMap((roster) => roster.entries ?? []).filter(({ didNotPlay }) => didNotPlay === true).map(({ playerId }) => String(playerId)))

const fetchRosters = async (eventId: string, signal?: AbortSignal): Promise<RawRoster[]> => {
  const base = `${CORE}/events/${eventId}/competitions/${eventId}/competitors`
  const { items } = (await fetchJson(base, signal)) as { items: { id: string }[] }
  return Promise.all(items.map(({ id }) => fetchJson(`${base}/${id}/roster?limit=100`, signal) as Promise<RawRoster>))
}
export const fetchInactives = async (eventId: string, signal?: AbortSignal) => parseInactives(await fetchRosters(eventId, signal))

export interface RawSchedule {
  events: {
    id: string
    date: string
    competitions: { competitors: { team: { id: string } }[]; status: { type: { completed: boolean } } }[]
  }[]
}

export interface Meeting {
  eventId: string
  date: string
}

export const fetchSchedule = async (teamId: string, year: number, signal?: AbortSignal) =>
  (await fetchJson(`${SITE}/teams/${teamId}/schedule?season=${year}&seasontype=2`, signal)) as RawSchedule

/** The last few regular-season meetings before a kickoff, newest first, going back at most four seasons. */
export async function fetchMeetings({ home, away, season, kickoff }: Game, load: (teamId: string, year: number) => Promise<RawSchedule>): Promise<Meeting[]> {
  const schedules = await Promise.all([season, season - 1, season - 2, season - 3].map((year) => load(home.id, year)))
  return schedules
    .flatMap((schedule) => schedule.events)
    .filter(({ date, competitions: [competition] }) => {
      const teamIds = competition?.competitors.map((competitor) => competitor.team.id)
      return Date.parse(date) < Date.parse(kickoff) && competition?.status.type.completed && teamIds?.includes(away.id)
    })
    .map((event) => ({ eventId: event.id, date: event.date }))
    .sort((first, second) => second.date.localeCompare(first.date))
    .slice(0, 3)
}

/** ESPN shows DraftKings' prop lines, without prices. Type ids are ESPN's. */
const LINE_TYPES: Record<string, MarketId> = {
  8: 'passYds', 9: 'cmp', 10: 'passTds', 12: 'rushYds', 13: 'recYds', 14: 'rec', 19: 'longRec', 20: 'rushRecYds', 21: 'longRush',
}
const DRAFTKINGS = 100

export interface RawProps {
  items: { athlete?: { $ref: string }; type: { id: string }; current?: { target?: { value?: number } }; open?: { target?: { value?: number } } }[]
}

/** Keyed by player and prop: "4036378|passYds". A line that moved also has where it opened, under "4036378|passYds|open". */
export type BookLines = Record<string, number>
export const bookLineKey = (playerId: string, market: MarketId) => `${playerId}|${market}`

export const openLineKey = (playerId: string, market: MarketId) => `${bookLineKey(playerId, market)}|open`

export function parseBookLines(raw: RawProps): BookLines {
  const lines: BookLines = {}
  for (const { athlete, type, current, open } of raw.items) {
    const market = LINE_TYPES[type.id]
    const playerId = /athletes\/(\d+)/.exec(athlete?.$ref ?? '')?.[1]
    const line = current?.target?.value
    if (!market || !playerId || line === undefined) continue
    lines[bookLineKey(playerId, market)] = line
    const opened = open?.target?.value
    if (opened !== undefined && opened !== line) lines[openLineKey(playerId, market)] = opened
  }
  return lines
}

/** The main player lines come first in the feed; the rest is hundreds of alternates we don't need. */
export async function fetchBookLines(eventId: string, signal?: AbortSignal): Promise<BookLines> {
  const url = `${CORE}/events/${eventId}/competitions/${eventId}/odds/${DRAFTKINGS}/propBets?limit=220`
  return parseBookLines((await fetchJson(url, signal)) as RawProps)
}
