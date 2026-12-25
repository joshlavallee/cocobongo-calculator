import { useOptimistic, useState, useTransition, type ReactNode } from 'react'
import { formatMoney, formatPercent, parlayProbability } from '../lib/odds.ts'
import { potentialPayout, ticketNet, ticketResult } from '../lib/tickets.ts'
import { dataStore } from '../state/data.ts'
import { PickResult } from './PickResult.tsx'
import type { LegResult, Ticket, TicketResult } from '../types.ts'
import styles from './TicketCard.module.css'
import ui from '../ui.module.css'

const RESULT: Record<TicketResult, { label: string; tone: string | undefined }> = {
  win: { label: 'Won', tone: ui.good },
  loss: { label: 'Lost', tone: ui.bad },
  pending: { label: 'Pending', tone: ui.warn },
  push: { label: 'Refunded', tone: ui.muted },
}

const LEG_RESULTS: { value: LegResult; label: string }[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'hit', label: 'Hit' },
  { value: 'miss', label: 'Missed' },
  { value: 'void', label: 'Void' },
]

const ORIGIN = { app: null, shared: 'Shared with you', sample: 'Sample data', group: null }

/** Choosing Pending hands the leg back to automatic checking. */
function withManualResult(ticket: Ticket, legId: string, result: LegResult): Ticket {
  return {
    ...ticket,
    legs: ticket.legs.map((leg) =>
      leg.id === legId
        ? { ...leg, result, resultSource: result === 'pending' ? null : 'manual', needsReview: false }
        : leg,
    ),
  }
}

export function TicketSummary({ ticket, children }: { ticket: Ticket; children?: ReactNode }) {
  const result = ticketResult(ticket.legs)
  const { label, tone } = RESULT[result]
  const net = ticketNet(ticket)
  const payout = potentialPayout(ticket)
  return (
    <>
      <div className={ui.between}>
        <h3>{ticket.seasonType === 3 ? 'Playoffs round' : 'Week'} {ticket.week}, {ticket.season}</h3>
        <span className={ui.row}>
          {ORIGIN[ticket.origin] && <span className={`${ui.tag} ${ui.muted}`}>{ORIGIN[ticket.origin]}</span>}
          <span className={`${ui.tag} ${tone}`}>{label}</span>
        </span>
      </div>
      <p>
        {formatMoney(ticket.stake)}{ticket.isBonus && ' in bonus bets'} {payout === null ? 'staked' : `to win ${formatMoney(payout)}`}
        {result === 'win' && payout !== null && <b className={ui.good}>, profit {formatMoney(net)}</b>}
        {result === 'loss' && <b className={ui.bad}>, lost {formatMoney(Math.abs(net))}</b>}
      </p>
      <p className={ui.muted}>
        Estimated chance when picked:{' '}
        {formatPercent(parlayProbability(ticket.legs.map((leg) => leg.modelProbability)))}
      </p>
      {(ticket.contributors.length > 0 || ticket.boxed.length > 0) && (
        <p className={ui.muted}>
          {ticket.contributors.length > 0 && `${ticket.contributors.length} people in at ${formatMoney(ticket.stake / ticket.contributors.length)}. `}
          {ticket.boxed.length > 0 && `Boxed: ${ticket.boxed.join(', ')}.`}
        </p>
      )}
      {children}
    </>
  )
}

export function TicketCard({ ticket, onShare }: { ticket: Ticket; onShare: (ticket: Ticket) => void }) {
  const [shown, showResult] = useOptimistic(
    ticket,
    (current, change: { legId: string; result: LegResult }) =>
      withManualResult(current, change.legId, change.result),
  )
  const isGroup = ticket.origin === 'group'
  const [, startTransition] = useTransition()
  const [isConfirming, setIsConfirming] = useState(false)
  const [problem, setProblem] = useState('')

  const save = (change: (tickets: Ticket[]) => Ticket[]) =>
    dataStore.update((data) => ({ ...data, tickets: change(data.tickets) })).catch((error: Error) => {
      setProblem(`Not saved. ${error.message}`)
    })

  const chooseResult = (legId: string, result: LegResult) =>
    startTransition(async () => {
      showResult({ legId, result })
      await save((tickets) =>
        tickets.map((saved) => (saved.id === ticket.id ? withManualResult(saved, legId, result) : saved)),
      )
    })

  return (
    <article className={styles.card}>
      <TicketSummary ticket={shown}>
        <ul>
          {shown.legs.map((leg) => (
            <li key={leg.id} className={isGroup ? styles.pick : styles.leg}>
              <PickResult leg={leg} />
              {!isGroup && <select
                aria-label={`Result for ${leg.playerName}`}
                value={leg.result}
                onChange={(event) => chooseResult(leg.id, event.target.value as LegResult)}
              >
                {LEG_RESULTS.map(({ value, label }) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>}
            </li>
          ))}
        </ul>
      </TicketSummary>
      {!isGroup && potentialPayout(ticket) === null && (
        <form className={ui.formGrid} action={(form) => {
          const payout = Number(form.get('payout'))
          if (payout > 0) save((tickets) => tickets.map((saved) => (saved.id === ticket.id ? { ...saved, quotedPayout: payout } : saved)))
        }}>
          <label className={ui.field}>What a win pays ($)<input name="payout" type="number" min="0.01" step="0.01" required /></label>
          <button type="submit" className={ui.button}>Save payout</button>
        </form>
      )}
      <div className={ui.row}>
        <button type="button" className={ui.button} onClick={() => onShare(ticket)}>Share</button>
        {!isGroup && (isConfirming ? (
          <>
            <button
              type="button"
              className={ui.danger}
              onClick={() => save((tickets) => tickets.filter((saved) => saved.id !== ticket.id))}
            >
              Delete for good
            </button>
            <button type="button" className={ui.button} onClick={() => setIsConfirming(false)}>Keep</button>
          </>
        ) : (
          <button type="button" className={ui.button} onClick={() => setIsConfirming(true)}>Delete</button>
        ))}
      </div>
      {problem && <p role="alert" className={ui.bad}>{problem}</p>}
    </article>
  )
}
