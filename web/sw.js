// server/worker.mjs replaces the next line with the cache name and the list of app files.
const { cache, files, onDemand } = { cache: 'piepen-dev', files: [], onDemand: [] }
self.addEventListener('install', (e) =>
  e.waitUntil(caches.open(cache).then((c) => c.addAll(files))),
)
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
const local = (path) => new URL('.' + path, self.registration.scope).href
self.addEventListener('fetch', (e) => {
  const url = e.request.url
  // App files come from the network when possible, so an update shows at once.
  if (files.some((f) => new URL(f, self.registration.scope).href === url))
    e.respondWith(fetch(e.request).catch(() => caches.match(e.request)))
  // Icons only change with a new cache name, so a stored copy is used first.
  else if (e.request.method === 'GET' && onDemand.some((p) => url.startsWith(local(p))))
    e.respondWith(
      caches.open(cache).then(async (c) => {
        const stored = await c.match(e.request)
        if (stored) return stored
        const res = await fetch(e.request)
        if (res.ok) await c.put(e.request, res.clone())
        return res
      }),
    )
})
self.addEventListener('push', (e) => {
  const alerts = e.data?.json()?.alerts || []
  const body = alerts.includes('test')
    ? 'Benachrichtigungen sind aktiv.'
    : [
        alerts.includes('price') ? 'Ein Vertrag wurde teurer.' : '',
        alerts.includes('expense') ? 'Ungewöhnliche Ausgabe erkannt.' : '',
        alerts.includes('consentEnding') ? 'Eine Bankfreigabe endet bald.' : '',
        alerts.includes('consentEnded') ? 'Eine Bankfreigabe ist beendet.' : '',
      ]
        .filter(Boolean)
        .join(' ')
  const page = alerts.includes('price')
    ? 'contracts'
    : alerts.some((a) => a.startsWith('consent'))
      ? 'accounts'
      : 'transactions'
  e.waitUntil(
    self.registration.showNotification('Piepen', {
      body,
      icon: '/piepen-192.png',
      data: { url: '/#' + page },
    }),
  )
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  e.waitUntil(self.clients.openWindow(e.notification.data.url))
})
