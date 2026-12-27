import { useState } from 'react'
import { pickText } from '../lib/botHistory.ts'
import { awardsOf, beyondExpected, placedBy, RANKED_AFTER, standingsOf } from '../lib/leaderboard.ts'
import { formatMoney, formatPercent } from '../lib/odds.ts'
import { weekLabel } from '../lib/season.ts'
import { useBums } from '../state/bums.tsx'
import { useGroupTickets, usePersonalTickets } from '../state/tickets.ts'
import styles from './Leaderboard.module.css'
import ui from '../ui.module.css'

const points = (share: number) => `${share > 0 ? '+' : ''}${Math.round(share * 100)}`

/** Who picks best, and the season's stories. It turns into the year's recap once the season is over. */
export function Leaderboard({ current }: { current: { season: number; isOver: boolean } | undefined }) {
  const { tickets: group } = useGroupTickets()
  const { tickets: personal, members } = usePersonalTickets()
  const bums = useBums()
  const seasons = [...new Set([...group, ...personal].map(({ season }) => season))].sort((first, second) => second - first)
  const [chosen, setChosen] = useState<number | null>(null)
  const season = chosen ?? seasons[0]
  if (season === undefined) return null
  const placed = placedBy(group, personal, members, season)
  const rows = standingsOf(placed)
  // Labels are for this season only, so older ones can't say who was a bum.
  const { longShot, worstBeat, loyalist } = awardsOf(placed, (playerId) => season === seasons[0] && ['bum', 'banned'].includes(bums?.byId.get(playerId)?.status ?? ''))
  const isOver = current !== undefined && (season < current.season || current.isOver)
  const [best] = rows.filter(({ picks }) => picks >= RANKED_AFTER)
  const awards = [
    best && { icon: '🏆', title: 'Best picker', who: best.name, story: `${best.hits} of ${best.picks} hit, when ${best.expected.toFixed(1)} were expected` },
    longShot && { icon: '🎯', title: 'Longest shot hit', who: longShot.name, story: `${pickText(longShot.leg)}, a ${formatPercent(longShot.chance)} chance` },
    worstBeat && { icon: '💔', title: 'Worst beat', who: worstBeat.name, story: `${weekLabel(worstBeat.ticket)}: one pick short${worstBeat.ticket.payout === null ? '' : ` of ${formatMoney(worstBeat.ticket.payout)}`}, thanks to ${worstBeat.miss.playerName}` },
    loyalist && { icon: '🍑', title: 'Most loyal to a bum', who: loyalist.name, story: `Picked ${loyalist.playerName} ${loyalist.picks} times` },
  ].filter((award) => award !== null && award !== undefined)
  return (
    <section className={`${ui.card} ${ui.stack}`}>
      <div className={ui.between}>
        <div>
          <h3>{isOver ? `The ${season} season, in the books` : `${season} leaderboard`}</h3>
          <p className={ui.muted}>Everyone's own tickets, plus the group tickets they placed.</p>
        </div>
        {seasons.length > 1 && (
          <label className={ui.field}>Season
            <select value={season} onChange={(event) => setChosen(Number(event.target.value))}>{seasons.map((year) => <option key={year}>{year}</option>)}</select>
          </label>
        )}
      </div>
      {awards.length > 0 && (
        <ul className={styles.awards}>
          {awards.map(({ icon, title, who, story }) => <li key={title}><span aria-hidden="true">{icon}</span><div><small>{title}</small><b>{who}</b><p className={ui.muted}>{story}</p></div></li>)}
        </ul>
      )}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- lets keyboards scroll it */}
      <div className={ui.scroll} tabIndex={0} role="region" aria-label="Leaderboard">
        <table>
          <thead><tr><th scope="col">Name</th><th scope="col">Against expected</th><th scope="col">Picks hit</th><th scope="col">Tickets won</th><th scope="col">$1 worth</th></tr></thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.name}>
                <th scope="row">{row.picks >= RANKED_AFTER ? `${index + 1}. ` : ''}{row.name}</th>
                <td>{row.picks < RANKED_AFTER ? <span className={ui.muted}>too few</span> : <b className={beyondExpected(row) >= 0 ? ui.good : ui.bad}>{points(beyondExpected(row))}</b>}</td>
                <td>{row.hits} of {row.picks}</td>
                <td>{row.won} of {row.tickets}</td>
                <td>{row.averageBack === null ? '–' : formatMoney(row.averageBack)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={ui.muted}><b>Against expected</b> is how many points your hit rate is over or under what the picks' own chances called for, so long shots count for more. It takes {RANKED_AFTER} settled picks to be ranked. <b>$1 worth</b> is what each dollar should come back as at the prices they took, by our chances. A sportsbook usually leaves about $0.90 to $0.95.</p>
    </section>
  )
}
