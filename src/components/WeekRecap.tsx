import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { pastWeekQuery } from '../api/queries.ts'
import type { PersonalTicket } from '../lib/personalTickets.ts'
import type { TicketWeek } from '../lib/season.ts'
import type { Game } from '../types.ts'
import { BotReview } from './BotReview.tsx'
import { Donations } from './Donations.tsx'
import { PastGame } from './GameBoard.tsx'
import { GameStrip } from './GameStrip.tsx'
import { PickDots, PickList, WeekTicket } from './SeasonWeeks.tsx'
import { Replay } from './Replay.tsx'
import { matchColours } from './teamColours.ts'
import styles from './GameBoard.module.css'
import ui from '../ui.module.css'

/** A week with nothing to look back on yet still shows its shared $5 tickets. */
export function WeekRecap({ entry, donations }: { entry: TicketWeek; donations: PersonalTicket[] }) {
  return entry.status === 'due' ? <><WeekTicket entry={entry} /><Donations tickets={donations} /></> : <PlayedWeek entry={entry} donations={donations} />
}

/** A past week: our picks, then every score. Pointing at a game highlights our picks in it, and choosing it shows who scored. */
function PlayedWeek({ entry, donations }: { entry: TicketWeek; donations: PersonalTicket[] }) {
  const { season, seasonType, week, label, tickets } = entry
  const { data: games, isError, isFetching, refetch } = useQuery(pastWeekQuery({ season, seasonType, week }))
  const [chosenId, setChosenId] = useState<string | null>(null)
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const legs = tickets.flatMap((ticket) => ticket.legs)
  // Picks graded from player history have a team but no game id. Sacks and game totals are the other way round.
  const picksIn = ({ id, home, away }: Game) =>
    legs.filter(({ eventId, teamAbbreviation }) => (eventId ? eventId === id : teamAbbreviation === home.abbreviation || teamAbbreviation === away.abbreviation))
  const chosen = games?.find(({ id }) => id === chosenId)
  const pointedAt = games?.find(({ id }) => id === (hoveredId ?? chosenId))
  return (
    <>
      <WeekTicket entry={entry} showsPayout={false} highlighted={pointedAt && picksIn(pointedAt)} />
      {tickets.map((ticket) => <Replay key={ticket.id} ticket={ticket} />)}
      <Donations tickets={donations} />
      <BotReview week={entry} />
      <section className={`${styles.section} ${ui.tight}`}>
        <div>
          <h4>Games</h4>
          <p className={ui.muted}>Choose a game to see who scored{legs.length > 0 && ' and highlight our picks in it. Dots are those picks: green hit, orange ring in progress, red ring missed, solid purple not started'}.</p>
        </div>
        {isError && !games && <div role="alert" className={ui.row}><p className={ui.warn}>Couldn't load this week's scores.</p><button type="button" className={ui.button} disabled={isFetching} onClick={() => refetch()}>Try again</button></div>}
        {!games && !isError && <p role="status" className={ui.muted}>Loading scores…</p>}
        {games && (
          <GameStrip
            games={games} label={`${label} games`}
            renderGame={(game) => {
              const isChosen = game.id === chosenId
              return (
                <button
                  key={game.id} type="button" className={styles.chip} style={matchColours(game)} aria-pressed={isChosen} onClick={() => setChosenId(isChosen ? null : game.id)}
                  onPointerEnter={({ pointerType }) => { if (pointerType !== 'touch') setHoveredId(game.id) }} onPointerLeave={() => setHoveredId(null)}
                >
                  {[game.away, game.home].map((team, index, [away, home]) => (
                    <span key={team.id} className={styles.line} data-won={(team.score ?? 0) > ((index === 0 ? home : away)?.score ?? 0)}>{team.abbreviation}<span>{team.score ?? '–'}</span></span>
                  ))}
                  <small>{game.statusText} <PickDots legs={picksIn(game)} /></small>
                </button>
              )
            }}
          />
        )}
        {chosen && (
          <div className={ui.tight}>
            {picksIn(chosen).length > 0 && <div className={styles.ourPicks}><h5>Our picks</h5><PickList legs={picksIn(chosen)} highlighted={picksIn(chosen)} /></div>}
            <PastGame key={chosen.id} game={chosen} />
          </div>
        )}
      </section>
    </>
  )
}
