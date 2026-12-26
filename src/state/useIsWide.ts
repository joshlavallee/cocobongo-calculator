import { useSyncExternalStore } from 'react'

function mediaHook(query: string) {
  const media = window.matchMedia(query)
  const subscribe = (listener: () => void) => {
    media.addEventListener('change', listener)
    return () => media.removeEventListener('change', listener)
  }
  return () => useSyncExternalStore(subscribe, () => media.matches)
}

/** Matches the width where the page gains its side column. */
export const useIsWide = mediaHook('(min-width: 1100px)')
/** Matches the width where the games on Past Tickets become a carousel. */
export const useIsPhone = mediaHook('(max-width: 760px)')
