import type { Game, Leg } from '../types.ts'
import { weekNumberOf } from './season.ts'
import { typicalChance } from './model/candidates.ts'
import { isModelled, isWon, MARKETS, type LegMarket } from './model/markets.ts'
import type { NflData, PlayerHistory } from './model/nflFile.ts'
import { boostedReturn, combineOdds, parseAmericanOdds } from './odds.ts'

/* Turns the text of a bet slip, typed or read from a picture, into picks people can check. */

/** First match wins, so the combined and narrower props come before the broad ones. */
const PROP_WORDS: [RegExp, LegMarket | null][] = [
  [/longest\s+(\w+\s+)?(rec|catch)/i, 'longRec'],
  [/longest\s+(\w+\s+)?(rush|run|carry)/i, 'longRush'],
  // Longest completions and field goals aren't props we follow, and mustn't pass for plain ones.
  [/longest/i, null],
  [/\bsacks?\b/i, 'sacks'],
  [/rush\w*\s*(\+|&|and)\s*rec\w*/i, 'rushRecYds'],
  [/pass\w*\s*(td|touchdown)/i, 'passTds'],
  [/pass\w*\s*(yd|yard)/i, 'passYds'],
  [/rush\w*\s*(yd|yard)/i, 'rushYds'],
  [/rec\w*\s*(yd|yard)/i, 'recYds'],
  [/completion/i, 'cmp'],
  [/recep|catch|\brec\b/i, 'rec'],
  [/\btds?\b|touchdown|anytime|scorer/i, 'td'],
]

/** Tried in order: "60+", "over 59.5", "59.5", then any lone number. */
const AMOUNTS = [/(\d+(?:\.\d+)?)\s*\+/, /\b(?:over|o)\s*(\d+(?:\.\d+)?)/i, /\b(\d+\.5)\b/, /\b(\d{1,3})\b(?![.:/]\d)/]

/** "Under 59.5" or "U 59.5". A heading such as "Over/Under" says nothing about the side. */
const UNDER = /\b(?:under|u)\s*(\d+(?:\.\d+)?)/i
const isUnderPick = (text: string) => UNDER.test(text) || (/\bunder\b/i.test(text) && !/\bover\b/i.test(text))

export interface ReadProp { market: LegMarket; line: number; isUnder?: boolean }

export function parseProp(text: string): ReadProp | null {
  const side = isUnderPick(text) && { isUnder: true }
  const market = PROP_WORDS.find(([words]) => words.test(text))?.[1]
  if (!market) return null
  // Half a sack counts.
  if (market === 'sacks') return { market, line: 0.5, ...side }
  const amount = (side ? [UNDER, /\b(\d+\.5)\b/, /\b(\d{1,3})\b(?![.:/]\d)/] : AMOUNTS).map((pattern) => pattern.exec(text)?.[1]).find((found) => found !== undefined)
  // "Anytime scorer" lines often sit beside dates and prices, so only "2+" counts as a number there.
  const printed = /\b(?:over|under|o|u)\s*(\d\.5)\b/i.exec(text)?.[1]
  if (market === 'td' && (side || printed)) return { market, line: Math.min(4, Math.ceil(Number(printed ?? 1))), ...side }
  if (market === 'td') return { market, line: Math.max(1, Math.min(4, Number(/([2-4])\s*(?:\+|or more)/i.exec(text)?.[1] ?? 1))) }
  // Under half a catch is a real bet. Over it is "1+".
  if (amount === undefined || Number(amount) < 0.5) return null
  return { market, line: Math.ceil(Number(amount)), ...side }
}

/** "St.Brown" and "St. Brown" are the same person, while "A.J." stays whole. */
export const simplify = (name: string) => name.replace(/\.(?=[A-Z][a-z])/g, ' ').normalize('NFD').replace(/[^a-z0-9 ]/gi, '').replace(/\b(jr|sr|ii|iii|iv)\b/gi, '').replace(/\s+/g, ' ').trim().toLowerCase()

function isClose(first: string, second: string, allowed: number): boolean {
  if (Math.abs(first.length - second.length) > allowed) return false
  let previous = Array.from({ length: second.length + 1 }, (_, index) => index)
  for (let row = 1; row <= first.length; row++) {
    const current = [row]
    for (let column = 1; column <= second.length; column++) {
      current.push(Math.min(previous[column]! + 1, current[column - 1]! + 1, previous[column - 1]! + (first[row - 1] === second[column - 1] ? 0 : 1)))
    }
    previous = current
  }
  return previous[second.length]! <= allowed
}

