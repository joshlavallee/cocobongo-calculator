import { useId, useState } from 'react'
import { formatMoney, formatPercent, parlayProbability } from '../lib/odds.ts'
import { lineText } from '../lib/describe.ts'
import { heatOf } from '../lib/explain.ts'
import { FIT } from '../lib/model/candidates.ts'
import { MARKETS } from '../lib/model/markets.ts'
import { chanceOfReaching } from '../lib/model/projection.ts'
import { GROUP_STAKE } from '../lib/tickets.ts'
import { isSameLeg, setSlip, useBoxed, useSlip, type SlipLeg } from '../state/slip.ts'
import type { Game } from '../types.ts'
import { Icon } from './icons.tsx'
import heatStyles from './HeatGrid.module.css'
import styles from './Slip.module.css'
import ui from '../ui.module.css'

const chanceOf = ({ market, position, mean, line }: SlipLeg): number | null => {
  const fit = FIT[`${market}:${position}`]
  return fit ? chanceOfReaching(fit, mean, line) : null
}
const gameName = (game: Game) => `${game.away.abbreviation} at ${game.home.abbreviation}`

/** A place to plan the call's picks. It stays in this browser; the real ticket comes from the repository. */
export function Slip({ games }: { games: Game[] }) {
  const boxedIds = useBoxed()
  const legs = useSlip()
  const [isOpen, setIsOpen] = useState(false)
  const bodyId = useId()
  const chance = parlayProbability(legs.map(chanceOf))
  const sharesGame = new Set(legs.map((leg) => leg.eventId)).size < legs.length

  return (
    <aside className={styles.slip} data-open={isOpen} aria-label="Your ticket">
      <button
        type="button"
        className={`${ui.primary} ${styles.toggle}`}
        aria-expanded={isOpen}
        aria-controls={bodyId}
        onClick={() => setIsOpen(!isOpen)}
      >
        {isOpen ? 'Close ticket' : `Your ticket (${legs.length})`}
      </button>
      <div id={bodyId} className={`${styles.body} ${ui.stack}`}>
        <h2>Your ticket</h2>
        <Coverage games={games} legs={legs} boxedIds={boxedIds} />
        {legs.length === 0 && <p className={ui.muted}>Add picks from the games, or start from the suggested ticket.</p>}
        {legs.length > 0 && (
          <>
            <ul className={styles.legs}>
              {legs.map((leg) => <SlipLegRow key={`${leg.eventId}-${leg.playerId}-${leg.market}`} leg={leg} />)}
            </ul>
            <dl className={styles.totals}>
              <dt>Chance every pick hits</dt>
              <dd>{formatPercent(chance)}</dd>
              <dt>Fair payout at that chance</dt>
              <dd>{chance === null ? '–' : formatMoney(GROUP_STAKE / chance)}</dd>
            </dl>
            <p className={ui.muted}>
              The chance multiplies each leg as if they were unrelated. It is an estimate, and small
              errors grow with every leg.
            </p>
            {sharesGame && (
              <p className={ui.warn}>
                Two picks share a game, so their results are linked and the real chance differs a little.
              </p>
            )}
            <div>
              <button type="button" className={ui.button} onClick={() => setSlip(() => [])}>Clear</button>
            </div>
          </>
        )}
      </div>
    </aside>
  )
}

/** One chip per game, so a forgotten game stands out before the call ends. */
function Coverage({ games, legs, boxedIds }: { games: Game[]; legs: SlipLeg[]; boxedIds: readonly string[] }) {
  const upcoming = games.filter((game) => game.state === 'pre')
  if (upcoming.length === 0) return null
  const states = upcoming.map((game) => {
    const picks = legs.filter((leg) => leg.eventId === game.id).length
    return { game, picks, state: picks > 0 ? 'picked' : boxedIds.includes(game.id) ? 'boxed' : 'open' }
  })
  const open = states.filter(({ state }) => state === 'open').length
  return (
    <div className={ui.tight}>
      <p className={ui.muted}>{open === 0 ? 'Every game is picked or boxed.' : `${open} of ${upcoming.length} games still open.`}</p>
      <ul className={styles.coverage}>
        {states.map(({ game, picks, state }) => (
          <li key={game.id} data-state={state}>
            {state === 'boxed' && <Icon name="box" size={13} />}
            {gameName(game)}
            {picks > 1 && ` ×${picks}`}
            <span className="visually-hidden"> {state}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function SlipLegRow({ leg }: { leg: SlipLeg }) {
  const chance = chanceOf(leg)
  const lines = [...new Set([...MARKETS[leg.market].columns, leg.line])].sort((first, second) => first - second)
  const change = (changes: Partial<SlipLeg>) =>
    setSlip((legs) => legs.map((other) => (isSameLeg(other, leg) ? { ...other, ...changes } : other)))

  return (
    <li className={styles.leg}>
      <div className={styles.legHead}>
        <div>
          <b>{leg.playerName}</b> <span className={ui.muted}>{leg.teamAbbreviation} vs {leg.opponentAbbreviation}</span>
        </div>
        <span className={styles.legChance}>
          {chance !== null && <span className={heatStyles.chip} data-heat={heatOf(chance).level}>{formatPercent(chance)}</span>}
          <button
            type="button" className={styles.remove} aria-label={`Remove ${leg.playerName}, ${lineText(leg.market, leg.line)}`}
            onClick={() => setSlip((legs) => legs.filter((other) => !isSameLeg(other, leg)))}
          >
            ✕
          </button>
        </span>
      </div>
      <div>
        <select aria-label={`Line for ${leg.playerName}`} value={leg.line} onChange={(event) => change({ line: Number(event.target.value) })}>
          {lines.map((line) => <option key={line} value={line}>{line}+ {MARKETS[leg.market].short}</option>)}
        </select>
      </div>
    </li>
  )
}
