/**
 * Where saved data lives. Async on purpose, so a hosted backend can replace
 * the browser version without touching the rest of the app.
 */
export interface StorageAdapter {
  read(): Promise<unknown>
  write(value: unknown): Promise<void>
  /** Calls back when another tab changes the data. Returns a function that stops listening. */
  subscribe(onChange: (value: unknown) => void): () => void
}

export function browserStorage(key: string): StorageAdapter {
  return {
    async read() {
      const saved = localStorage.getItem(key)
      return saved === null ? null : JSON.parse(saved)
    },
    async write(value) {
      localStorage.setItem(key, JSON.stringify(value))
    },
    subscribe(onChange) {
      const listener = (event: StorageEvent) => {
        if (event.key === key && event.newValue) onChange(JSON.parse(event.newValue))
      }
      window.addEventListener('storage', listener)
      return () => window.removeEventListener('storage', listener)
    },
  }
}
