import { useSyncExternalStore } from 'react'

export type Route =
  | { page: 'week' | 'tickets' | 'stats' | 'research' | 'group' }
  | { page: 'share'; payload: string }

export function parseRoute(hash: string): Route {
  const [page = '', payload = ''] = hash.replace(/^#\/?/, '').split('/')
  if (page === 'share') return { page, payload }
  return page === 'tickets' || page === 'stats' || page === 'research' || page === 'group' ? { page } : { page: 'week' }
}

const subscribe = (listener: () => void) => {
  window.addEventListener('hashchange', listener)
  return () => window.removeEventListener('hashchange', listener)
}

export function useRoute(): Route {
  return parseRoute(useSyncExternalStore(subscribe, () => window.location.hash))
}
