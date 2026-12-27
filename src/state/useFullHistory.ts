import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { nflQuery, olderQuery } from '../api/queries.ts'
import { withOlder, type NflData } from '../lib/model/nflFile.ts'

/** Player history with the older games too, once they have loaded. Until then, the newest 34 games each. */
export function useFullHistory(isEnabled = true): { data: NflData | undefined; isError: boolean } {
  const { data, isError } = useQuery({ ...nflQuery, enabled: isEnabled })
  const { data: older } = useQuery({ ...olderQuery, enabled: isEnabled })
  return { data: useMemo(() => (data && older ? withOlder(data, older) : data), [data, older]), isError }
}
