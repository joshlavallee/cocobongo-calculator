import { useSyncExternalStore } from 'react'

export interface Route { page: 'week' | 'tickets' | 'stats' | 'research' | 'group' }

export function parseRoute(hash: string): Route {
  const [page = ''] = hash.replace(/^#\/?/, '').split('/')
  return page === 'tickets' || page === 'stats' || page === 'research' || page === 'group' ? { page } : { page: 'week' }
}

const subscribe = (listener: () => void) => {
  window.addEventListener('hashchange', listener)
  return () => window.removeEventListener('hashchange', listener)
}

export function useRoute(): Route {
  return parseRoute(useSyncExternalStore(subscribe, () => window.location.hash))
}
