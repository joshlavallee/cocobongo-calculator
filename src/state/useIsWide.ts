import { useSyncExternalStore } from 'react'

/** Matches the width where the page gains its side column. */
const wide = window.matchMedia('(min-width: 1100px)')

function subscribe(listener: () => void) {
  wide.addEventListener('change', listener)
  return () => wide.removeEventListener('change', listener)
}

export const useIsWide = () => useSyncExternalStore(subscribe, () => wide.matches)
