import { fetchBookLines, fetchInjuries, fetchWeek } from '../../src/api/espn.ts'
import { fetchWeekWeather, needsForecast } from '../../src/api/weather.ts'
import { chanceAt, propsForGame, type Prop } from '../../src/lib/model/candidates.ts'
import type { NflData } from '../../src/lib/model/nflFile.ts'
import { DEFAULT_ALGORITHM } from '../../src/lib/validate.ts'
import type { Leg, Ticket } from '../../src/types.ts'

const isOpen = ({ kickoff, result }: Leg, now: number) => result === 'pending' && kickoff !== null && Date.parse(kickoff) > now

/**
 * Gives picks that haven't started the same chance the site shows for this week, with the matchup, injuries, weather and sportsbook lines.
 * A slip only starts out with the player's own form. The last chance before kickoff stays, so prices can be judged later.
 */
export async function refreshChances<Kind extends Ticket>(tickets: Kind[], data: NflData, now: number): Promise<Kind[]> {
  const open = tickets.filter(({ legs }) => legs.some((leg) => isOpen(leg, now)))
  if (open.length === 0) return tickets
  const events = new Set(open.flatMap(({ legs }) => legs.filter((leg) => isOpen(leg, now)).map(({ eventId }) => eventId)))
  const weeks = [...new Map(open.map(({ season, seasonType, week }) => [`${season}|${seasonType}|${week}`, { season, seasonType, week }])).values()]
  const games = (await Promise.all(weeks.map((week) => fetchWeek(week)))).flat().filter(({ id, state }) => events.has(id) && state === 'pre')
  const [injuries, weather, ...lines] = await Promise.all([
    fetchInjuries(), fetchWeekWeather(games.filter((game) => needsForecast(game, now))), ...games.map(({ id }) => fetchBookLines(id).catch(() => undefined)),
  ])
  const props = new Map<string, Prop>(games.flatMap((game, index) => propsForGame({
    game, data, injuries, bookLines: lines[index], weather: weather[game.id] ?? null, algorithm: DEFAULT_ALGORITHM, record: new Map(),
  })).map((prop) => [`${prop.player.id}|${prop.market}`, prop]))
  return tickets.map((ticket) => ({
    ...ticket,
    legs: ticket.legs.map((leg) => {
      const prop = isOpen(leg, now) ? props.get(`${leg.playerId}|${leg.market}`) : undefined
      if (!prop || prop.game.id !== leg.eventId) return leg
      const reaching = chanceAt(prop, leg.line)
      return { ...leg, modelProbability: Number((leg.isUnder ? 1 - reaching : reaching).toFixed(3)) }
    }),
  }))
}
