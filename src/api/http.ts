/** Ends a request that never answers, as when a phone sleeps in the middle of one. Until it ends, the page waits for it and never asks again. */
export const giveUpAfter = (time: number, signal?: AbortSignal) => AbortSignal.any([AbortSignal.timeout(time), ...(signal ? [signal] : [])])

export async function fetchJson(url: string, signal?: AbortSignal, cache: RequestCache = 'default'): Promise<unknown> {
  const response = await fetch(url, { signal: signal ?? null, cache })
  if (!response.ok) throw new Error(`Request failed (${response.status})`)
  return response.json()
}
