import { useId, useRef, useState } from 'react'
import type { BotPick } from '../lib/model/bot.ts'
import type { Prop } from '../lib/model/candidates.ts'
import type { Leg } from '../types.ts'
import { lineText } from '../lib/describe.ts'
import { heatOf } from '../lib/explain.ts'
import { MARKETS } from '../lib/model/markets.ts'
import { formatPercent } from '../lib/odds.ts'
import { HeatTip } from './HeatGrid.tsx'
import { PickList } from './SeasonWeeks.tsx'
import heatStyles from './HeatGrid.module.css'
import styles from './BotTicket.module.css'
import ui from '../ui.module.css'

interface Focus { pick: BotPick; box: DOMRect; pinned: boolean }

interface BotTicketProps {
  /** Null while they are being worked out. */
  picks: BotPick[] | null
  games: number
  /** Picks saved before kickoff, for games that have started. They can't change any more. */
  started: Leg[]
  startsOpen: boolean
  onOpen: (prop: Prop, line: number) => void
}

/** One pick per game that is likely this week but wouldn't be in a normal one. */
export function BotTicket({ picks, games, started, startsOpen, onOpen }: BotTicketProps) {
  const [focus, setFocus] = useState<Focus | null>(null)
  const usedTouch = useRef(false)
  const tipId = useId()
  const hide = () => setFocus((current) => (current?.pinned ? current : null))
  const expected = picks?.reduce((sum, { chance }) => sum + chance, 0) ?? 0

  return (
    <section className={ui.card} aria-label="CogoBongo Bot Ticket">
      <details open={startsOpen}>
        <summary className={styles.title}><h2>🤖 CogoBongo Bot Ticket</h2></summary>
        <div className={ui.tight}>
          <p className={ui.muted}>One pick per game that's likely this week but out of the ordinary for the player. Hover a pick to see why, or tap it on a phone.</p>
          {started.length > 0 && <div className={ui.tight}><h3>Started</h3><PickList legs={started} /></div>}
          {games > 0 && started.length > 0 && <h3>Still to come</h3>}
          {games === 0 ? null : picks === null ? <p role="status" className={ui.muted}>Working out the picks…</p> : picks.length === 0 ? <p>Nothing stands out in the games left this week.</p> : (
            <>
              <ul className={styles.picks}>
                {picks.map((pick) => {
                  const { prop, line, chance } = pick
                  const show = (target: HTMLElement, pinned: boolean) => setFocus({ pick, box: target.getBoundingClientRect(), pinned })
                  return (
                    <li key={prop.key}>
                      <button
                        type="button" className={styles.pick} aria-describedby={focus?.pick === pick ? tipId : undefined}
                        onPointerEnter={(event) => { if (event.pointerType !== 'touch') show(event.currentTarget, false) }}
                        onPointerLeave={hide}
                        onPointerDown={(event) => { usedTouch.current = event.pointerType === 'touch' }}
                        onFocus={(event) => { if (!usedTouch.current) show(event.currentTarget, false) }}
                        onBlur={hide}
                        onKeyDown={(event) => { if (event.key === 'Escape') setFocus(null) }}
                        // A finger can't hover, so the first tap explains and the button inside opens the player.
                        onClick={(event) => { if (usedTouch.current) show(event.currentTarget, true); else { setFocus(null); onOpen(prop, line) } }}
                      >
                        <span className={styles.name}><b>{prop.player.name}</b> {lineText(prop.market, line)}</span>
                        <span className={heatStyles.chip} data-heat={heatOf(chance).level}>{formatPercent(chance)}</span>
                        <small>{prop.player.team} {prop.isHome ? 'vs' : 'at'} {prop.opponent.abbreviation} · {prop.player.position} · averages {prop.average.toFixed(1)}{prop.market === 'td' && ` ${MARKETS.td.unit}s`}</small>
                      </button>
                    </li>
                  )
                })}
              </ul>
              <p className={ui.muted}>About {Math.round(expected)} of {picks.length} should hit.{games > picks.length && ` Nothing stands out in the other ${games - picks.length === 1 ? 'game' : `${games - picks.length} games`}.`} Click a pick for the player's full history.</p>
            </>
          )}
        </div>
      </details>
      {focus && (
        <HeatTip
          id={tipId} beside usual={focus.pick.usual} focus={{ prop: focus.pick.prop, line: focus.pick.line, box: focus.box, pinned: focus.pinned }}
          onOpen={() => { onOpen(focus.pick.prop, focus.pick.line); setFocus(null) }} onClose={() => setFocus(null)}
        />
      )}
    </section>
  )
}
