/**
 * Measures how much each factor matters and writes src/lib/model/fit.json.
 * Fitted on 2022 to 2025, then scored on the season after, which the fit never sees.
 *   npm run fit      (once a year is plenty; the weekly refresh is npm run data)
 */
import { linkKey, pointFor, relationOf } from '../src/lib/model/links.ts'
import './nfl/steady.ts'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { MARKET_IDS, MARKETS, type MarketId } from '../src/lib/model/markets.ts'
import { blendWithLine, chanceOfReaching, FULLY_LISTED, FEATURE_IDS, FACTOR_IDS, DEFAULT_WEIGHTS, features, lineNearTarget, meanForLine, project, usualMean, withBooks, type BookSignals, type BookView, type FactorId, type FitKey, type MarketFit, type ModelFit } from '../src/lib/model/projection.ts'
import { loadHistory, measurePriors, replay, type Sample } from './nfl/history.ts'
import { cached } from './nfl/source.ts'

const TEST_SEASON = 2026
const round = (value: number, digits: number) => Number(value.toFixed(digits))
const { appearances } = await loadHistory(2021)
const priors = measurePriors(appearances.filter((appearance) => appearance.season < 2023))
const samples = replay(appearances, priors).samples.filter(({ appearance }) => appearance.season >= 2022)
const isTest = ({ appearance }: Sample) => appearance.season === TEST_SEASON

function solve(matrix: number[][], target: number[]): number[] {
  const size = target.length
  for (let pivot = 0; pivot < size; pivot++) {
    for (let row = pivot + 1; row < size; row++) {
      const share = matrix[row]![pivot]! / matrix[pivot]![pivot]!
      for (let column = pivot; column < size; column++) matrix[row]![column]! -= share * matrix[pivot]![column]!
      target[row]! -= share * target[pivot]!
    }
  }
  for (let row = size - 1; row >= 0; row--) {
    for (let column = row + 1; column < size; column++) target[row]! -= matrix[row]![column]! * target[column]!
    target[row]! /= matrix[row]![row]!
  }
  return target
}

/** Poisson-style regression on log effects. Small effects need strong evidence to move off zero. */
function fitEffects(training: Sample[], prior: number, isStretched: boolean): number[] {
  const believable = (feature: string) => (['form', 'usage', 'snaps', 'ownPace', 'opponentPace', 'stretch', 'defence', 'defenceSite', 'defenceRole', 'targetsGone', 'carriesGone', 'points'].includes(feature) ? 0.35 : 0.08)
  const rows = training.map(({ base, appearance, defence, actual }) => {
    const values = features(base, appearance.conditions, defence, appearance.lineup)
    return { inputs: [1, ...FEATURE_IDS.map((feature) => values[feature]), isStretched ? Math.log(base.average / prior) : 0], average: base.average, actual }
  })
  const names = [...FEATURE_IDS, 'stretch']
  const size = names.length + 1
  const strengths = Array<number>(size).fill(0)
  let noise = 1
  for (let pass = 0; pass < 12; pass++) {
    const matrix = Array.from({ length: size }, () => Array<number>(size).fill(0))
    const target = Array<number>(size).fill(0)
    let error = 0
    for (const { inputs, average, actual } of rows) {
      const mean = average * Math.exp(inputs.reduce((sum, input, index) => sum + input * strengths[index]!, 0))
      error += (actual - mean) ** 2 / mean
      inputs.forEach((input, row) => {
        target[row]! += (input * (actual - mean)) / noise
        inputs.forEach((other, column) => { matrix[row]![column]! += (input * other * mean) / noise })
      })
    }
    noise = error / rows.length
    names.forEach((feature, index) => {
      const certainty = 1 / believable(feature) ** 2
      matrix[index + 1]![index + 1]! += certainty
      target[index + 1]! -= strengths[index + 1]! * certainty
    })
    solve(matrix, target).forEach((change, index) => { strengths[index]! += Math.max(-0.5, Math.min(0.5, change)) })
  }
  return strengths
}

