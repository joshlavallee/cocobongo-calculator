export async function fetchJson(url: string, signal?: AbortSignal, cache: RequestCache = 'default'): Promise<unknown> {
  const response = await fetch(url, { signal: signal ?? null, cache })
  if (!response.ok) throw new Error(`Request failed (${response.status})`)
  return response.json()
}
