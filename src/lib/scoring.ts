import type { GameResult, ScoringPlay } from '../types.ts'

const KINDS: [RegExp, string][] = [
  [/passing touchdown/i, 'Receiving'], [/rushing touchdown/i, 'Rushing'], [/interception/i, 'Interception return'], [/kickoff/i, 'Kick return'],
  [/blocked punt/i, 'Blocked punt'], [/punt/i, 'Punt return'], [/blocked field goal/i, 'Blocked kick'], [/fumble/i, 'Fumble recovery'], [/field goal/i, 'Field goal'], [/safety/i, 'Safety'],
]
/** What ESPN calls a passing touchdown is a receiving one for whoever caught it. */
export const kindOf = ({ type, isTouchdown }: Pick<ScoringPlay, 'type' | 'isTouchdown'>) =>
  KINDS.find(([pattern]) => pattern.test(type))?.[1] ?? (isTouchdown ? 'Other' : type)

/** "Carnell Tate 3 Yd pass from Cam Ward (Joey Slye Kick)" → who, how, and anything unusual about the extra point. */
export function describePlay(text: string): { name: string; detail: string; note: string | null } {
  const [, play = text, extra] = /^(.*?)\s*(?:\(([^()]*)\))?\s*$/.exec(text.trim()) ?? []
  const note = extra && !/ kick$/i.test(extra) ? extra : null
  const [, name, yards, rest = ''] = /^(.+?) (-?\d+) Yds?\b\s*(.*)$/i.exec(play) ?? []
  if (!name) return { name: play, detail: '', note }
  const passer = /pass from (.+)$/i.exec(rest)?.[1]
  return { name, detail: `${yards} ${yards === '1' ? 'yard' : 'yards'}${passer ? `, from ${passer}` : ''}`, note }
}

export interface Period { number: number; label: string; plays: ScoringPlay[]; away: number; home: number }
const LABELS = ['1st quarter', '2nd quarter', '3rd quarter', '4th quarter']

/** The quarter a live game has reached, from text like "8:22 - 3rd". */
function reached({ completed, statusText }: Pick<GameResult, 'completed' | 'statusText'>): number {
  if (completed) return 4
  if (/half/i.test(statusText)) return 2
  if (/ot/i.test(statusText)) return 5
  return Number(/(\d)(?:st|nd|rd|th)/.exec(statusText)?.[1] ?? 1)
}

/** Every quarter played so far, including the ones without points. */
export function scoringByPeriod(result: Pick<GameResult, 'completed' | 'statusText' | 'scoring'>): Period[] {
  const last = Math.max(reached(result), ...result.scoring.map(({ period }) => period))
  let before = { awayScore: 0, homeScore: 0 }
  return Array.from({ length: last }, (_, index) => {
    const number = index + 1
    const plays = result.scoring.filter(({ period }) => period === number)
    const after = plays.at(-1) ?? before
    const period = { number, plays, label: LABELS[index] ?? (number === 5 ? 'Overtime' : `Overtime ${number - 4}`), away: after.awayScore - before.awayScore, home: after.homeScore - before.homeScore }
    before = after
    return period
  })
}