const playedIn = (player: PlayerHistory, season: number, week: number) => player.logs.some((log) => log.season === season && log.week === week)

/** Full name first, then an initial and surname or a surname alone when only one player fits. */
export function findPlayer(data: NflData, name: string, season: number, week: number): PlayerHistory | null {
  const wanted = simplify(name)
  if (!wanted) return null
  const exact = data.players.filter((player) => simplify(player.name) === wanted)
  if (exact.length > 0) return exact.find((player) => playedIn(player, season, week)) ?? exact.at(-1)!
  const [initial, surname] = /^([a-z]) (.+)$/.exec(wanted)?.slice(1) ?? [null, wanted]
  const fits = data.players.filter((player) => simplify(player.name).endsWith(` ${surname}`) && (initial === null || simplify(player.name).startsWith(initial!)) && player.logs.some((log) => log.season === season))
  const here = fits.filter((player) => playedIn(player, season, week))
  return here.length === 1 ? here[0]! : fits.length === 1 ? fits[0]! : null
}

/** Finds a player's name anywhere in a line, forgiving a misread letter or two, and spaces that were lost or added ("Ja' Kobi Lane"). */
function playerInLine(text: string, roster: { player: PlayerHistory; name: string; size: number }[]) {
  const words = simplify(text).split(' ').filter(Boolean)
  let best: { player: PlayerHistory; start: number; size: number; allowed: number } | null = null
  const joined = new Map<string, { start: number; size: number }>()
  for (let start = 0; start < words.length; start++) {
    for (let size = 1; size <= 4 && start + size <= words.length; size++) joined.set(words.slice(start, start + size).join(''), { start, size })
  }
  for (let start = 0; start < words.length; start++) {
    for (const { player, name, size } of roster) {
      const part = words.slice(start, start + size).join(' ')
      if (part.length < 5) continue
      const allowed = part === name ? 0 : name.length >= 14 ? 2 : name.length >= 8 ? 1 : 0
      if (best && best.allowed <= allowed) continue
      if (part === name || (allowed > 0 && isClose(part, name, allowed))) best = { player, start, size, allowed }
    }
  }
  if (!best) {
    for (const { player, name } of roster) {
      const found = name.length >= 8 ? joined.get(name.replaceAll(' ', '')) : undefined
      if (found) { best = { player, ...found, allowed: 0 }; break }
    }
  }
  return best && { player: best.player, rest: words.length > best.size ? text : '' }
}

export interface Draft {
  id: string
  /** The game, such as "TB at DET", for a bet on both teams' points. */
  playerText: string
  market: LegMarket
  line: number
  isUnder?: boolean
  odds: number | null
  /** The two teams printed under the pick. */
  teams: string[]
  /** Picks in one Same Game Parlay share a single price. */
  sameGame: { id: string; odds: number } | null
}
export interface ReadSlip {
  drafts: Draft[]
  stake: number | null
  payout: number | null
  /** A profit boost, in percent. */
  boost: number | null
  /** The week number the slip's own dates fall in. The Wild Card round is 19. */
  week: { season: number; week: number } | null
  problems: string[]
}

const MONEY = /\$?\s*(\d{1,3}(?:,\d{3})+(?:\.\d{2})?|\d+\.\d{2})/g
const amountsIn = (text: string) => [...text.matchAll(MONEY)].map((match) => Number(match[1]!.replaceAll(',', '')))
const STAKE = /\b(stake|wager|bet amount|risk)\b/i
const PAYOUT = /\b(to return|returns?|payout|to win|potential)\b/i

/** Labels sit beside their amounts, or in a row above them. */
function readMoney(lines: string[]): { stake: number | null; payout: number | null } {
  const found: { stake: number | null; payout: number | null } = { stake: null, payout: null }
  lines.forEach((text, index) => {
    const labels = ([['stake', STAKE.exec(text)], ['payout', PAYOUT.exec(text)]] as const)
      .flatMap(([label, match]) => (match ? [{ label, at: match.index }] : [])).sort((first, second) => first.at - second.at)
    if (labels.length === 0) return
    const beside = amountsIn(text)
    const amounts = beside.length >= labels.length ? beside : amountsIn(lines[index + 1] ?? '')
    labels.forEach(({ label }, position) => { found[label] ??= amounts[position] ?? null })
  })
  return found
}