const logLoss = (chance: number, happened: boolean) => -Math.log(happened ? chance : 1 - chance)
const isCount = (market: MarketId) => ['td', 'passTds', 'rec', 'cmp'].includes(market)
const projected = (fit: MarketFit, { base, appearance, defence }: Sample) => project(fit, base, appearance.conditions, defence, undefined, appearance.lineup).mean

function fitCountSpread(fit: MarketFit, market: MarketId, training: Sample[]): number {
  const checks = training.flatMap((sample) => {
    const mean = projected(fit, sample)
    const lines = market === 'td' || market === 'passTds' ? [1, 2] : [0.7, 1, 1.4].map((share) => Math.max(1, Math.round(mean * share)))
    return lines.map((line) => ({ mean, line, happened: sample.actual >= line }))
  })
  const options = [0, 0.02, 0.04, 0.06, 0.08, 0.1, 0.13, 0.16, 0.2, 0.25, 0.3, 0.4]
  const loss = (spread: number) => checks.reduce((sum, { mean, line, happened }) => sum + logLoss(chanceOfReaching({ ...fit, spread }, mean, line), happened), 0)
  return options.map((spread) => ({ spread, loss: loss(spread) })).reduce((best, next) => (next.loss < best.loss ? next : best)).spread
}

function measureYardSpread(fit: MarketFit, training: Sample[]): MarketFit['spread'] {
  const results = training.map((sample) => ({ mean: projected(fit, sample), actual: Math.max(0, sample.actual) })).sort((first, second) => first.mean - second.mean)
  const groups = Math.min(5, Math.floor(results.length / 250))
  return Array.from({ length: groups }, (_, group) => {
    const members = results.slice(Math.floor((group * results.length) / groups), Math.floor(((group + 1) * results.length) / groups))
    const reached = members.map(({ mean, actual }) => actual / mean).sort((first, second) => first - second)
    const ratios = Array.from({ length: 40 }, (_, step) => round(reached[Math.floor(((step + 0.5) / 40) * reached.length)]!, 3))
    for (let step = 1; step < 40; step++) ratios[step] = round(Math.max(ratios[step]!, ratios[step - 1]! + 0.001), 3)
    return { at: round(members[members.length >> 1]!.mean, 1), ratios }
  })
}

const fit: ModelFit = {}
for (const [key, group] of Map.groupBy(samples, (sample) => sample.key)) {
  const training = group.filter((sample) => !isTest(sample))
  // Only running backs' touchdowns: tested everywhere, it helped there and nowhere else.
  const isStretched = key === 'td:RB'
  const [scale = 0, ...strengths] = fitEffects(training, priors[key]!, isStretched)
  const market = group[0]!.market
  const draft: MarketFit = {
    prior: round(priors[key]!, 3), scale: round(Math.exp(scale), 4), spread: 0,
    ...(isStretched && { stretch: round(strengths.at(-1)!, 3) }),
    effects: Object.fromEntries(FEATURE_IDS.map((feature, index) => [feature, round(strengths[index]!, 3)])),
  }
  fit[key] = { ...draft, spread: isCount(market) ? fitCountSpread(draft, market, training) : measureYardSpread(draft, training) }
}

// --- Report card, on the season the fit never saw -------------------------------
const test = samples.filter(isTest)
const buckets = Array.from({ length: 10 }, () => ({ chance: 0, happened: 0, count: 0 }))
for (const sample of test) {
  const mean = projected(fit[sample.key]!, sample)
  const lines = sample.market === 'td' ? [1] : sample.market === 'passTds' ? [1, 2, 3] : [0.5, 0.75, 1, 1.4].map((share) => Math.max(1, Math.round(mean * share)))
  for (const line of lines) {
    const chance = chanceOfReaching(fit[sample.key]!, mean, line)
    const bucket = buckets[Math.min(9, Math.floor(chance * 10))]!
    bucket.chance += chance
    bucket.happened += Number(sample.actual >= line)
    bucket.count += 1
  }
}

