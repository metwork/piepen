import { createTrainer } from './server/training.mjs'
import { historyRanges } from './shared/engine.mjs'
import { openStore } from './server/store.mjs'
import { access, ensureSetup, pushService } from './server/access.mjs'
import { RequestError } from './server/errors.mjs'
import { banking, client, validBackfill, vault } from './server/bank.mjs'
import { logError } from './server/log.mjs'
import { serviceWorker } from './server/worker.mjs'
import { existsSync, readdirSync } from 'node:fs'
import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
// Only files found here at startup can be requested. Everything in web/ and shared/ is public.
const assets = new Map([['/', new URL('./web/index.html', import.meta.url)]])
for (const [prefix, folder] of [
  ['/', 'web/'],
  ['/ui/', 'web/ui/'],
  ['/styles/', 'web/styles/'],
  ['/banks/', 'web/banks/'],
  ['/shops/', 'web/shops/'],
  ['/shared/', 'shared/'],
])
  for (const entry of readdirSync(new URL(folder, import.meta.url), { withFileTypes: true }))
    if (entry.isFile())
      assets.set(prefix + entry.name, new URL(folder + entry.name, import.meta.url))
const worker = serviceWorker(assets)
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
const { EB_APP_ID, EB_KEY_FILE, FM_KEY, FM_PORT = '5173' } = process.env
const origin = process.env.FM_ORIGIN || 'http://127.0.0.1:' + FM_PORT
const base = new URL(origin)
if (
  base.origin !== origin ||
  (!['127.0.0.1', 'localhost'].includes(base.hostname) && base.protocol !== 'https:')
)
  throw Error('Ungültiger FM_ORIGIN')
