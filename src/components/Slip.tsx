import { useActionState, useId, useState } from 'react'
import { formatMoney, formatPercent, parlayProbability } from '../lib/odds.ts'
import { lineText } from '../lib/describe.ts'
import { heatOf } from '../lib/explain.ts'
import { FIT } from '../lib/model/candidates.ts'
import { MARKETS } from '../lib/model/markets.ts'
import { chanceOfReaching } from '../lib/model/projection.ts'
import { dataStore, useAppData } from '../state/data.ts'
import { isSameLeg, setSlip, useBoxed, useSlip, type SlipLeg } from '../state/slip.ts'
import { useClock } from '../state/useAutoGrade.ts'
import type { Game, Ticket } from '../types.ts'
import { Icon } from './icons.tsx'
import heatStyles from './HeatGrid.module.css'
import styles from './Slip.module.css'
import ui from '../ui.module.css'

const parseMoney = (text: string): number | null => {
  const amount = Number(text)
  return text.trim() !== '' && Number.isFinite(amount) && amount > 0 ? amount : null
}

const chanceOf = ({ market, position, mean, line }: SlipLeg): number | null => {
  const fit = FIT[`${market}:${position}`]
  return fit ? chanceOfReaching(fit, mean, line) : null
}
const gameName = (game: Game) => `${game.away.abbreviation} at ${game.home.abbreviation}`

function buildTicket(legs: SlipLeg[], stake: number, quotedPayout: number | null, contributors: string[], boxed: string[]): Ticket | null {
  const first = legs.toSorted((one, other) => one.kickoff.localeCompare(other.kickoff))[0]
  const ticketLegs = legs.map((leg) => {
    return {
      id: crypto.randomUUID(),
      playerId: leg.playerId,
      playerName: leg.playerName,
      position: leg.position,
      teamAbbreviation: leg.teamAbbreviation,
      opponentAbbreviation: leg.opponentAbbreviation,
      eventId: leg.eventId,
      kickoff: leg.kickoff,
      market: leg.market,
      line: leg.line,
      actual: null,
      odds: null,
      modelProbability: chanceOf(leg),
      member: null,
      result: 'pending' as const,
      resultSource: null,
      needsReview: false,
    }
  })
  if (!first) return null
  return {
    id: crypto.randomUUID(),
    season: first.season,
    seasonType: first.seasonType,
    week: first.week,
    createdAt: new Date().toISOString(),
    stake,
    isBonus: false,
    quotedPayout,
    contributors,
    boxed,
    origin: 'app',
    legs: ticketLegs,
  }
}

export function Slip({ games }: { games: Game[] }) {
  const { members, buyIn } = useAppData()
  const boxedIds = useBoxed()
  const legs = useSlip()
  const now = useClock()
  const [isOpen, setIsOpen] = useState(false)
  const [absent, setAbsent] = useState<ReadonlySet<string>>(new Set())
  // Follows the head count until someone types a different amount.
  const [typedStake, setTypedStake] = useState<string | null>(null)
  const [quotedText, setQuotedText] = useState('')
  const bodyId = useId()

  const contributors = members.filter((member) => !absent.has(member))
  const stakeText = typedStake ?? String(buyIn * contributors.length)
  const stake = parseMoney(stakeText)
  const boxedGames = games.filter((game) => boxedIds.includes(game.id))
  const quotedPayout = parseMoney(quotedText)
  const chance = parlayProbability(legs.map(chanceOf))
  const started = legs.filter((leg) => Date.parse(leg.kickoff) <= now)
  const sharesGame = new Set(legs.map((leg) => leg.eventId)).size < legs.length

  const [message, save, isSaving] = useActionState(
    async (): Promise<{ text: string; failed: boolean }> => {
      if (stake === null) return { text: 'Enter a stake above zero.', failed: true }
      if (quotedText.trim() !== '' && quotedPayout === null) {
        return { text: 'The payout must be a number above zero.', failed: true }
      }
      if (started.length > 0) {
        return { text: `Remove players whose game has started: ${started.map((leg) => leg.playerName).join(', ')}.`, failed: true }
      }
      const ticket = buildTicket(legs, stake, quotedPayout, contributors, boxedGames.map(gameName))
      if (!ticket) return { text: 'Add a pick first.', failed: true }
      try {
        await dataStore.update((data) => ({ ...data, tickets: [...data.tickets, ticket] }))
      } catch (error) {
        return { text: `Not saved. ${error instanceof Error ? error.message : ''}`, failed: true }
      }
      setSlip(() => [])
      setQuotedText('')
      return { text: 'Ticket saved.', failed: false }
    },
    null,
  )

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
          <form action={save} className={ui.stack}>
            <ul className={styles.legs}>
              {legs.map((leg) => <SlipLegRow key={`${leg.eventId}-${leg.playerId}-${leg.market}`} leg={leg} />)}
            </ul>
            <fieldset className={styles.people}>
              <legend>Who's in at {formatMoney(buyIn)} each</legend>
              {members.map((member) => (
                <label key={member}>
                  <input
                    type="checkbox"
                    checked={!absent.has(member)}
                    onChange={(event) => {
                      const next = new Set(absent)
                      if (event.target.checked) next.delete(member)
                      else next.add(member)
                      setAbsent(next)
                      setTypedStake(null)
                    }}
                  />
                  {member}
                </label>
              ))}
            </fieldset>
            <div className={styles.pair}>
              <label className={ui.field}>
                Stake ($)
                <input inputMode="decimal" value={stakeText} onChange={(event) => setTypedStake(event.target.value)} />
              </label>
              <label className={ui.field}>
                Pays if it wins ($)
                <input
                  inputMode="decimal"
                  value={quotedText}
                  placeholder="Optional"
                  onChange={(event) => setQuotedText(event.target.value)}
                />
              </label>
            </div>
            <dl className={styles.totals}>
              <dt>Chance every pick hits</dt>
              <dd>{formatPercent(chance)}</dd>
              <dt>Fair payout at that chance</dt>
              <dd>{chance === null || stake === null ? '–' : formatMoney(stake / chance)}</dd>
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
            <div className={ui.row}>
              <button type="submit" className={ui.primary} disabled={isSaving}>
                {isSaving ? 'Saving…' : 'Save ticket'}
              </button>
              <button type="button" className={ui.button} onClick={() => setSlip(() => [])}>
                Clear
              </button>
            </div>
          </form>
        )}
        <p role="status" className={message?.failed ? ui.bad : ui.good}>
          {message?.text} {message && !message.failed && <a href="#/tickets">View tickets</a>}
        </p>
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