/** Opening lines, because ESPN overwrites "current" ones while the game is being played. */
const LINE_TYPES: Record<string, MarketId> = { 8: 'passYds', 9: 'cmp', 10: 'passTds', 12: 'rushYds', 13: 'recYds', 14: 'rec', 19: 'longRec', 20: 'rushRecYds', 21: 'longRush' }
interface RawProp { athlete?: { $ref: string }; type: { id: string }; open?: { target?: { value?: number } } }
const openingLines = new Map<string, number>()
const eventIds = [...new Set(test.map(({ appearance }) => appearance.game.espn!))]
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let eventId = eventIds.pop(); eventId; eventId = eventIds.pop()) {
    const address = `https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/${eventId}/competitions/${eventId}/odds/100/propBets?limit=1000`
    const body = await cached(`props/${eventId}.json`, address, false).catch(() => null)
    for (const prop of body ? (JSON.parse(body.toString()) as { items: RawProp[] }).items : []) {
      const market = LINE_TYPES[prop.type.id]
      const playerId = /athletes\/(\d+)/.exec(prop.athlete?.$ref ?? '')?.[1]
      if (market && playerId && prop.open?.target?.value !== undefined) openingLines.set(`${eventId}|${playerId}|${market}`, prop.open.target.value)
    }
  }
}))
const lineTrust: Partial<Record<MarketId, number>> = {}
const againstLines = MARKET_IDS.flatMap((market) => {
  const rows = test.filter((sample) => sample.market === market).flatMap((sample) => {
    const line = openingLines.get(`${sample.appearance.game.espn}|${sample.appearance.playerId}|${market}`)
    if (line === undefined) return []
    const own = projected(fit[sample.key]!, sample)
    const books = meanForLine(fit[sample.key]!, line)
    return [{ sample, own, books, bookLine: line, early: sample.appearance.week <= 9 }]
  })
  if (rows.length < 100) return []
  const loss = (trust: number, early: boolean) => {
    const checks = rows.filter((row) => row.early === early).flatMap(({ sample, own, books, bookLine }) =>
      [0.5, 0.75, 1, 1.4].map((share) => {
        const line = Math.max(1, Math.round(books * share))
        return logLoss(chanceOfReaching(fit[sample.key]!, blendWithLine(fit[sample.key]!, own, bookLine, trust).mean, line), sample.actual >= line)
      }))
    return checks.reduce((sum, value) => sum + value, 0) / checks.length
  }
  // Chosen on weeks 1 to 9, reported on the weeks after.
  const trust = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].reduce((best, next) => (loss(next, true) < loss(best, true) ? next : best))
  lineTrust[market] = trust
  return [{ market, players: rows.length, trust, ours: round(loss(0, false), 4), books: round(loss(1, false), 4), blended: round(loss(trust, false), 4) }]
})

