/**
 * Import this first in anything GitHub runs. One dropped connection used to stop a whole publish, so downloads are tried again.
 * Only downloads: sending something twice could post a message twice.
 */
const TRIES = 4
const once = globalThis.fetch
const pause = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds))

globalThis.fetch = async (input, init) => {
  if ((init?.method ?? (input instanceof Request ? input.method : 'GET')) !== 'GET') return once(input, init)
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await once(input, init)
      if (response.status >= 500 && attempt < TRIES) { await response.body?.cancel(); await pause(attempt * 1000); continue }
      // Read here, so a connection lost halfway through counts too.
      const body = await response.arrayBuffer()
      return new Response(body.byteLength > 0 ? body : null, { status: response.status, statusText: response.statusText, headers: response.headers })
    } catch (error) {
      if (attempt === TRIES || init?.signal?.aborted) throw error
      await pause(attempt * 1000)
    }
  }
}
