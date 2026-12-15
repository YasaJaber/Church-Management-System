// Cache only the public Next.js attendance shell and its hashed assets.
// Authenticated API calls, images and all other pages stay on the network.
const prefix = 'attendance-shell-'
const cacheName = prefix + new URL(self.location.href).searchParams.get('build')
const route = '/attendance/'

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const page = await fetch(route, { cache: 'no-store', credentials: 'omit' })
    if (!page.ok || page.redirected) throw new Error('Attendance page unavailable')
    const html = await page.clone().text()
    const assets = Array.from(html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+\.(?:js|css))"/g), match => match[1])
    if (!assets.some(path => path.includes('/app/attendance/'))) throw new Error('Missing attendance bundle')
    const cache = await caches.open(cacheName)
    await cache.addAll([...new Set(assets)])
    await cache.put(route, page)
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (request.mode === 'navigate' && url.pathname === route) {
    event.respondWith(fetch(request).catch(async () => (await caches.open(cacheName)).match(route)))
  } else if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith((async () => (await (await caches.open(cacheName)).match(request)) || fetch(request))())
  }
})