// --- What else the sportsbook gives away: who it leaves out, and what it expects from running backs ---------
const bookLineOf = ({ appearance }: Sample, market: MarketId) => openingLines.get(`${appearance.game.espn}|${appearance.playerId}|${market}`) ?? null
const listed = Map.groupBy([...openingLines.keys()].map((key) => key.split('|')), ([eventId]) => eventId!)
const listedIds = new Map([...listed].map(([eventId, keys]) => [eventId, new Set(keys.map(([, playerId]) => playerId!))]))
const isLeftOut = (sample: Sample) => {
  const ids = listedIds.get(sample.appearance.game.espn!)
  if (!ids || ids.size < FULLY_LISTED) return false
  return sample.market === 'td' ? !ids.has(sample.appearance.playerId) : bookLineOf(sample, sample.market) === null
}
const sampleAt = new Map(test.map((sample) => [`${sample.appearance.game.espn}|${sample.appearance.playerId}|${sample.market}`, sample]))
const yardsGapOf = (sample: Sample): number | null => {
  if (sample.key !== 'td:RB') return null
  for (const market of ['rushRecYds', 'rushYds'] as const) {
    const line = bookLineOf(sample, market)
    const yards = sampleAt.get(`${sample.appearance.game.espn}|${sample.appearance.playerId}|${market}`)
    if (line !== null && yards) return Math.log(meanForLine(fit[yards.key]!, line) / projected(fit[yards.key]!, yards))
  }
  return null
}
const isEarly = ({ appearance }: Sample) => appearance.week <= 9
/** What left-out players did, as a share of our projection, pulled a little toward 1. */
const shareReached = (group: Sample[], caution: number) => {
  const expected = group.reduce((sum, sample) => sum + projected(fit[sample.key]!, sample), 0)
  return (group.reduce((sum, { actual }) => sum + actual, 0) + caution * expected) / ((1 + caution) * expected)
}
// Both are chosen on weeks 1 to 9 and reported on the weeks after, like the lean on lines.
const leftOut = MARKET_IDS.flatMap((market) => {
  // Only players good enough to be shown: nobody expects a line for a fifth receiver.
  const group = test.filter((sample) => sample.market === market && sample.base.average >= MARKETS[market].minimum && isLeftOut(sample))
  const [early, late] = [group.filter(isEarly), group.filter((sample) => !isEarly(sample))]
  if (early.length < 30 || late.length < 20) return []
  return [{ market, players: group.length, used: round(Math.min(1, shareReached(early, 0.15)), 3), later: round(shareReached(late, 0), 3) }]
})
const backs = test.flatMap((sample) => { const gap = yardsGapOf(sample); return gap === null ? [] : [{ sample, gap }] })
const backLoss = (share: number, early: boolean) => {
  const rows = backs.filter(({ sample }) => isEarly(sample) === early)
  return rows.reduce((sum, { sample, gap }) => sum + logLoss(chanceOfReaching(fit[sample.key]!, projected(fit[sample.key]!, sample) * Math.exp(share * gap), 1), sample.actual >= 1), 0) / rows.length
}
const backYards = [0, 0.2, 0.4, 0.6, 0.8, 1].reduce((best, next) => (backLoss(next, true) < backLoss(best, true) ? next : best))
const books: BookSignals = { unlisted: Object.fromEntries(leftOut.map(({ market, used }) => [market, used])), backYards }
const bookSignals = { leftOut, backs: { players: backs.length, share: backYards, before: round(backLoss(0, false), 4), after: round(backLoss(backYards, false), 4) } }
const viewOf = (sample: Sample): BookView => ({ line: bookLineOf(sample, sample.market), isUnlisted: isLeftOut(sample), yardsGap: yardsGapOf(sample) })

// --- Would the suggested tickets have hit as often as they claimed? ---------------
// Picking the best-looking prop favours our own mistakes, so this is checked separately.
const byGame = Map.groupBy(test, ({ appearance }) => appearance.game.game_id!)
const suggestions = [0.8, 0.65, 0.5].map((target) => {
  const picks = [...byGame.values()].flatMap((group) => {
    const options = group.flatMap((sample) => {
      if (sample.base.average < MARKETS[sample.market].minimum) return []
      const marketFit = fit[sample.key]!
      const own = projected(marketFit, sample)
      const { mean, edge } = withBooks(marketFit, sample.market, own, sample.base.average, viewOf(sample), books, lineTrust[sample.market] ?? 0)
      const choice = lineNearTarget(marketFit, sample.market, mean, target)
      return choice ? [{ sample, edge, ...choice }] : []
    })
    return options.length === 0 ? [] : [options.reduce((best, option) => (option.edge > best.edge ? option : best))]
  })
  const markets = Object.fromEntries(MARKET_IDS.map((market) => [market, picks.filter(({ sample }) => sample.market === market).length]))
  return {
    target, picks: picks.length,
    said: round(picks.reduce((sum, { chance }) => sum + chance, 0) / picks.length, 3),
    happened: round(picks.filter(({ sample, line }) => sample.actual >= line).length / picks.length, 3),
    markets,
  }
})

