const cache = 'piepen-v80'
const files = [
  './',
  './index.html',
  './styles/base.css',
  './styles/components.css',
  './styles/forecast.css',
  './styles/motion.css',
  './styles/navigation.css',
  './styles/transactions.css',
  './styles/settings.css',
  './styles/category-picker.css',
  './styles/statements.css',
  './app.mjs',
  './ui/accounts.mjs',
  './ui/account-order.mjs',
  './ui/actions.mjs',
  './ui/analysis.mjs',
  './ui/bank-icons.mjs',
  './ui/categories.mjs',
  './ui/category-picker.mjs',
  './ui/chart.mjs',
  './ui/contracts.mjs',
  './ui/dom.mjs',
  './ui/preferences.mjs',
  './ui/render.mjs',
  './ui/settings.mjs',
  './ui/state.mjs',
  './ui/sync.mjs',
  './ui/transactions.mjs',
  './shared/engine.mjs',
  './shared/categories.mjs',
  './shared/category-names.mjs',
  './shared/password-rule.mjs',
  './shared/contracts.mjs',
  './shared/dates.mjs',
  './shared/purchases.mjs',
  './shared/forecast.mjs',
  './shared/ledger.mjs',
  './shared/merge.mjs',
  './shared/migrations.mjs',
  './shared/rows.mjs',
  './shared/classifier.mjs',
  './logos.mjs',
  './bank-list.mjs',
  './bank-files.mjs',
  './shop-files.mjs',
  './payment-providers.mjs',
  './shared/merchants.mjs',
  './app.webmanifest',
  './piepen-48.png',
  './piepen-180.png',
  './piepen-192.png',
  './icon.png',
]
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
self.addEventListener('fetch', (e) => {
  if (files.some((f) => new URL(f, self.registration.scope).href === e.request.url))
    e.respondWith(fetch(e.request).catch(() => caches.match(e.request)))
})
self.addEventListener('push', (e) => {
  const alerts = e.data?.json()?.alerts || []
  const body = alerts.includes('test')
    ? 'Benachrichtigungen sind aktiv.'
    : [
        alerts.includes('price') ? 'Ein Vertrag wurde teurer.' : '',
        alerts.includes('expense') ? 'Ungewöhnliche Ausgabe erkannt.' : '',
      ]
        .filter(Boolean)
        .join(' ')
  e.waitUntil(
    self.registration.showNotification('Piepen', {
      body,
      icon: '/piepen-192.png',
      data: { url: alerts.includes('price') ? '/#verträge' : '/#buchungen' },
    }),
  )
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  e.waitUntil(self.clients.openWindow(e.notification.data.url))
})
