import { useQuery } from '@tanstack/react-query'
import { currentScoreboardQuery } from '../api/queries.ts'
import { Leaderboard } from '../components/Leaderboard.tsx'
import { LAST_WEEK, weekNumber } from '../lib/season.ts'
import { isSharedWeek, PLACING } from '../lib/schedule.ts'
import styles from './GroupPage.module.css'
import ui from '../ui.module.css'

/** Who places the bet each week, newest season first. */
export default function GroupPage() {
  const { data: scoreboard } = useQuery(currentScoreboardQuery)
  const current = scoreboard?.current
  const seasons = Object.keys(PLACING).map(Number).sort((first, second) => second - first)
  return (
    <div className={ui.stack}>
      <h2>Group</h2>
      <Leaderboard current={current && { season: current.season, isOver: weekNumber(current) >= LAST_WEEK && scoreboard.games.length > 0 && scoreboard.games.every(({ completed }) => completed) }} />
      {seasons.map((season) => (
        <section key={season} className={`${ui.card} ${ui.tight}`}>
          <h3>Who places the bet, {season}</h3>
          <ol className={styles.weeks}>
            {PLACING[season]!.map((name, index) => {
              const isNow = current?.season === season && current.seasonType === 2 && current.week === index + 1
              return (
                <li key={index} aria-current={isNow ? 'true' : undefined}>
                  <span>Week {index + 1}{isNow && ', this week'}</span>
                  <b>{name}</b>
                </li>
              )
            })}
          </ol>
          {/* The turns run out so that everyone places the same number of bets. */}
          <p>
            <b>From week {PLACING[season]!.length + 1} on, everyone</b> places the same $5 ticket
            {current?.season === season && isSharedWeek(season, current.seasonType, current.week) && ', including this week'}.
          </p>
        </section>
      ))}
    </div>
  )
}
