import { useSyncExternalStore } from 'react'
import ui from '../ui.module.css'

const subscribe = (listener: () => void) => {
  window.addEventListener('online', listener)
  window.addEventListener('offline', listener)
  return () => { window.removeEventListener('online', listener); window.removeEventListener('offline', listener) }
}

export function Offline() {
  const isOnline = useSyncExternalStore(subscribe, () => navigator.onLine)
  return isOnline ? null : <p role="status" className={ui.warn} style={{ marginBottom: '1rem' }}>You're offline. This is what was loaded last, so scores may be old.</p>
}
