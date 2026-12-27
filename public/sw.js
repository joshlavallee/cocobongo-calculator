/* Keeps the site opening without a connection, with whatever was loaded last. Fresh files always win when there is one. */
const PAGES = 'pages-1'
const FILES = 'files-1'
const SCORES = 'scores-1'
const KEEP = { [FILES]: 90, [SCORES]: 60 }
const SCORE_HOSTS = ['site.api.espn.com', 'site.web.api.espn.com', 'raw.githubusercontent.com', 'api.open-meteo.com']

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  const current = [PAGES, FILES, SCORES]
  await Promise.all((await caches.keys()).filter((name) => !current.includes(name)).map((name) => caches.delete(name)))
  await self.clients.claim()
})()))

/** A time in the address only stops browsers from reusing an old copy, so it isn't part of what is saved. */
const keyFor = (url) => { const key = new URL(url); key.searchParams.delete('at'); return key.href }

async function save(name, key, response) {
  if (!response.ok) return
  const cache = await caches.open(name)
  await cache.put(key, response)
  const saved = await cache.keys()
  if (KEEP[name] && saved.length > KEEP[name]) await Promise.all(saved.slice(0, saved.length - KEEP[name]).map((entry) => cache.delete(entry)))
}

async function freshFirst(event, name, key) {
  try {
    const response = await fetch(event.request)
    event.waitUntil(save(name, key, response.clone()).catch(() => undefined))
    return response
  } catch (error) {
    const saved = await (await caches.open(name)).match(key)
    if (saved) return saved
    throw error
  }
}

async function savedFirst(event, name, key) {
  const saved = await (await caches.open(name)).match(key)
  if (saved) return saved
  const response = await fetch(event.request)
  event.waitUntil(save(name, key, response.clone()).catch(() => undefined))
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  const isOurs = url.origin === self.location.origin && url.href.startsWith(self.registration.scope)
  if (request.mode === 'navigate' && isOurs) event.respondWith(freshFirst(event, PAGES, self.registration.scope))
  // Built files have their contents in their names, so a saved one is never out of date.
  else if (isOurs && url.pathname.includes('/assets/')) event.respondWith(savedFirst(event, FILES, request.url))
  else if (isOurs) event.respondWith(freshFirst(event, FILES, keyFor(request.url)))
  else if (SCORE_HOSTS.includes(url.hostname)) event.respondWith(freshFirst(event, SCORES, keyFor(request.url)))
})
