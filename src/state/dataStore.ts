import type { AppData } from '../types.ts'
import { DEFAULT_ALGORITHM, DEFAULT_BUY_IN, parseAppData } from '../lib/validate.ts'
import type { StorageAdapter } from './storage.ts'

export const DEFAULT_DATA: AppData = {
  version: 1,
  tickets: [],
  // Order carried over from the original weekAssignments.json.
  members: ['Josh', 'Fortin', 'Andy', 'Blake', 'Jeff', 'James', 'Deshy', 'Matty'],
  rotation: {},
  startingBankroll: 0,
  tripGoal: null,
  buyIn: DEFAULT_BUY_IN,
  algorithm: DEFAULT_ALGORITHM,
}

export type DataChange = (data: AppData) => AppData

export interface DataStore {
  ready: Promise<void>
  getSnapshot(): AppData
  subscribe(listener: () => void): () => void
  /** Saves first, then updates the screen, so nothing looks saved when it isn't. */
  update(change: DataChange): Promise<void>
}

export function createDataStore(storage: StorageAdapter): DataStore {
  let data = DEFAULT_DATA
  const listeners = new Set<() => void>()
  let queue: Promise<unknown> = Promise.resolve()

  const show = (next: AppData) => {
    data = next
    listeners.forEach((listener) => listener())
  }

  /** Unreadable data stops the app from starting rather than being overwritten with an empty set. */
  const readSaved = async (): Promise<AppData> => {
    const saved = await storage.read()
    if (saved === null) return DEFAULT_DATA
    const parsed = parseAppData(saved)
    if (!parsed) throw new Error('Your saved data could not be read. It has not been changed.')
    return parsed
  }

  const ready = readSaved().then(show)
  // Reported by the component that waits on `ready`.
  ready.catch(() => {})
  storage.subscribe((value) => {
    const parsed = parseAppData(value)
    if (parsed) show(parsed)
  })

  return {
    ready,
    getSnapshot: () => data,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    update(change) {
      // One at a time and from the latest saved copy, so quick edits or a second tab can't erase each other.
      const result = queue.then(async () => {
        const next = change(await readSaved())
        await storage.write(next)
        show(next)
      })
      queue = result.catch(() => {})
      return result
    },
  }
}
