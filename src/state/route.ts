import { useSyncExternalStore } from 'react'

const PAGES = ['week', 'research', 'stats', 'tickets', 'bums', 'group', 'playbook', 'model'] as const
export interface Route {
  page: (typeof PAGES)[number]
  /** A part of the page to go to, such as one Playbook lesson. */
  section: string | undefined
}

export function parseRoute(hash: string): Route {
  const [name, section] = hash.replace(/^#\/?/, '').split('/')
  return { page: PAGES.find((page) => page === name) ?? 'week', section }
}

const subscribe = (listener: () => void) => {
  window.addEventListener('hashchange', listener)
  return () => window.removeEventListener('hashchange', listener)
}

export function useRoute(): Route {
  return parseRoute(useSyncExternalStore(subscribe, () => window.location.hash))
}