/** "50% Profit Boost" or "Profit Boost: 50%", which can wrap onto the next line. */
const BOOST = /(\d{1,3})\s*%[^\d%]{0,20}\bboost|\bboost(?:ed|er)?\b[^\d%]{0,20}(\d{1,3})\s*%/i
export function readBoost(text: string): number | null {
  const match = BOOST.exec(text)
  const percent = Number(match?.[1] ?? match?.[2])
  return percent >= 1 && percent <= 500 ? percent : null
}

const priceIn = (text: string) => [...text.matchAll(/(?<![\d.])([+-]\d{3,5}|\d{1,3}\.\d{2})(?![\d.])/g)].map((match) => parseAmericanOdds(match[1]!)).findLast((odds) => odds !== null) ?? null

/** Separates pictures, which may be laid out differently or overlap. */
export const PAGE_BREAK = '\f'

/** A line that is only a selection, such as "80+ 1.72", "Over 59.5" or "Anytime". */
const SELECTION = /^\W*(\d{1,3}(\.5)?\s*\+|(over|under|o|u)\s*\d|anytime|to score)/i

const TEAMS: Record<string, string> = {
  cardinals: 'ARI', falcons: 'ATL', ravens: 'BAL', bills: 'BUF', panthers: 'CAR', bears: 'CHI', bengals: 'CIN', browns: 'CLE',
  cowboys: 'DAL', broncos: 'DEN', lions: 'DET', packers: 'GB', texans: 'HOU', colts: 'IND', jaguars: 'JAX', chiefs: 'KC',
  chargers: 'LAC', rams: 'LAR', raiders: 'LV', dolphins: 'MIA', vikings: 'MIN', patriots: 'NE', saints: 'NO', giants: 'NYG',
  jets: 'NYJ', eagles: 'PHI', steelers: 'PIT', seahawks: 'SEA', '49ers': 'SF', buccaneers: 'TB', titans: 'TEN', commanders: 'WSH',
}
const teamIn = (line: string) => line.toLowerCase().split(/[^a-z0-9]+/).map((word) => TEAMS[word]).find(Boolean) ?? null

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

/** Slips leave out the year, but the weekday and date together match only one recent season. */
function readWeek(text: string, latestSeason: number): ReadSlip['week'] {
  const day = DAYS.join('|')
  const month = MONTHS.join('|')
  const find = (pattern: string, order: [day: number, month: number]) =>
    [...text.matchAll(new RegExp(`\\b(${day})\\w*,?\\s+${pattern}\\b`, 'gi'))].flatMap((match) => {
      const weekday = DAYS.indexOf(match[1]!.toLowerCase())
      const monthIndex = MONTHS.indexOf(match[order[1]]!.toLowerCase())
      for (const season of [latestSeason, latestSeason - 1, latestSeason - 2]) {
        const time = Date.UTC(monthIndex < 6 ? season + 1 : season, monthIndex, Number(match[order[0]]))
        const week = weekNumberOf(time, season)
        if (week !== null && new Date(time).getUTCDay() === weekday) return { season, week }
      }
      return []
    })
  // Game dates ("Sun Dec 20") say more than the picture's own date ("Sun 20 Dec"), which may be days away.
  return find(`(${month})\\w*\\s+(\\d{1,2})`, [3, 2])[0] ?? find(`(\\d{1,2})\\s+(${month})\\w*`, [2, 3])[0] ?? null
}

/** "Cameron Ward: 20+ Rush Yards 1.95" or "Sean Tucker -125": a pick's heading, whoever it names. */
const HEADING = /^(?:\W|\w{1,2}\s(?=[A-Z][a-z]))*([A-Z][\w.'’-]*(?:\s+[A-Z][\w.'’-]*){1,3})(?:\s+-\s+Yes|\s+to\s+Score\b.*)?\s*(?::|$|\s[+-]\d{3,}\b|\s\d{1,3}\.\d{2}\b)/

function nameInHeading(line: string, next: string): string | null {
  const name = HEADING.exec(line)?.[1]
  return name && !PROP_WORDS.some(([words]) => words.test(name)) && parseProp(`${line} ${next}`) ? name : null
}

/** "Over 48.5 -111" above "Total": points scored by both teams. */
const readTotal = (line: string, next: string) => (/^\W*total\b/i.test(next) ? /^\W*(over|under)\s*(\d+(?:\.5)?)/i.exec(line) : null)

