import { useState } from 'react'
import type { PersonalTicket } from '../lib/personalTickets.ts'
import { usePersonalTickets } from '../state/tickets.ts'
import { BoostTag } from './BoostTag.tsx'
import { Fold } from './Fold.tsx'
import { PersonalTicketRow } from './PersonalTicketRow.tsx'
import styles from '../pages/TicketsPage.module.css'
import ui from '../ui.module.css'

/** Everyone's entries in the shared $5 pool for one week. The list starts open and each ticket starts closed. */
export function Donations({ tickets }: { tickets: PersonalTicket[] }) {
  const { members } = usePersonalTickets()
  const [isOpen, setIsOpen] = useState(true)
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  if (tickets.length === 0) return null
  const toggle = (id: string) => {
    const next = new Set(open)
    if (!next.delete(id)) next.add(id)
    setOpen(next)
  }
  const nameOf = (owner: string) => members.find(({ id }) => id === owner)?.name ?? 'Someone'
  return (
    <Fold title="Personal $5 Donations 💰" note={`${tickets.length} ${tickets.length === 1 ? 'ticket' : 'tickets'}`} isOpen={isOpen} onToggle={() => setIsOpen(!isOpen)}>
      <div className={ui.tight}>
        <p className={ui.muted}>If one of these wins, everyone who entered splits it. They don't count in the group's record.</p>
        <ul className={styles.list}>
          {tickets.map((ticket) => (
            <PersonalTicketRow key={ticket.id} ticket={ticket} title={<><b>{nameOf(ticket.owner)}</b> <BoostTag boost={ticket.boost} /></>} isOpen={open.has(ticket.id)} onToggle={() => toggle(ticket.id)} />
          ))}
        </ul>
      </div>
    </Fold>
  )
}
