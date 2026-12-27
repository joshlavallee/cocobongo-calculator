import { useQuery } from '@tanstack/react-query'
import { checkQuery, currentScoreboardQuery } from '../api/queries.ts'
import { nextCheck, type Trigger } from '../lib/checks.ts'
import { kickoffLabel, timeLabel } from '../lib/kickoffs.ts'
import ui from '../ui.module.css'

const STARTED: Record<Trigger, string> = { auto: 'Scheduled', manual: 'Manual', update: 'Manual, with a site update' }

/** When the bot last looked for tickets on Discord, what started it, and when it looks next. */
export function LastCheck() {
  const { data: check, dataUpdatedAt: now } = useQuery(checkQuery)
  const { data: scoreboard } = useQuery(currentScoreboardQuery)
  if (!check) return null
  const next = scoreboard && nextCheck(scoreboard.games, check, now)
  const label = (time: number) => (new Date(time).toDateString() === new Date(now).toDateString() ? timeLabel : kickoffLabel)(new Date(time).toISOString())
  return (
    <p className={ui.muted}>
      🤖 Last checked Discord: <b>{label(Date.parse(check.at))}</b> ({STARTED[check.trigger]}).
      {next && (next.isLate ? <> The next check was due at <b>{label(next.at)}</b> and is running late.</> : <> Next check: about <b>{label(next.at)}</b>.</>)}
    </p>
  )
}
