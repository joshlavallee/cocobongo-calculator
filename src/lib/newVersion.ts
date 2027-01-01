/* A home screen app can stay open for days, running the code it started with. */

/** The built file a page runs. Its name changes whenever the code does. */
export const scriptIn = (html: string): string | null => /assets\/(index-[\w-]+\.js)/.exec(html)?.[1] ?? null

/** `tried` is the version the last reload was for, so one that doesn't arrive isn't asked for forever. */
export const shouldReload = (running: string | null, latest: string | null, tried: string | null) =>
  running !== null && latest !== null && latest !== running && latest !== tried

const TRIED = 'coco-bongo:reloaded-for'

/** When someone comes back to the page, and never while they are using it, loads the newest version if there is one. */
export function updateOnReturn(address: string) {
  const running = scriptIn(document.documentElement.innerHTML)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    void (async () => {
      try {
        const response = await fetch(address, { cache: 'no-store', signal: AbortSignal.timeout(15_000) })
        const latest = response.ok ? scriptIn(await response.text()) : null
        if (!shouldReload(running, latest, sessionStorage.getItem(TRIED))) return
        sessionStorage.setItem(TRIED, latest!)
        location.reload()
      } catch { /* No connection. The next return tries again. */ }
    })()
  })
}
