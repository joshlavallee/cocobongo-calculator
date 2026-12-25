import { useQuery } from '@tanstack/react-query'
import { gameResultQuery, headToHeadQuery } from '../api/queries.ts'
import { describePlay, kindOf, scoringByPeriod } from '../lib/scoring.ts'
import type { Game, ScoringPlay } from '../types.ts'
import { smallLogo } from './logo.ts'
import recap from './GameRecap.module.css'
import styles from './GameBoard.module.css'
import ui from '../ui.module.css'

const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric' })

export default function GameRecap({ game }: { game: Game }) {
  return <div className={ui.stack}>{game.state !== 'pre' && <Scoring game={game} />}<PreviousMeetings game={game} /></div>
}

/** Every score by quarter, with the ones that had none. */
function Scoring({ game }: { game: Game }) {
  const { data, isPending, isError } = useQuery(gameResultQuery(game.id, game.completed))
  return (
    <section className={ui.tight}>
      <h4>Scoring</h4>
      {isPending && <p role="status" className={ui.muted}>Loading the scoring…</p>}
      {isError && <p className={ui.warn}>Couldn't load the scoring summary.</p>}
      {data && (
        <div className={recap.periods}>
          {scoringByPeriod(data).map(({ number, label, plays, away, home }) => (
            <section key={number} aria-label={label}>
              <div className={recap.heading}>
                <h5>{label}</h5>
                {plays.length > 0 && <span>{game.away.abbreviation} {away}, {game.home.abbreviation} {home}</span>}
              </div>
              {plays.length === 0 ? <p className={recap.quiet}>No scoring.</p> : <ul>{plays.map((play) => <Play key={play.id} play={play} game={game} />)}</ul>}
            </section>
          ))}
        </div>
      )}
    </section>
  )
}

function Play({ play, game }: { play: ScoringPlay; game: Game }) {
  const team = [game.away, game.home].find(({ id }) => id === play.teamId)
  const { name, detail, note } = describePlay(play.text)
  return (
    <li className={recap.play} data-touchdown={play.isTouchdown}>
      <time>{play.clock}</time>
      {team?.logo ? <img src={smallLogo(team.logo, 28)} alt={team.abbreviation} width={28} height={28} loading="lazy" /> : <small>{team?.abbreviation}</small>}
      <span><b>{name}</b><small>{[detail, note].filter(Boolean).join(' · ')}</small></span>
      <span className={recap.kind}>{kindOf(play)}{play.isTouchdown && ' TD'}</span>
      <span className={recap.score}><span className="visually-hidden">{game.away.abbreviation} to {game.home.abbreviation}: </span>{play.awayScore} – {play.homeScore}</span>
    </li>
  )
}

function PreviousMeetings({ game }: { game: Game }) {
  const { data, isPending, isError } = useQuery(headToHeadQuery(game))
  return (
    <section className={ui.tight}>
      <h4>Touchdowns in previous meetings</h4>
      {isPending && <p className={ui.muted}>Looking up past games…</p>}
      {isError && <p className={ui.warn}>Couldn't load previous meetings.</p>}
      {data?.dates.length === 0 && <p className={ui.muted}>No regular-season meetings in the last four seasons.</p>}
      {data && data.dates.length > 0 && (
        <>
          <p className={ui.muted}>{data.dates.map((date) => dateFormat.format(new Date(date))).join(', ')}. For interest only; the estimates don't use them.</p>
          <ul className={styles.scorers}>{data.scorers.slice(0, 8).map((scorer) => <li key={scorer.id}><span>{scorer.name}</span><b>{scorer.touchdowns}</b></li>)}</ul>
        </>
      )}
    </section>
  )
}