// --- Overconfidence: the best-looking pick is partly our luckiest mistake. Learned from every season before week 10, tested after ----------
const bestOf = (group: Sample[], target: number, isUnder = false) => [...Map.groupBy(group, ({ appearance }) => appearance.game.game_id!).values()].flatMap((rows) => {
  const options = rows.flatMap((sample) => {
    if (sample.base.average < MARKETS[sample.market].minimum || (isUnder && sample.market === 'td')) return []
    const marketFit = fit[sample.key]!
    const view = isTest(sample) ? viewOf(sample) : { line: null, isUnlisted: false, yardsGap: null }
    const { mean, edge } = withBooks(marketFit, sample.market, projected(marketFit, sample), sample.base.average, view, books, lineTrust[sample.market] ?? 0)
    const choice = lineNearTarget(marketFit, sample.market, mean, isUnder ? 1 - target : target)
    if (!choice) return []
    const reached = sample.actual >= choice.line
    return [{ edge: isUnder ? -edge : edge, chance: isUnder ? 1 - choice.chance : choice.chance, isHit: isUnder ? !reached : reached }]
  })
  return options.length === 0 ? [] : [options.reduce((best, option) => (option.edge > best.edge ? option : best))]
})
const shortBy = (picks: { chance: number; isHit: boolean }[]) => ({
  picks: picks.length, said: round(picks.reduce((sum, { chance }) => sum + chance, 0) / picks.length, 3), happened: round(picks.filter(({ isHit }) => isHit).length / picks.length, 3),
})
const isBeforeWeek10 = (sample: Sample) => !isTest(sample) || sample.appearance.week <= 9
const cautionTests = ([['safe', 0.8], ['balanced', 0.65], ['bold', 0.5]] as const).map(([style, target]) => {
  const early = shortBy(bestOf(samples.filter(isBeforeWeek10), target))
  return { style, target, lowered: round(Math.max(0, early.said - early.happened), 3), later: shortBy(bestOf(samples.filter((sample) => !isBeforeWeek10(sample)), target)) }
})
const caution = Object.fromEntries(cautionTests.map(({ style, lowered }) => [style, lowered]))
const unders = [0.8, 0.65, 0.5].map((target) => ({ target, ...shortBy(bestOf(test, target, true)) }))

// --- Links: how two picks in one game rise and fall together. Learned from the training seasons ----------
const random = (() => { let seed = 7; return () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647 })()
/** Where a result landed among what we expected, on a bell curve. Ties are spread out evenly. */
const placeOf = (sample: Sample) => {
  const marketFit = fit[sample.key]!
  const mean = projected(marketFit, sample)
  const [atLeast, above] = [chanceOfReaching(marketFit, mean, sample.actual), chanceOfReaching(marketFit, mean, sample.actual + 1)]
  return pointFor(Math.min(0.999, Math.max(0.001, 1 - (above + random() * Math.max(0, atLeast - above)))))
}
const sums = new Map<string, number[]>()
for (const group of Map.groupBy(samples.filter((sample) => !isTest(sample) && sample.base.average >= MARKETS[sample.market].minimum), ({ appearance }) => appearance.game.game_id!).values()) {
  const placed = group.map((sample) => ({ key: sample.key, playerId: sample.appearance.playerId, team: sample.appearance.team, place: placeOf(sample) }))
  placed.forEach((one, index) => {
    for (const other of placed.slice(index + 1)) {
      const [first, second] = one.key <= other.key ? [one, other] : [other, one]
      const key = linkKey(relationOf(first, second), first.key, second.key)
      const sum = sums.get(key) ?? [0, 0, 0, 0, 0, 0]
      ;[1, first.place, second.place, first.place ** 2, second.place ** 2, first.place * second.place].forEach((value, slot) => { sum[slot]! += value })
      sums.set(key, sum)
    }
  })
}
/** Weaker links are mostly noise, and so is anything seen too rarely. */
const [WORTH_COUNTING, SEEN_ENOUGH] = [0.08, 300]
const links = Object.fromEntries([...sums].flatMap(([key, [count, x, y, xx, yy, xy]]) => {
  const n = count!
  const link = (xy! / n - (x! * y!) / n ** 2) / Math.sqrt((xx! / n - (x! / n) ** 2) * (yy! / n - (y! / n) ** 2))
  return n >= SEEN_ENOUGH && Math.abs(link) >= WORTH_COUNTING ? [[key, round(link, 2)]] : []
}).sort(([first], [second]) => String(first).localeCompare(String(second))))
await writeFile(fileURLToPath(new URL('../src/lib/model/links.json', import.meta.url)), `${JSON.stringify(links)}\n`)

