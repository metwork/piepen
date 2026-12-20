import { createTrainer } from './server/training.mjs'
import { historyRanges } from './shared/engine.mjs'
import { openStore } from './server/store.mjs'
import { access, pushService } from './server/access.mjs'
import { banking, client, vault } from './server/bank.mjs'
import { logError } from './server/log.mjs'
import { existsSync, readdirSync } from 'node:fs'
import http from 'node:http'
import { readFile } from 'node:fs/promises'
// Only files found here at startup can be requested. Everything in web/ and shared/ is public.
const assets = new Map([
  ['/', new URL('./web/index.html', import.meta.url)],
  [
    '/passkeys.js',
    new URL('./node_modules/@simplewebauthn/browser/dist/bundle/index.umd.min.js', import.meta.url),
  ],
])
for (const [prefix, folder] of [
  ['/', 'web/'],
  ['/ui/', 'web/ui/'],
  ['/shared/', 'shared/'],
])
  for (const entry of readdirSync(new URL(folder, import.meta.url), { withFileTypes: true }))
    if (entry.isFile())
      assets.set(prefix + entry.name, new URL(folder + entry.name, import.meta.url))
const types = {
  html: 'text/html',
  mjs: 'text/javascript',
  js: 'text/javascript',
  css: 'text/css',
  svg: 'image/svg+xml',
  png: 'image/png',
  webmanifest: 'application/manifest+json',
}
if (existsSync('.env')) process.loadEnvFile('.env')
const { EB_APP_ID, EB_KEY_FILE, FM_TOKEN, FM_KEY, FM_PORT = '5173' } = process.env
const origin = process.env.FM_ORIGIN || 'http://127.0.0.1:' + FM_PORT
const base = new URL(origin)
if (
  base.origin !== origin ||
  (!['127.0.0.1', 'localhost'].includes(base.hostname) && base.protocol !== 'https:')
)
  throw Error('Ungültiger FM_ORIGIN')
