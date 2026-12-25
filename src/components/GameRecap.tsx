import { useQuery } from '@tanstack/react-query'
import { gameResultQuery, headToHeadQuery } from '../api/queries.ts'
import type { Game } from '../types.ts'
import styles from './GameBoard.module.css'
import ui from '../ui.module.css'

const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric' })

export default function GameRecap({ game }: { game: Game }) {
  return <div className={ui.stack}>{game.state !== 'pre' && <Scorers game={game} />}<PreviousMeetings game={game} /></div>
}

function Scorers({ game }: { game: Game }) {
  const { data, isPending, isError } = useQuery(gameResultQuery(game.id, game.completed))
  return (
    <section className={ui.tight}>
      <h4>Touchdowns</h4>
      {isPending && <p className={ui.muted}>Loading touchdowns…</p>}
      {isError && <p className={ui.warn}>Couldn't load the scoring summary.</p>}
      {data?.touchdownDescriptions.length === 0 && <p className={ui.muted}>No touchdowns.</p>}
      <ul>{data?.touchdownDescriptions.map((description) => <li key={description}>{description}</li>)}</ul>
    </section>
  )
}

function PreviousMeetings({ game }: { game: Game }) {
  const { data, isPending, isError } = useQuery(headToHeadQuery(game.home.id, game.away.id, game.season))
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