// --- What each factor is worth: how much worse the estimates get on the unseen season without it ----------
const testLines = (sample: Sample) => (sample.market === 'td' ? [1] : sample.market === 'passTds' ? [1, 2] : [0.5, 0.75, 1, 1.4].map((share) => Math.max(1, Math.round(sample.base.average * share))))
const lossOf = (group: Sample[], meanOf: (sample: Sample) => number) => {
  const losses = group.map((sample) => {
    const lines = testLines(sample)
    return lines.reduce((sum, line) => sum + logLoss(chanceOfReaching(fit[sample.key]!, meanOf(sample), line), sample.actual >= line), 0) / lines.length
  })
  return losses.reduce((sum, value) => sum + value, 0) / losses.length
}
const without = (factor: FactorId) => ({ base, appearance, defence, key }: Sample) =>
  project(fit[key]!, base, appearance.conditions, defence, { ...DEFAULT_WEIGHTS, [factor]: 0 }, appearance.lineup).mean
const ours = (sample: Sample) => projected(fit[sample.key]!, sample)
const plain = (sample: Sample) => usualMean(fit[sample.key]!, sample.base.average)
/** Above 0: the factor helps. Shown as a share of everything the factors add over the plain average. */
const factorValue = FACTOR_IDS.map((factor) => ({ factor, touchdowns: 0, others: 0, ...Object.fromEntries([['touchdowns', true], ['others', false]].map(([name, isTouchdown]) => {
  const group = test.filter(({ market }) => (market === 'td') === isTouchdown)
  return [name as string, round((lossOf(group, without(factor)) - lossOf(group, ours)) * 1000, 2)]
})) }))
const againstAverage = MARKET_IDS.map((market) => {
  const group = test.filter((sample) => sample.market === market)
  return { market, average: round(lossOf(group, plain), 4), ours: round(lossOf(group, ours), 4) }
})

