import { createContext, use, useMemo, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { bumsQuery } from '../api/queries.ts'
import { judge, type Verdicts } from '../lib/bums.ts'
import { useBotTickets, useGroupTickets, usePersonalTickets } from './tickets.ts'

const BumsContext = createContext<Verdicts | null>(null)

/** Judges everyone once, for every label on the page. Without the file, the labels are simply missing. */
export function BumsProvider({ children }: { children: ReactNode }) {
  const { tickets } = useGroupTickets()
  const { tickets: botTickets } = useBotTickets()
  const { tickets: personal } = usePersonalTickets()
  const { data } = useQuery(bumsQuery)
  const verdicts = useMemo(() => (data ? judge(data, tickets, [...botTickets, ...personal]) : null), [data, tickets, botTickets, personal])
  return <BumsContext value={verdicts}>{children}</BumsContext>
}

/** Null until the plays have loaded. */
export const useBums = () => use(BumsContext)
