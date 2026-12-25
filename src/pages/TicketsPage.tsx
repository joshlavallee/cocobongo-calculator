import { useState } from 'react'
import { ImportTicket } from '../components/ImportTicket.tsx'
import { TicketCard } from '../components/TicketCard.tsx'
import { SAMPLE_TICKET } from '../lib/sampleTicket.ts'
import { encodeTicket } from '../lib/shareLink.ts'
import { dataStore, useAppData, useGroupTickets } from '../state/data.ts'
import { useAutoGrade } from '../state/useAutoGrade.ts'
import type { Ticket } from '../types.ts'
import gridStyles from './WeekPage.module.css'
import ui from '../ui.module.css'

export default function TicketsPage() {
  const { tickets } = useAppData()
  const { failed } = useGroupTickets()
  const { waiting, isFetching, error, refetch } = useAutoGrade()
  const [shared, setShared] = useState<{ link: string; copied: boolean } | null>(null)
  const newestFirst = tickets.toSorted((first, second) => second.season - first.season || second.seasonType - first.seasonType || second.week - first.week || second.createdAt.localeCompare(first.createdAt))
  const hasSample = tickets.some((ticket) => ticket.id === SAMPLE_TICKET.id)

  const share = async (ticket: Ticket) => {
    const link = `${window.location.href.split('#')[0]}#/share/${encodeTicket(ticket)}`
    const copied = await navigator.clipboard.writeText(link).then(() => true, () => false)
    setShared({ link, copied })
  }

  return (
    <div className={ui.stack}>
      <div className={ui.between}>
        <div>
          <h2>Tickets</h2>
          <p className={ui.muted} role="status">
            {waiting === 0
              ? 'Results fill in by themselves after each game.'
              : isFetching
                ? 'Checking results…'
                : `Waiting on ${waiting} ${waiting === 1 ? 'game' : 'games'}.`}
          </p>
        </div>
        {waiting > 0 && (
          <button type="button" className={ui.button} disabled={isFetching} onClick={() => refetch()}>
            Check now
          </button>
        )}
      </div>
      {error && <p role="alert" className={ui.warn}>{error.message} Will try again shortly.</p>}
      {failed && <p role="alert" className={ui.warn}>Some of the group's tickets couldn't be loaded. Reload to try again.</p>}
      {shared && (
        <div className={`${ui.card} ${ui.tight}`}>
          <label className={ui.field}>
            <span role="status">
              {shared.copied ? 'Link copied. Anyone with it can see this ticket.' : 'Copy this link to share the ticket.'}
            </span>
            <input readOnly value={shared.link} onFocus={(event) => event.target.select()} />
          </label>
        </div>
      )}
      <ImportTicket />
      {tickets.length === 0 && (
        <p>No tickets yet. <a href="#/">Pick some players</a> to build the first one.</p>
      )}
      <div className={gridStyles.games}>
        {newestFirst.map((ticket) => <TicketCard key={ticket.id} ticket={ticket} onShare={share} />)}
      </div>
      {!hasSample && (
        <details className={ui.card}>
          <summary>Import the old week 13 entry</summary>
          <div className={ui.tight}>
            <p>
              The first version shipped with one 2025 ticket (Mahomes, McCaffrey, Lamb). It looks like
              sample data, so it isn't counted unless you add it. It would show as a $10 loss.
            </p>
            <div>
              <button
                type="button"
                className={ui.button}
                onClick={() =>
                  dataStore.update((data) => ({ ...data, tickets: [...data.tickets, SAMPLE_TICKET] }))
                }
              >
                Add it
              </button>
            </div>
          </div>
        </details>
      )}
    </div>
  )
}
