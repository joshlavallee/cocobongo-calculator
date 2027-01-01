import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchJson, giveUpAfter } from './http.ts'

describe('giveUpAfter', () => {
  afterEach(() => vi.unstubAllGlobals())
  // A request that never answers, as when a phone sleeps in the middle of one.
  const stuck = (_url: string, { signal }: RequestInit) => new Promise((_resolve, reject) => { signal?.addEventListener('abort', () => reject(signal.reason as Error)) })

  it('ends a request that never answers', async () => {
    vi.stubGlobal('fetch', stuck)
    await expect(fetchJson('https://example.com', giveUpAfter(20))).rejects.toThrow(/time/i)
  })
  it('still stops when the page no longer needs the answer', async () => {
    vi.stubGlobal('fetch', stuck)
    const page = new AbortController()
    const request = fetchJson('https://example.com', giveUpAfter(60_000, page.signal))
    page.abort(new Error('not needed'))
    await expect(request).rejects.toThrow('not needed')
  })
})
