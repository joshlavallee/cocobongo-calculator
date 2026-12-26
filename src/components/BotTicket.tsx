import { useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { BOT_STYLE_IDS, BOT_STYLES, botTicket, type BotPick, type BotStyle } from '../lib/model/bot.ts'
import type { Prop } from '../lib/model/candidates.ts'
import type { Game, Leg } from '../types.ts'
import { splitByProgress } from '../lib/botHistory.ts'
import { lineText } from '../lib/describe.ts'
import { heatOf } from '../lib/explain.ts'
import { groupByKickoff, kickoffLabel } from '../lib/kickoffs.ts'
import { MARKETS } from '../lib/model/markets.ts'
import { formatPercent } from '../lib/odds.ts'
import { BumTag } from './Bums.tsx'
import { DueTag } from './Due.tsx'
import { Fold } from './Fold.tsx'
import { HeatTip } from './HeatGrid.tsx'
import { PickList } from './SeasonWeeks.tsx'
import heatStyles from './HeatGrid.module.css'
import styles from './BotTicket.module.css'
import propStyles from './props.module.css'
import ui from '../ui.module.css'

interface Focus { pick: BotPick; box: DOMRect; pinned: boolean }

interface BotTicketProps {
  /** What each game offers. Null while that is being worked out. */
  props: Prop[][] | null
  games: number
  /** Best Bet picks saved before kickoff, for games that have started. They can't change any more. */
  started: Leg[]
  /** This week's games, to tell which of those are over. */
  weekGames: Game[]
  startsOpen: boolean
  onOpen: (prop: Prop, line: number) => void
}

/** The bot's ticket, in the style of your choice. Only Best Bet is saved and scored against us. */
export function BotTicket({ props, games, started, weekGames, startsOpen, onOpen }: BotTicketProps) {
  const [style, setStyle] = useState<BotStyle>('best')
  const picks = useMemo(() => props && botTicket(props, style), [props, style])
  const [focus, setFocus] = useState<Focus | null>(null)
  const usedTouch = useRef(false)
  const tipId = useId()
  const hide = () => setFocus((current) => (current?.pinned ? current : null))
  const isBest = style === 'best'
  const { playing, complete } = splitByProgress(started, weekGames)
  const expected = picks?.reduce((sum, { chance }) => sum + chance, 0) ?? 0

  const ahead = picks === null ? <p role="status" className={ui.muted}>Working out the picks…</p> : picks.length === 0 ? <p>Nothing stands out in the games left this week.</p> : (
    <>
      {groupByKickoff(picks, ({ prop }) => prop.game.kickoff).map(({ kickoff, items }) => (
        <div key={kickoff}>
          <h4 className={styles.time}>{kickoffLabel(kickoff)}</h4>
          <ul className={styles.picks}>
            {items.map((pick) => {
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
                    <span className={styles.name}><b>{prop.player.name}</b> <BumTag playerId={prop.player.id} tip="none" /> <DueTag due={prop.due} market={prop.market} tip="none" /> {lineText(prop.market, line)}</span>
                    <span className={heatStyles.chip} data-heat={heatOf(chance).level}>{formatPercent(chance)}</span>
                    <small>{prop.player.team} {prop.isHome ? 'vs' : 'at'} {prop.opponent.abbreviation} · {prop.player.position} · averages {prop.average.toFixed(1)}{prop.market === 'td' && ` ${MARKETS.td.unit}s`}</small>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
      <p className={ui.muted}>About {expected < 1 ? 'one or none' : Math.round(expected)} of {picks.length} should hit.{style !== 'multiTd' && games > picks.length && ` Nothing stands out in the other ${games - picks.length === 1 ? 'game' : `${games - picks.length} games`}.`} Click a pick for the player's full history.</p>
    </>
  )

  return (
    <section className={ui.card} aria-label="CogoBongo Bot Ticket">
      <details open={startsOpen}>
        <summary className={styles.title}><h2>🤖 CogoBongo Bot Ticket</h2></summary>
        <div className={ui.tight}>
          <div className={`${propStyles.segments} ${styles.styles}`} role="group" aria-label="Kind of ticket">
            {BOT_STYLE_IDS.map((id) => <button key={id} type="button" aria-pressed={style === id} onClick={() => { setStyle(id); setFocus(null) }}>{BOT_STYLES[id].label}</button>)}
          </div>
          <p className={ui.muted}>{BOT_STYLES[style].description} Hover a pick to see why, or tap it on a phone.</p>
          {isBest && <StartedPicks title="In progress" legs={playing} />}
          {games > 0 && (isBest && started.length > 0 ? <PickFold title="Yet to kick off">{ahead}</PickFold> : ahead)}
          {isBest && <StartedPicks title="Complete" legs={complete} />}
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

function StartedPicks({ title, legs }: { title: string; legs: Leg[] }) {
  if (legs.length === 0) return null
  return (
    <PickFold title={title}>
      {groupByKickoff(legs, ({ kickoff }) => kickoff).map(({ kickoff, items }) => <div key={kickoff}><h4 className={styles.time}>{kickoffLabel(kickoff)}</h4><PickList legs={items} /></div>)}
    </PickFold>
  )
}

function PickFold({ title, children }: { title: string; children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(true)
  return <Fold className={styles.section} title={title} isOpen={isOpen} onToggle={() => setIsOpen(!isOpen)}><div className={ui.tight}>{children}</div></Fold>
}
