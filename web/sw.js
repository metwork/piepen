// server/files.mjs fills the next line in with the cache name and the list of app files.
const { cache, files, onDemand } = { cache: 'piepen-dev', files: [], onDemand: [] }
self.addEventListener('install', (e) =>
  e.waitUntil(caches.open(cache).then((c) => c.addAll(files))),
)
// Open pages need the files of their own version. So a new one only takes over when they are closed
// or when one of them asks for it and then loads itself again.
self.addEventListener('message', (e) => {
  if (e.data === 'takeOver') self.skipWaiting()
})
self.addEventListener('activate', (e) =>
  e.waitUntil(
    Promise.all([
      self.clients.claim(),
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter(
                (k) => (k.startsWith('piepen-') || k.startsWith('finanzmomo-')) && k !== cache,
              )
              .map((k) => caches.delete(k)),
          ),
        ),
    ]),
  ),
)
const address = (path) => new URL(path, self.registration.scope).href
const app = new Set(files.map(address))
const stored = (request) =>
  caches
    .open(cache)
    .then((c) => c.match(request, { ignoreVary: true }))
    .catch(() => {})
self.addEventListener('fetch', (e) => {
  const url = e.request.url.split('#')[0]
  // The app starts from the device. web/ui/update.mjs notices when the server has another version.
  if (app.has(url)) e.respondWith(stored(e.request).then((res) => res || fetch(e.request)))
  // Icons are stored when they are first shown.
  else if (
    e.request.method === 'GET' &&
    onDemand.some((path) => url.startsWith(address('.' + path)))
  )
    e.respondWith(
      stored(e.request).then(async (res) => {
        if (res) return res
        const fresh = await fetch(e.request)
        if (fresh.ok) await caches.open(cache).then((c) => c.put(e.request, fresh.clone()))
        return fresh
      }),
    )
})
self.addEventListener('push', (e) => {
  const { body } = e.data.json()
  // The news on the start page say what it is about.
  e.waitUntil(
    self.registration.showNotification('Piepen', {
      body,
      icon: '/piepen-192.png',
      data: { url: '/#overview' },
    }),
  )
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  e.waitUntil(self.clients.openWindow(e.notification.data.url))
})
