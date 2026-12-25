import { useActionState } from 'react'
import { PickResult } from '../components/PickResult.tsx'
import { TicketSummary } from '../components/TicketCard.tsx'
import { decodeTicket } from '../lib/shareLink.ts'
import { dataStore } from '../state/data.ts'
import ui from '../ui.module.css'

export default function SharedTicketPage({ payload }: { payload: string }) {
  const ticket = decodeTicket(payload)
  const [status, save, isSaving] = useActionState(async () => {
    if (!ticket) return null
    try {
      await dataStore.update((data) => ({ ...data, tickets: [...data.tickets, ticket] }))
      return 'saved' as const
    } catch {
      return 'failed' as const
    }
  }, null)

  if (!ticket) {
    return (
      <section className={ui.stack}>
        <h2>This link doesn't work</h2>
        <p>The ticket in it is incomplete. Ask for the link again.</p>
      </section>
    )
  }
  return (
    <section className={ui.stack}>
      <h2>Shared ticket</h2>
      <article className={`${ui.card} ${ui.tight}`}>
        <TicketSummary ticket={ticket}>
          <ul className={ui.tight}>
            {ticket.legs.map((leg) => <li key={leg.id}><PickResult leg={leg} /></li>)}
          </ul>
        </TicketSummary>
      </article>
      {status === 'saved' ? (
        <p role="status" className={ui.good}>Saved. <a href="#/tickets">View tickets</a></p>
      ) : (
        <form action={save} className={ui.tight}>
          <p className={ui.muted}>Saving adds it to this browser's tickets and counts it in your stats.</p>
          <div><button type="submit" className={ui.primary} disabled={isSaving}>Save to my tickets</button></div>
          {status === 'failed' && <p role="alert" className={ui.bad}>It couldn't be saved.</p>}
        </form>
      )}
    </section>
  )
}
