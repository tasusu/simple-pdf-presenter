// LIVE_DEV, VERSION and ASSETS are supplied by Vite.
const scope = new URL(self.registration.scope)
const prefix = 'spp-static:' + encodeURIComponent(scope.pathname) + ':'
const cacheName = prefix + VERSION
const urls = new Set(ASSETS.map(file => new URL(file, scope).href))
const index = new URL('index.html', scope).href

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll([...urls])))
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      const legacyRoot = scope.pathname === '/' && /^folio-static-[a-f0-9]{64}$/.test(key)
      if (legacyRoot || (key.startsWith(prefix) && key !== cacheName)) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  url.search = ''
  url.hash = ''
  const asset = url.href === scope.href ? index : url.href
  if (!urls.has(asset)) return
  const cached = () => caches.match(asset, { cacheName, ignoreVary: true })
  // Keep hot reload when Vite is running. Offline, avoid all Vite client imports.
  if (LIVE_DEV && request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(cached))
  } else {
    event.respondWith(cached().then(hit => hit || fetch(request)))
  }
})
