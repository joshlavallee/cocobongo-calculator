import type { FactorId } from './model/projection.ts'

/* The words on the Our Model page. The numbers come from fit.json, except the ones about ideas we tested, which are from December 2026. */

export const STEPS: { title: string; text: string }[] = [
  { title: 'Start with the player', text: 'Their usual game, with recent weeks counting most and last season counting less.' },
  { title: 'Adjust for this game', text: 'Seven factors push that number up or down. Each push was measured on past seasons, not guessed.' },
  { title: 'Listen to the sportsbook', text: "Pull the number toward the DraftKings line, or down if DraftKings listed the game but left the player out." },
  { title: 'Turn it into a chance', text: 'Look at how often players with that number reached the line. That share is the percentage you see.' },
]

export const FACTORS: Record<FactorId, { label: string; uses: string }> = {
  form: { label: 'Form and role', uses: 'Recent games, targets, carries, games they played without a touch, and whether they are on the field more or less than usual' },
  matchup: { label: 'Defence', uses: 'What this defence allows to the position, at home and away' },
  teammates: { label: 'Teammates out', uses: 'Targets and carries left behind, a backup quarterback, missing blockers' },
  defenders: { label: 'Defenders out', uses: 'Missing corners, safeties and front' },
  scoring: { label: 'Team total and pace', uses: 'Points the betting line expects, and how many plays both teams run' },
  weather: { label: 'Weather', uses: 'Rain, snow, wind and roofs' },
  venue: { label: 'Home or away', uses: 'A small boost at home' },
}

export type Verdict = 'in' | 'warning' | 'out'
export const VERDICT_LABELS: Record<Verdict, string> = { in: '✅ In the model', warning: '⚠️ Label only', out: '❌ Left out' }

export interface Idea { idea: string; verdict: Verdict; found: string; isNew?: boolean }
export const IDEAS: Idea[] = [
  { idea: 'Time on the field, rising or falling', verdict: 'in', isNew: true, found: 'The best addition. It made nearly every kind of prop more accurate, most of them in all four seasons we checked.' },
  { idea: 'Games on the field without a target or carry', verdict: 'in', isNew: true, found: 'We used to skip these, which flattered part-time players. Counting them as zeros made receivers and tight ends more accurate in all four seasons. It made passing estimates worse, so quarterbacks are left out.' },
  { idea: 'The sportsbook leaves a player out', verdict: 'in', isNew: true, found: 'When the rest of the game is listed and a player is not, they finish well below our number.' },
  { idea: "The sportsbook's yards for a back, used for touchdowns", verdict: 'in', isNew: true, found: 'We cannot see touchdown prices, but a yardage line says a lot about a role. It helped for running backs only.' },
  { idea: 'How many plays each team runs', verdict: 'in', isNew: true, found: 'A small gain for most props.' },
  { idea: 'Star running backs score more than we said', verdict: 'in', isNew: true, found: 'Backs we gave 45% scored about half the time. Corrected.' },
  { idea: 'Share of snaps itself, high or low', verdict: 'out', isNew: true, found: 'Added nothing once the change in time on the field and the empty games were counted.' },
  { idea: 'Someone else taking over at the goal line', verdict: 'warning', isNew: true, found: 'Goal-line plays are too rare. Seven ways of using them did not improve the touchdown chances.' },
  { idea: 'Players who are due', verdict: 'warning', found: 'Slumps do not end on schedule, so the label never raises a chance.' },
  { idea: 'Bums and bans', verdict: 'warning', found: 'Insight keeps score of whether they really do worse.' },
  { idea: 'Short weeks and long rest', verdict: 'out', found: 'No reliable difference for any prop.' },
  { idea: 'Division games', verdict: 'out', found: 'Made most estimates slightly worse.' },
  { idea: 'High-scoring games', verdict: 'out', found: "Nothing beyond the team's own expected points, which we already use." },
  { idea: 'Always leaning under', verdict: 'out', found: 'Rushing yards went under a little more often this season, but betting on that did not help in later weeks.' },
  { idea: 'Share of targets', verdict: 'out', found: 'Helped receivers slightly and hurt others, once time on the field was counted.' },
]
