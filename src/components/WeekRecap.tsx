import { Fragment, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { pastWeekQuery } from '../api/queries.ts'
import type { TicketWeek } from '../lib/season.ts'
import type { Game } from '../types.ts'
import { useIsPhone } from '../state/useIsWide.ts'
import { PastGame } from './GameBoard.tsx'
import { PickDots, PickList, WeekTicket } from './SeasonWeeks.tsx'
import { Replay } from './Replay.tsx'
import { matchColours } from './teamColours.ts'
import styles from './GameBoard.module.css'
import ui from '../ui.module.css'

/** A past week: our picks, then every score. Pointing at a game highlights our picks in it, and choosing it shows who scored. */
export function WeekRecap({ entry }: { entry: TicketWeek }) {
  const { season, seasonType, week, label, tickets } = entry
  const { data: games, isError, isFetching, refetch } = useQuery(pastWeekQuery({ season, seasonType, week }))
  const [chosenId, setChosenId] = useState<string | null>(null)
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const isPhone = useIsPhone()
  const legs = tickets.flatMap((ticket) => ticket.legs)
  // Picks graded from player history have a team but no game id. Sacks and game totals are the other way round.
  const picksIn = ({ id, home, away }: Game) =>
    legs.filter(({ eventId, teamAbbreviation }) => (eventId ? eventId === id : teamAbbreviation === home.abbreviation || teamAbbreviation === away.abbreviation))
  const chosen = games?.find(({ id }) => id === chosenId)
  const opened = chosen && (
    <div className={`${styles.opened} ${ui.tight}`}>
      {picksIn(chosen).length > 0 && <div className={styles.ourPicks}><h5>Our picks</h5><PickList legs={picksIn(chosen)} highlighted={picksIn(chosen)} /></div>}
      <PastGame key={chosen.id} game={chosen} />
    </div>
  )
  const pointedAt = games?.find(({ id }) => id === (hoveredId ?? chosenId))
  return (
    <>
      <WeekTicket entry={entry} showsPayout={false} highlighted={pointedAt && picksIn(pointedAt)} />
      {tickets.map((ticket) => <Replay key={ticket.id} ticket={ticket} />)}
      <section className={`${styles.section} ${ui.tight}`}>
        <div>
          <h4>Games</h4>
          <p className={ui.muted}>Choose a game to see who scored{legs.length > 0 && ' and highlight our picks in it. Dots are those picks: filled hit, hollow missed'}.</p>
        </div>
        {isError && !games && <div role="alert" className={ui.row}><p className={ui.warn}>Couldn't load this week's scores.</p><button type="button" className={ui.button} disabled={isFetching} onClick={() => refetch()}>Try again</button></div>}
        {!games && !isError && <p role="status" className={ui.muted}>Loading scores…</p>}
        {games && (
          <div className={`${styles.strip} ${styles.carousel}`} role="group" aria-label={`${label} games`}>
            {games.map((game) => {
              const isChosen = game.id === chosenId
              const picks = picksIn(game)
              return (
                <Fragment key={game.id}>
                  <button
                    type="button" className={styles.chip} style={matchColours(game)} aria-pressed={isChosen} onClick={() => setChosenId(isChosen ? null : game.id)}
                    onPointerEnter={({ pointerType }) => { if (pointerType !== 'touch') setHoveredId(game.id) }} onPointerLeave={() => setHoveredId(null)}
                  >
                    {[game.away, game.home].map((team, index, [away, home]) => (
                      <span key={team.id} className={styles.line} data-won={(team.score ?? 0) > ((index === 0 ? home : away)?.score ?? 0)}>{team.abbreviation}<span>{team.score ?? '–'}</span></span>
                    ))}
                    <small>{game.statusText} <PickDots legs={picks} /></small>
                  </button>
                  {isChosen && !isPhone && opened}
                </Fragment>
              )
            })}
          </div>
        )}
        {/* A sideways list has no room for it, so on a phone the game opens underneath. */}
        {isPhone && opened}
      </section>
    </>
  )
}
