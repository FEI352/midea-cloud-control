const CACHE_NAME = 'midea-web-v2'

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  )
  self.clients.claim()
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  const url = new URL(req.url)
  // Never intercept RPC, auth, or cross-origin requests
  if (
    req.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/_jau/') ||
    url.pathname.startsWith('/_auth/') ||
    url.pathname === '/healthz'
  ) {
    return
  }
  event.respondWith(
    fetch(req).catch(() => caches.match(req))
  )
})