let bank, db, auth, push, trainer
let delivery // The latest push delivery
const historyRange = () => db.read('historyRange', '1y')
let setupLink = null
if (FM_KEY || EB_APP_ID || EB_KEY_FILE) {
  if (!FM_KEY || FM_KEY.length < 32) throw Error('Bitte FM_KEY konfigurieren.')
  db = openStore(
    process.env.FM_DATA || 'data',
    FM_KEY,
    (alerts) => {
      delivery = push.notify(alerts).catch((e) => logError('Push failed', e, 'warn'))
    },
    () => trainer.queue(),
  )
  trainer = createTrainer(db)
  auth = access(db, origin)
  setupLink = ensureSetup(db, origin)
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
    const tick = () => bank.sync().catch((e) => logError('Bank sync incomplete', e, 'warn'))
    tick()
    setInterval(tick, 60000).unref()
  }
  // Runs every hour. Each task does its work once per day and skips the other runs.
  const upkeep = () => {
    try {
      trainer.daily()
    } catch (e) {
      logError('Category training unavailable', e, 'warn')
    }
    try {
      db.capture()
    } catch (e) {
      logError('Forecast could not be saved', e)
    }
    try {
      if (db.version()) db.backup(true)
    } catch (e) {
      logError('Automatic backup failed', e)
    }
  }
  upkeep()
  setInterval(upkeep, 3600000).unref()
}
// A response with a status other than 200. Handlers return or throw it.
class Reply {
  constructor(body, status) {
    this.body = body
    this.status = status
  }
}
const failure = (error, status) => new Reply({ error }, status)
const bankActions = new Set(['banks', 'connect', 'disconnect', 'sync', 'status', 'excludeBank'])
const validRange = (range) => typeof range === 'string' && Object.hasOwn(historyRanges, range)
const backfillErrors = {
  busy: 'Ein Bankabruf läuft bereits. Bitte später erneut versuchen.',
  'not connected': 'Dieses Konto ist nicht mehr verbunden.',
  'consent expired': 'Die Freigabe ist abgelaufen. Bitte die Bank erneut verbinden.',
  'Enable Banking HTTP 503': 'Der Bankdienst ist vorübergehend nicht verfügbar.',
  'Enable Banking HTTP 429': 'Das Abruflimit ist erreicht. Bitte später erneut versuchen.',
}
// API actions after sign-in. Each receives the parsed request body.
const handlers = {
  save(args) {
    if (!db.commit(args.state, args.version))
      return failure(
        'Die Daten wurden inzwischen aktualisiert. Bitte Änderung erneut eingeben.',
        409,
      )
    return {
      version: db.version(),
      mlStats: args.state.mlStats,
      clearModel: db.version() !== args.version + 1 || !args.state.rows.some((r) => r.ml),
    }
  },
  async train(args) {
    if (args.version !== db.version())
      return failure('Daten wurden geändert. Bitte aktualisieren.', 409)
    await trainer.train()
    return { ok: true }
  },
  backup() {
    const { name, bytes } = db.backup()
    return { name, content: bytes.toString('base64') }
  },
  subscribe(args) {
    push.subscribe(args)
    return { ok: true }
  },
  unsubscribe(args) {
    push.remove(args.endpoint)
    return { ok: true }
  },
  async 'test-push'(args) {
    await push.notify(['test'], args.endpoint)
    return { ok: true }
  },
  state(args) {
    const { links = [], busy = false } = bank?.snapshot() || {}
    const version = db.version()
    return {
      version,
      training: trainer.status(),
      historyRange: historyRange(),
      state: version === args.version ? undefined : db.read('finance'),
      links,
      busy,
      bank: !!bank,
      publicKey: push.publicKey,
    }
  },
  'history-range'(args) {
    if (!validRange(args.range)) return failure('Ungültiger Abrufzeitraum.', 400)
    db.put('historyRange', args.range)
    return { ok: true }
  },
  async backfill(args) {
    if (!validBackfill(args.range)) return failure('Ungültiger Abrufzeitraum.', 400)
    if (!bank) return failure('Enable Banking ist noch nicht eingerichtet.', 503)
    try {
      return await bank.backfill(args.id, args.range)
    } catch (e) {
      logError(
        'Backfill failed',
        Error(Object.hasOwn(backfillErrors, e.message) ? e.message : 'Bank download failed'),
        'warn',
      )
      return failure(
        Object.hasOwn(backfillErrors, e.message)
          ? backfillErrors[e.message]
          : 'Nachladen fehlgeschlagen. Prüfe die Bankfreigabe oder wähle einen kürzeren Zeitraum.',
        502,
      )
    }
  },
  banks: (args) => bank.list(args.country),
  async connect(args, res) {
    const { url, nonce } = await bank.start(args.name, args.country)
    res.setHeader(
      'Set-Cookie',
      'fm_state=' +
        nonce +
        '; Path=/callback; HttpOnly; SameSite=Lax; Max-Age=900' +
        (base.protocol === 'https:' ? '; Secure' : ''),
    )
    return { url }
  },
  excludeBank(args) {
    const { links, busy } = bank.snapshot()
    if (busy) return failure('Ein Bankabruf läuft. Versuche es danach erneut.', 409)
    const state = db.read('finance') || { accounts: [], rows: [], tags: {}, cycles: {} }
    if (
      !links.some((l) => l.accounts.some((a) => a.id === args.id)) ||
      state.accounts.some((a) => a.id === args.id)
    )
      return failure('Das Konto ist bereits importiert oder nicht mehr verbunden.', 409)
    state.excludedBankIds = [...new Set([...(state.excludedBankIds || []), args.id])]
    if (!db.commit(state, args.version))
      return failure('Die Daten haben sich geändert. Bitte aktualisieren.', 409)
    return { ok: true }
  },
  async disconnect(args) {
    await bank.disconnect(args.id)
    return { ok: true }
  },
  async sync(args) {
    if (args.failedOnly !== undefined && typeof args.failedOnly !== 'boolean')
      return failure('Ungültiger Abrufmodus.', 400)
    try {
      return { ok: true, ...(await bank.sync(true, args.failedOnly === true)) }
    } catch (e) {
      if (e.message === 'busy') return failure('Ein Bankabruf läuft bereits.', 409)
      throw e
    }
  },
  status: () => ({ ok: true }),
}
const unanswered = new Set() // Responses a stop still waits for
const server = http
  .createServer(async (req, res) => {
    unanswered.add(res)
    res.once('close', () => unanswered.delete(res))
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
        bank.sync().catch((e) => logError('Bank sync after consent failed', e, 'warn'))
      } catch (e) {
        logError('Bank consent not completed', e, 'warn')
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
      // auth.route checks sessions for its own actions.
      const accessRoute = auth.actions.has(action)
      const handler = Object.hasOwn(handlers, action) ? handlers[action] : null
      if (!accessRoute && !handler) return json({}, 404)
      if (!accessRoute && !auth.session(req)) return json({ error: 'Bitte erneut anmelden.' }, 401)
      if (bankActions.has(action) && !bank)
        return json({ error: 'Enable Banking ist noch nicht eingerichtet.' }, 503)
      try {
        let raw = ''
        req.setEncoding('utf8')
        for await (const part of req) {
          raw += part
          if (raw.length > (action === 'save' ? 25000000 : 65536))
            return json({ error: 'Datenmenge zu groß.' }, 413)
        }
        let args
        try {
          args = JSON.parse(raw)
        } catch {
          return json({ error: 'Ungültige Anfrage.' }, 400)
        }
        if (accessRoute) return json(await auth.route(action, args, req, res))
        const result = await handler(args, res)
        return result instanceof Reply ? json(result.body, result.status) : json(result)
      } catch (e) {
        if (e instanceof Reply) return json(e.body, e.status)
        if (e instanceof RequestError) return json({ error: e.message }, e.status)
        // The name comes from the URL, so only harmless characters reach the log.
        const name = action.replace(/[^\w-]/g, '?').slice(0, 40)
        if (accessRoute) logError('Sign-in rejected (' + name + ')', e, 'warn')
        else logError('Request ' + name + ' failed', e)
        return accessRoute
          ? json({ error: 'Anmeldung fehlgeschlagen.' }, 403)
          : json({ error: 'Anfrage fehlgeschlagen. Bitte Server und Konfiguration prüfen.' }, 502)
      }
    }

    const file = assets.get(path)
    if (!file) return res.writeHead(404).end()
    try {
      const data = path === '/sw.js' ? worker : await readFile(file)
      res
        .writeHead(200, {
          'Content-Type': types[path.split('.').pop()] || types.html,
          'Cache-Control': 'no-cache',
        })
        .end(data)
    } catch (e) {
      logError('Static file unreadable', e)
      res.writeHead(404).end()
    }
  })
  .listen(+FM_PORT, process.env.FM_BIND || '127.0.0.1', () => {
    console.log(origin)
    if (setupLink) console.log('Setup link, valid for one hour and until it is used: ' + setupLink)
    if (process.env.FM_TOKEN)
      console.log('FM_TOKEN is no longer used and can be removed from .env.')
  })
// Docker asks for a stop with SIGTERM and kills the process ten seconds later. Until then the
// bank being fetched and running requests may finish, so nothing is lost or fetched twice.
async function stop() {
  server.close()
  const finish = async () => {
    await bank?.close()
    await Promise.all([...unanswered].map((res) => new Promise((done) => res.once('close', done))))
    await delivery
  }
  await Promise.race([finish(), delay(8000)])
  db?.close()
  process.exit()
}
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, stop)