// --- What conditions do to each prop: actual results against each player's own average ----------
const CONDITIONS: { id: string; label: string; matches: (sample: Sample) => boolean }[] = [
  { id: 'roof', label: 'Indoors', matches: ({ appearance }) => appearance.conditions.roof === true },
  { id: 'calm', label: 'Dry and calm', matches: ({ appearance: { conditions: { weather } } }) => weather !== null && weather.precipitationMm < 0.1 && weather.windMph < 10 && !weather.snow },
  { id: 'wind', label: 'Wind 10 to 15 mph', matches: ({ appearance: { conditions: { weather } } }) => weather !== null && weather.windMph >= 10 && weather.windMph < 15 },
  { id: 'strongWind', label: 'Wind over 15 mph', matches: ({ appearance: { conditions: { weather } } }) => weather !== null && weather.windMph >= 15 },
  { id: 'rain', label: 'Light rain', matches: ({ appearance: { conditions: { weather } } }) => weather !== null && !weather.snow && weather.precipitationMm >= 0.1 && weather.precipitationMm < 1 },
  { id: 'heavyRain', label: 'Heavy rain', matches: ({ appearance: { conditions: { weather } } }) => weather !== null && !weather.snow && weather.precipitationMm >= 1 },
  { id: 'snow', label: 'Snow', matches: ({ appearance: { conditions: { weather } } }) => weather?.snow === true },
  { id: 'cold', label: 'Below freezing', matches: ({ appearance: { conditions: { weather } } }) => weather !== null && weather.temperatureF < 32 },
]
const LINEUPS: typeof CONDITIONS = [
  { id: 'targets', label: 'A main target is out', matches: ({ appearance: { lineup } }) => lineup.targetsGone >= 0.12 },
  { id: 'targetsBack', label: 'A target returns', matches: ({ appearance: { lineup } }) => lineup.targetsGone <= -0.05 },
  { id: 'carries', label: 'Lead back is out', matches: ({ appearance: { lineup } }) => lineup.carriesGone >= 0.25 },
  { id: 'backup', label: 'Backup quarterback', matches: ({ appearance: { lineup, position } }) => lineup.backupQb && position !== 'QB' },
  { id: 'corner', label: 'One corner out', matches: ({ appearance: { lineup } }) => lineup.corners >= 0.5 && lineup.corners < 1.1 },
  { id: 'corners', label: 'Two corners out', matches: ({ appearance: { lineup } }) => lineup.corners >= 1.1 },
  { id: 'front', label: 'Front starter out', matches: ({ appearance: { lineup } }) => lineup.front >= 0.5 },
  { id: 'blockers', label: 'Own blocker out', matches: ({ appearance: { lineup } }) => lineup.blockers >= 0.5 },
]
const EFFECT_KEYS: FitKey[] = ['recYds:WR', 'recYds:TE', 'rec:WR', 'rushYds:RB', 'passYds:QB', 'td:WR', 'td:RB']
const ratio = (group: Sample[]) => group.reduce((sum, { actual }) => sum + actual, 0) / group.reduce((sum, { base }) => sum + base.average, 0)
const measure = (conditions: typeof CONDITIONS) => conditions.map(({ id, label, matches }) => ({
  id, label,
  effects: EFFECT_KEYS.map((key) => {
    const all = samples.filter((sample) => sample.key === key)
    const matching = all.filter(matches)
    return { key, games: matching.length, change: matching.length >= 40 ? round(ratio(matching) / ratio(all) - 1, 3) : null }
  }),
}))
const conditionEffects = measure(CONDITIONS)
const lineupEffects = measure(LINEUPS)

const output = {
  fit, lineTrust, books, caution,
  report: {
    season: TEST_SEASON,
    throughWeek: Math.max(...test.map(({ appearance }) => appearance.week)),
    calibration: buckets.filter(({ count }) => count > 0).map(({ chance, happened, count }) => ({ chance: round(chance / count, 3), happened: round(happened / count, 3), count })),
    againstLines, suggestions, conditionEffects, lineupEffects, factorValue, againstAverage, bookSignals, cautionTests, unders,
  },
}
await writeFile(fileURLToPath(new URL('../src/lib/model/fit.json', import.meta.url)), `${JSON.stringify(output)}\n`)
console.table(Object.fromEntries(Object.entries(fit).map(([key, { effects }]) => [key, effects])))
console.table(againstLines)
console.table(leftOut)
console.table(cautionTests.map(({ style, lowered, later }) => ({ style, lowered, ...later })))
console.table(unders)
console.log(`${Object.keys(links).length} links between props`)
console.log(bookSignals.backs)
console.table(factorValue)
console.table(againstAverage)
console.table(output.report.calibration)
console.table(suggestions.map(({ markets, ...row }) => ({ ...row, ...markets })))
console.table([...conditionEffects, ...lineupEffects].map(({ label, effects }) => ({ label, ...Object.fromEntries(effects.map(({ key, change, games }) => [key, change === null ? '-' : `${Math.round(change * 100)}% (${games})`])) })))