let bank, db, auth, push, trainer
const historyRange = () => db.read('historyRange', '1y')
if (FM_TOKEN || FM_KEY || EB_APP_ID || EB_KEY_FILE) {
  if (!FM_TOKEN || FM_TOKEN.length < 32 || !FM_KEY || FM_KEY === FM_TOKEN)
    throw Error('Bitte FM_KEY und FM_TOKEN separat konfigurieren.')
  db = openStore(
    process.env.FM_DATA || 'data',
    FM_KEY,
    (alerts) => push.notify(alerts).catch((e) => logError('Push fehlgeschlagen', e, 'warn')),
    () => trainer.queue(),
  )
  trainer = createTrainer(db)
  auth = access(db, origin, FM_TOKEN)
  push = pushService(db, process.env.FM_CONTACT || 'mailto:admin@example.org')
  if (EB_APP_ID && EB_KEY_FILE) {
    const legacy =
      !db.version('bank') && existsSync('.finanzmomo.enc')
        ? (await vault('.finanzmomo.enc', FM_KEY)).data
        : null
    const store = db.bankStore(legacy)
    if (legacy) store.save()
    bank = banking(
      client(EB_APP_ID, await readFile(EB_KEY_FILE)),
      store,
      origin + '/callback',
      historyRange,
    )
    const tick = () =>
      bank.sync().catch((e) => logError('Bankabruf nicht abgeschlossen', e, 'warn'))
    tick()
    setInterval(tick, 60000).unref()
  }
  const daily = () => {
    try {
      trainer.daily()
    } catch (e) {
      logError('Category training unavailable', e, 'warn')
    }
    try {
      db.capture()
    } catch (e) {
      logError('Prognose konnte nicht gespeichert werden', e)
    }
    try {
      if (db.version()) db.backup(true)
    } catch (e) {
      logError('Automatisches Backup fehlgeschlagen', e)
    }
  }
  daily()
  setInterval(daily, 3600000).unref()
}
http
  .createServer(async (req, res) => {
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    )
    if (req.headers.host !== base.host || !req.url.startsWith('/')) return res.writeHead(403).end()
    const [path, query] = req.url.split('?')
    if (path === '/callback') {
      const q = new URLSearchParams(query)
      let result = 'error'
      try {
        const nonce = req.headers.cookie?.match(/(?:^|; *)fm_state=([^;]+)/)?.[1]
        await bank.finish(q.get('state'), nonce, q.get('code'))
        result = 'connected'
        bank.sync().catch((e) => logError('Bankabruf nach Freigabe fehlgeschlagen', e, 'warn'))
      } catch (e) {
        logError('Bankfreigabe nicht abgeschlossen', e, 'warn')
      }
      return res
        .writeHead(303, {
          Location: '/#' + result,
          'Set-Cookie': 'fm_state=; Path=/callback; Max-Age=0; HttpOnly; SameSite=Lax',
        })
        .end()
    }
    if (path.startsWith('/api/')) {
      const json = (obj, status = 200) =>
        res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(obj))
      if (req.method !== 'POST' || req.headers.origin !== origin)
        return json({ error: 'Ungültige Anfrage.' }, 403)
      if (!db)
        return path === '/api/session'
          ? json({ managed: false })
          : json({ error: 'Server noch nicht eingerichtet.' }, 503)
      const action = path.slice(5)
      const accessRoute = [
        'session',
        'login',
        'logout',
        'register-options',
        'register-finish',
        'authenticate-options',
        'authenticate-finish',
      ].includes(action)
      if (!accessRoute && !auth.session(req)) return json({ error: 'Bitte erneut anmelden.' }, 401)
      try {
        let raw = ''
        req.setEncoding('utf8')
        for await (const part of req) {
          raw += part
          if (raw.length > (action === 'save' ? 25000000 : 65536))
            return json({ error: 'Datenmenge zu groß.' }, 413)
        }
        const args = JSON.parse(raw)
        if (accessRoute || ['passkeys', 'remove-passkey', 'logout-all'].includes(action))
          return json(await auth.route(action, args, req, res))
        if (action === 'save') {
          if (!db.commit(args.state, args.version))
            return json(
              {
                error: 'Die Daten wurden inzwischen aktualisiert. Bitte Änderung erneut eingeben.',
              },
              409,
            )
          return json({
            version: db.version(),
            mlStats: args.state.mlStats,
            clearModel: db.version() !== args.version + 1 || !args.state.rows.some((r) => r.ml),
          })
        }
        if (action === 'train') {
          if (args.version !== db.version())
            return json({ error: 'Daten wurden geändert. Bitte aktualisieren.' }, 409)
          await trainer.train()
          return json({ ok: true })
        }
        if (action === 'backup') {
          const { name, bytes } = db.backup()
          return json({ name, content: bytes.toString('base64') })
        }
        if (action === 'subscribe') {
          push.subscribe(args)
          return json({ ok: true })
        }
        if (action === 'unsubscribe') {
          push.remove(args.endpoint)
          return json({ ok: true })
        }
        if (action === 'test-push') {
          await push.notify(['test'], args.endpoint)
          return json({ ok: true })
        }
        if (action === 'state') {
          const { links = [], busy = false } = bank?.snapshot() || {}
          const version = db.version()
          return json({
            version,
            training: trainer.status(),
            historyRange: historyRange(),
            state: version === args.version ? undefined : db.read('finance'),
            links,
            busy,
            bank: !!bank,
            publicKey: push.publicKey,
          })
        }
        if (action === 'history-range' || action === 'backfill') {
          if (typeof args.range !== 'string' || !Object.hasOwn(historyRanges, args.range))
            return json({ error: 'Ungültiger Abrufzeitraum.' }, 400)
          if (action === 'history-range') {
            db.put('historyRange', args.range)
            return json({ ok: true })
          }
          if (!bank) return json({ error: 'Enable Banking ist noch nicht eingerichtet.' }, 503)
          try {
            return json(await bank.backfill(args.id, args.range))
          } catch (e) {
            logError('Nachladen fehlgeschlagen', e, 'warn')
            const errors = {
              Beschäftigt: 'Ein Bankabruf läuft bereits. Bitte später erneut versuchen.',
              'Konto nicht verbunden': 'Dieses Konto ist nicht mehr verbunden.',
              'Zustimmung abgelaufen':
                'Die Freigabe ist abgelaufen. Bitte die Bank erneut verbinden.',
              'Enable Banking HTTP 429':
                'Das Abruflimit ist erreicht. Bitte später erneut versuchen.',
            }
            return json(
              {
                error: Object.hasOwn(errors, e.message)
                  ? errors[e.message]
                  : 'Nachladen fehlgeschlagen. Prüfe die Bankfreigabe oder wähle einen kürzeren Zeitraum.',
              },
              502,
            )
          }
        }
        if (!bank) return json({ error: 'Enable Banking ist noch nicht eingerichtet.' }, 503)
        if (path === '/api/banks') return json(await bank.list(args.country))
        if (path === '/api/connect') {
          const { url, nonce } = await bank.start(args.name, args.country)
          res.setHeader(
            'Set-Cookie',
            'fm_state=' +
              nonce +
              '; Path=/callback; HttpOnly; SameSite=Lax; Max-Age=900' +
              (base.protocol === 'https:' ? '; Secure' : ''),
          )
          return json({ url })
        }
        if (path === '/api/disconnect') await bank.disconnect(args.id)
        else if (path === '/api/sync') {
          if (args.failedOnly !== undefined && typeof args.failedOnly !== 'boolean')
            return json({ error: 'Ungültiger Abrufmodus.' }, 400)
          try {
            return json({ ok: true, ...(await bank.sync(true, args.failedOnly === true)) })
          } catch (e) {
            if (e.message === 'Beschäftigt')
              return json({ error: 'Ein Bankabruf läuft bereits.' }, 409)
            throw e
          }
        } else if (path !== '/api/status') return json({}, 404)
        return json({ ok: true })
      } catch (e) {
        // The name comes from the URL, so only harmless characters reach the log.
        const name = action.replace(/[^\w-]/g, '?').slice(0, 40)
        if (accessRoute) logError('Anmeldung abgelehnt (' + name + ')', e, 'warn')
        else logError('Anfrage ' + name + ' fehlgeschlagen', e)
        return accessRoute
          ? json({ error: 'Anmeldung oder Passkey-Prüfung fehlgeschlagen.' }, 403)
          : json({ error: 'Anfrage fehlgeschlagen. Bitte Server und Konfiguration prüfen.' }, 502)
      }
    }

    const file = assets.get(path)
    if (!file) return res.writeHead(404).end()
    try {
      const data = await readFile(file)
      res
        .writeHead(200, {
          'Content-Type': types[path.split('.').pop()] || types.html,
          'Cache-Control': 'no-cache',
        })
        .end(data)
    } catch (e) {
      logError('Statische Datei nicht lesbar', e)
      res.writeHead(404).end()
    }
  })
  .listen(+FM_PORT, process.env.FM_BIND || '127.0.0.1', () => console.log(origin))