/** Sportsbooks and stats differ on first names, such as Cameron and Cam. The slip's two teams settle who is meant. */
function findByTeams(name: string, teams: string[], roster: PlayerHistory[], season: number, week: number): PlayerHistory | null {
  const [first = '', ...rest] = simplify(name).split(' ')
  const fits = roster.filter((player) => {
    const team = player.logs.find((log) => log.season === season && log.week === week)?.team ?? player.team
    const [otherFirst = '', ...otherRest] = simplify(player.name).split(' ')
    return teams.includes(team) && rest.join(' ') === otherRest.join(' ') && first[0] === otherFirst[0]
  })
  return fits.length === 1 ? fits[0]! : null
}

/** Dates on the slip decide the week. The given one is used when there are none. */
export function readSlip(text: string, data: NflData, season: number, week: number): ReadSlip {
  const slip: ReadSlip = { drafts: [], stake: null, payout: null, boost: readBoost(text), week: readWeek(text, data.season), problems: [] }
  const when = slip.week ?? { season, week }
  const players = data.players
    .filter((player) => player.logs.some((log) => log.season === when.season))
    // Someone who played that week beats a namesake who didn't.
    .sort((first, second) => Number(playedIn(second, when.season, when.week)) - Number(playedIn(first, when.season, when.week)))
  const roster = players.map((player) => { const name = simplify(player.name); return { player, name, size: name.split(' ').length } })
  const unread = new Map<string, string>()
  for (const page of text.split(PAGE_BREAK)) readPage(page)
  // A pick cut off in one picture is fine when another shows it whole.
  for (const [name, problem] of unread) if (!slip.drafts.some((draft) => draft.playerText === name)) slip.problems.push(problem)
  return slip

  function readPage(page: string) {
    const lines = page.split('\n').map((line) => line.trim()).filter(Boolean)
    const found = lines.flatMap((line, index) => {
      if (readTotal(line, lines[index + 1] ?? '')) return [{ index, name: '', isKnown: true }]
      const heading = nameInHeading(line, lines[index + 1] ?? '')
      const typed = line.split(/\t|,/).map((cell) => cell.trim()).filter(Boolean)
      const player = playerInLine(line, roster)?.player
        ?? (typed.length >= 2 ? typed.map((cell) => findPlayer(data, cell, when.season, when.week)).find(Boolean) : null)
      return player ? [{ index, name: player.name, isKnown: true }] : heading ? [{ index, name: heading, isKnown: false }] : []
    })
    // Some slips print the selection above the name. The first pick tells: nothing else could own a selection before it.
    const first = found[0]
    const isAbove = first !== undefined && first.index > 0 && SELECTION.test(lines[first.index - 1]!)
    const startOf = (index: number) => (isAbove && index > 0 && SELECTION.test(lines[index - 1]!) ? index - 1 : index)
    /** The two teams printed next, which picks in a Same Game Parlay share. */
    const teamsAfter = (index: number) => {
      const start = lines.findIndex((line, other) => other > index && teamIn(line) !== null)
      return start === -1 ? [] : lines.slice(start, start + 2).flatMap((line) => teamIn(line) ?? [])
    }
    let sameGame: Draft['sameGame'] = null
    found.forEach(({ index, name: seenName, isKnown }, position) => {
      const block = lines.slice(startOf(index), position + 1 < found.length ? startOf(found[position + 1]!.index) : index + 10)
      const teams = teamsAfter(index)
      const name = isKnown ? seenName : (findByTeams(seenName, teams, players, when.season, when.week)?.name ?? seenName)
      // The teams, scores and totals under a pick hold numbers that aren't part of it.
      const end = block.findIndex((line, offset) => offset > 0 && (teamIn(line) !== null || STAKE.test(line) || PAYOUT.test(line)))
      const details = end === -1 ? block : block.slice(0, end)
      const heading = lines[index - 1] ?? ''
      const sharedPrice = /parlay|same game/i.test(heading) ? priceIn(heading) : null
      if (sharedPrice !== null) sameGame = { id: crypto.randomUUID(), odds: sharedPrice }
      const pick = { id: crypto.randomUUID(), teams, sameGame }
      // The teams close a Same Game Parlay, so the next pick stands alone again.
      if (block.some((line) => teamIn(line) !== null)) sameGame = null
      const total = readTotal(lines[index]!, lines[index + 1] ?? '')
      if (total) {
        const game = teams.join(' at ')
        const points = Number(total[2]!)
        const side = /under/i.test(total[1]!) ? { line: Math.ceil(points), isUnder: true } : { line: Math.floor(points) + 1 }
        slip.drafts.push({ ...pick, playerText: game, market: 'total', ...side, odds: priceIn(lines[index]!) })
        return
      }
      const whole = parseProp(details.join(' '))
      // The side can be printed apart from the number, and reading an under as an over would turn the result around.
      const prop = whole?.isUnder ? whole : (parseProp(details[0]!) ?? whole)
      if (!prop) { unread.set(name, `${name}: couldn't read the prop.`); return }
      if (slip.drafts.some((draft) => draft.playerText === name && draft.market === prop.market && draft.line === prop.line && draft.isUnder === prop.isUnder)) return
      const odds = priceIn(details[0]!) ?? priceIn(details.join(' '))
      // Some slips head a whole ticket "Same Game Parlay" and still price every pick.
      slip.drafts.push({ ...pick, playerText: name, ...prop, odds, sameGame: odds === null ? pick.sameGame : null })
    })
    const { stake, payout } = readMoney(lines)
    slip.stake ??= stake
    slip.payout ??= payout
  }
}

