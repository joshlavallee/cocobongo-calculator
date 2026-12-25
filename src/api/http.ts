export async function fetchJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(url, { signal: signal ?? null })
  if (!response.ok) throw new Error(`Request failed (${response.status})`)
  return response.json()
}
