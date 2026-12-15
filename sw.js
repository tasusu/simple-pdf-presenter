// LIVE_DEV, CACHE and ASSETS are supplied by the production build.
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)))
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('folio-static-') && key !== CACHE) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  const path = url.pathname === '/' ? '/index.html' : url.pathname
  if (!ASSETS.includes(path)) return
  const cached = () => caches.match(path, { cacheName: CACHE, ignoreVary: true })
  // Keep hot reload when Vite is running. Offline, avoid all Vite client imports.
  if (LIVE_DEV && request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(cached))
  } else {
    event.respondWith(cached().then(hit => hit || fetch(request)))
  }
})