/** Slips round each price, so a full ticket can land a little off its payout. */
const ROUNDING = 0.03

/** One price per bet: picks in a Same Game Parlay count once. */
export function pricesOf(drafts: Draft[]): (number | null)[] {
  const shared = new Map(drafts.flatMap(({ sameGame }) => (sameGame ? [[sameGame.id, sameGame.odds] as const] : [])))
  return [...drafts.filter(({ sameGame }) => !sameGame).map(({ odds }) => odds), ...shared.values()]
}

/** Whether the picks' prices multiply to the payout. Null when something needed is missing. */
export function pricesMatchPayout(odds: (number | null)[], stake: number, payout: number | null, boost: number | null = null): boolean | null {
  const known = odds.filter((price) => price !== null)
  if (payout === null || !(stake > 0) || known.length === 0 || known.length < odds.length) return null
  const plain = combineOdds(known) * stake
  // A boost can be capped, so anything from none of it to all of it fits.
  return payout >= plain * (1 - ROUNDING) && payout <= boostedReturn(plain, stake, boost) * (1 + ROUNDING)
}

/** Grades a finished week from its stats. A week still being played is left for the automatic check. */
export function draftToLeg(draft: Draft, data: NflData, games: Game[] | undefined, season: number, week: number): Leg | null {
  const side = draft.isUnder && { isUnder: true }
  if (!isModelled(draft.market)) {
    const game = games?.find(({ home, away }) => draft.teams.includes(home.abbreviation) && draft.teams.includes(away.abbreviation))
    if (!game || !draft.playerText) return null
    // The box score settles these.
    return {
      id: draft.id, playerId: null, playerName: draft.playerText, position: null, teamAbbreviation: null, opponentAbbreviation: null,
      eventId: game.id, kickoff: game.kickoff, market: draft.market, line: draft.line, ...side, actual: null, odds: draft.odds, modelProbability: null,
      result: 'pending', resultSource: null, needsReview: false,
    }
  }
  const player = findPlayer(data, draft.playerText, season, week)
  if (!player || !(draft.line >= 1)) return null
  const log = player.logs.find((entry) => entry.season === season && entry.week === week)
  const team = log?.team ?? player.team
  const game = games?.find(({ home, away }) => home.abbreviation === team || away.abbreviation === team)
  const printedOpponent = draft.teams.includes(team) ? draft.teams.find((other) => other !== team) : undefined
  const actual = log ? MARKETS[draft.market].value(log.line) : null
  const reaching = typicalChance(player, draft.market, draft.line, season, week)
  // Stats arrive game by game, so the latest week may be only partly played.
  const isOver = game ? game.completed : season < data.season || week < data.throughWeek
  return {
    id: draft.id, playerId: player.id, playerName: player.name, position: player.position, teamAbbreviation: team,
    opponentAbbreviation: log?.opponent ?? (game ? (game.home.abbreviation === team ? game.away : game.home).abbreviation : printedOpponent ?? null),
    eventId: game?.id ?? null, kickoff: game?.kickoff ?? null, market: draft.market, line: draft.line, ...side, actual,
    odds: draft.odds, modelProbability: reaching !== null && draft.isUnder ? 1 - reaching : reaching, result: actual === null ? 'pending' : isWon(draft, actual) ? 'hit' : 'miss',
    resultSource: actual === null ? null : 'auto', needsReview: actual === null && isOver,
  }
}
