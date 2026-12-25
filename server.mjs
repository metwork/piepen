import { createTrainer } from './server/training.mjs'
import { historyRanges, syncIntervals } from './shared/engine.mjs'
import { languages } from './shared/language.mjs'
import { openStore } from './server/store.mjs'
import { access, ensureSetup, languageOf, pushService } from './server/access.mjs'
import { RequestError } from './server/errors.mjs'
import { banking, client, validBackfill, vault } from './server/bank.mjs'
import { checkAccess } from './server/bank-access.mjs'
import { logError } from './server/log.mjs'
import { visitor } from './server/visitor.mjs'
import { serviceWorker } from './server/worker.mjs'
import { existsSync, readdirSync } from 'node:fs'
import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { pipeline } from 'node:stream'
import { setTimeout as delay } from 'node:timers/promises'
import { createGunzip, createGzip } from 'node:zlib'
// Only files found here at startup can be requested. Everything in web/ and shared/ is public.
const assets = new Map([['/', new URL('./web/index.html', import.meta.url)]])
for (const [prefix, folder] of [
  ['/', 'web/'],
  ['/ui/', 'web/ui/'],
  ['/styles/', 'web/styles/'],
  ['/banks/', 'web/banks/'],
  ['/shops/', 'web/shops/'],
  ['/shared/', 'shared/'],
  ['/shared/languages/', 'shared/languages/'],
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
  throw Error('Invalid FM_ORIGIN')
let bank, db, auth, push, trainer
let delivery // The latest push delivery
const send = (alerts) => {
  delivery = push.notify(alerts).catch((e) => logError('Push failed', e, 'warn'))
}
// Fetching goes on after the request that started it was answered.
const inBackground = (fetching, failed) =>
  fetching.catch((e) => {
    // Another fetch is still running. The next check follows within a minute.
    if (e.message !== 'busy') logError(failed, e, 'warn')
  })
const historyRange = () => db.read('historyRange', '1y')
const syncInterval = () => db.read('syncInterval', '8h')
const callback = origin + '/callback'
let ask // Sends a request to Enable Banking
// Opens the bank connections. A new access takes the place of the one before while they are open.
function openBank({ id, key }, store) {
  ask = client(id, key)
  if (bank) return
  bank = banking(
    (...request) => ask(...request),
    store || db.bankStore(),
    callback,
    historyRange,
    syncInterval,
    () => languageOf(db),
  )
  const tick = () => inBackground(bank.sync(), 'Bank sync incomplete')
  tick()
  setInterval(tick, 60000).unref()
}
// An access in .env takes precedence over one that was set up in the app.
const accessInEnv = !!(EB_APP_ID && EB_KEY_FILE)
let setupLink = null
if (FM_KEY || EB_APP_ID || EB_KEY_FILE) {
  if (!FM_KEY || FM_KEY.length < 32) throw Error('FM_KEY is missing')
  db = openStore(process.env.FM_DATA || 'data', FM_KEY, send, () => trainer.queue())
  trainer = createTrainer(db)
  auth = access(db, origin)
  setupLink = ensureSetup(db, origin)
  // The setup of a new installation includes the bank access.
  if (!db.version('password')) db.put('bankStep', true)
  push = pushService(db, process.env.FM_CONTACT || 'mailto:admin@example.org')
  if (accessInEnv) {
    const legacy =
      !db.version('bank') && existsSync('.finanzmomo.enc')
        ? (await vault('.finanzmomo.enc', FM_KEY)).data
        : null
    const store = db.bankStore(legacy)
    if (legacy) store.save()
    openBank({ id: EB_APP_ID, key: await readFile(EB_KEY_FILE) }, store)
  } else if (db.read('bankAccess')?.ready) openBank(db.read('bankAccess'))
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
    bank?.reminders().then(
      (alerts) => alerts.length && send(alerts),
      (e) => logError('Consent reminder failed', e),
    )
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
const bankActions = new Set([
  'banks',
  'connect',
  'renew',
  'disconnect',
  'sync',
  'opened',
  'status',
  'excludeBank',
  'describeAccount',
])
const isOffered = (choices, value) => typeof value === 'string' && Object.hasOwn(choices, value)
const bankErrors = {
  busy: 'A bank sync is already running. Please try again later.',
  'not connected': 'This account is no longer connected.',
  'consent expired': 'The consent has expired. Renew it under “Accounts”.',
  'Enable Banking HTTP 503': 'The bank service is temporarily unavailable.',
  'Enable Banking HTTP 429': 'The limit for syncs has been reached. Please try again later.',
}
// Tells known reasons. The log only gets those and the status of an answer, never other text.
function bankFailure(e, title, other) {
  const known = Object.hasOwn(bankErrors, e.message)
  const safe = known || /^Enable Banking HTTP \d{3}$/.test(e.message)
  logError(title, Error(safe ? e.message : 'Bank download failed'), 'warn')
  return failure(known ? bankErrors[e.message] : other, 502)
}
// The bank sends the person back to /callback. The cookie shows that it is the same browser.
function toBank(res, { url, nonce }) {
  res.setHeader(
    'Set-Cookie',
    'fm_state=' +
      nonce +
      '; Path=/callback; HttpOnly; SameSite=Lax; Max-Age=900' +
      (base.protocol === 'https:' ? '; Secure' : ''),
  )
  return { url }
}
// API actions after sign-in. Each receives the parsed request body.
const handlers = {
  save(args) {
    if (!db.commit(args.state, args.version))
      return failure(
        'The data has been updated in the meantime. Please enter your change again.',
        409,
      )
    return {
      version: db.version(),
      mlStats: args.state.mlStats,
      clearModel: db.version() !== args.version + 1 || !args.state.rows.some((r) => r.ml),
    }
  },
  backup() {
    const { name, bytes } = db.backup()
    return { name, content: bytes.toString('base64') }
  },
  'last-backup': () => ({ at: db.lastBackup() }),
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
  state(args, req) {
    const { links = [], progress = null } = bank?.snapshot() || {}
    const version = db.version()
    return {
      version,
      language: languageOf(db),
      historyRange: historyRange(),
      syncInterval: syncInterval(),
      openingRefresh: db.read('openingRefresh', true),
      attended: !!visitor(req),
      state: version === args.version ? undefined : db.read('finance'),
      unseen: db.unseen(),
      links,
      progress,
      bank: !!bank,
      accessInEnv,
      publicKey: push.publicKey,
    }
  },
  // New bookings stay marked on all devices until one of them has listed them.
  seen({ bookings }) {
    if (!Array.isArray(bookings) || bookings.some((key) => typeof key !== 'string'))
      return failure('Invalid transactions.', 400)
    db.markSeen(bookings)
    return { ok: true }
  },
  language(args) {
    if (!isOffered(languages, args.language)) return failure('Invalid setting.', 400)
    db.put('language', args.language)
    return { ok: true }
  },
  'history-range'(args) {
    if (!isOffered(historyRanges(), args.range)) return failure('Invalid period.', 400)
    db.put('historyRange', args.range)
    return { ok: true }
  },
  'sync-interval'(args) {
    if (!isOffered(syncIntervals(), args.interval)) return failure('Invalid interval.', 400)
    db.put('syncInterval', args.interval)
    return { ok: true }
  },
  'opening-refresh'(args) {
    if (typeof args.enabled !== 'boolean') return failure('Invalid setting.', 400)
    db.put('openingRefresh', args.enabled)
    return { ok: true }
  },
  // Without arguments it checks the stored access again.
  async 'check-bank-access'(args) {
    if (accessInEnv)
      return failure('The access is set on the server in the file .env. Change it there.', 409)
    const result = await checkAccess(db, args, callback)
    if (result.ready) openBank(db.read('bankAccess'))
    return result
  },
  'skip-bank-access'() {
    db.put('bankStep', false)
    return { ok: true }
  },
  async backfill(args, req) {
    if (!validBackfill(args.range)) return failure('Invalid period.', 400)
    if (!bank) return failure('Enable Banking is not set up yet.', 503)
    try {
      return await bank.backfill(args.id, args.range, visitor(req))
    } catch (e) {
      return bankFailure(
        e,
        'Backfill failed',
        'Older transactions could not be loaded. Check the bank consent or choose a shorter period.',
      )
    }
  },
  async describeAccount(args, req) {
    try {
      return await bank.describe(args.id, visitor(req))
    } catch (e) {
      return bankFailure(
        e,
        'Account details failed',
        'The bank provides no further details at the moment.',
      )
    }
  },
  banks: (args) => bank.list(args.country),
  connect: async (args, req, res) => toBank(res, await bank.start(args.name, args.country)),
  renew: async (args, req, res) => toBank(res, await bank.renew(args.id)),
  excludeBank(args) {
    const { links } = bank.snapshot()
    const state = db.read('finance') || { accounts: [], rows: [], tags: {}, cycles: {} }
    if (
      !links.some((l) => l.accounts.some((a) => a.id === args.id)) ||
      state.accounts.some((a) => a.id === args.id)
    )
      return failure('The account is already imported or no longer connected.', 409)
    state.excludedBankIds = [...new Set([...(state.excludedBankIds || []), args.id])]
    db.commit(state, db.version())
    return { ok: true }
  },
  async disconnect(args) {
    await bank.disconnect(args.id)
    return { ok: true }
  },
  // Answers at once. The device follows the progress through its status, so a lost connection
  // hides nothing, and a second device joins the sync that is already running.
  sync(args, req) {
    if (args.failedOnly !== undefined && typeof args.failedOnly !== 'boolean')
      return failure('Invalid sync mode.', 400)
    inBackground(bank.sync(true, args.failedOnly === true, visitor(req)), 'Bank sync failed')
    return bank.status()
  },
  opened(args, req) {
    if (db.read('openingRefresh', true))
      inBackground(bank.opened(visitor(req)), 'Bank sync on opening failed')
    return bank.status()
  },
  status: () => bank.status(),
}
// Requests are small, except for the whole state and the new bookings of a long absence.
const sizeLimits = new Map([
  ['save', 25000000],
  ['seen', 1000000],
])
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
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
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
        inBackground(bank.connected(visitor(req)), 'Bank sync after consent failed')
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
      const json = (obj, status = 200) => {
        const text = JSON.stringify(obj)
        res.statusCode = status
        res.setHeader('Content-Type', 'application/json')
        // The whole state is large and shrinks to a fifth.
        if (text.length < 10000 || !/\bgzip\b/.test(req.headers['accept-encoding']))
          return res.end(text)
        res.setHeader('Content-Encoding', 'gzip')
        const packed = createGzip()
        packed.pipe(res)
        packed.end(text)
      }
      if (req.method !== 'POST' || req.headers.origin !== origin)
        return json({ error: 'Invalid request.' }, 403)
      if (!db)
        return path === '/api/session'
          ? json({ managed: false })
          : json({ error: 'The server is not set up yet.' }, 503)
      const action = path.slice(5)
      // auth.route checks sessions for its own actions.
      const accessRoute = auth.actions.has(action)
      const handler = Object.hasOwn(handlers, action) ? handlers[action] : null
      if (!accessRoute && !handler) return json({}, 404)
      if (!accessRoute && !auth.session(req)) return json({ error: 'Please sign in again.' }, 401)
      if (bankActions.has(action) && !bank)
        return json({ error: 'Enable Banking is not set up yet.' }, 503)
      try {
        let raw = ''
        let args
        const packed = req.headers['content-encoding'] === 'gzip'
        const body = packed ? pipeline(req, createGunzip(), () => {}) : req
        body.setEncoding('utf8')
        try {
          for await (const part of body) {
            raw += part
            if (raw.length > (sizeLimits.get(action) ?? 65536))
              return json({ error: 'Too much data.' }, 413)
          }
          args = JSON.parse(raw)
        } catch {
          return json({ error: 'Invalid request.' }, 400)
        }
        if (accessRoute) {
          const answer = await auth.route(action, args, req, res)
          if (action === 'session') answer.bankStep = !bank && db.read('bankStep', false)
          return json(answer)
        }
        const result = await handler(args, req, res)
        return result instanceof Reply ? json(result.body, result.status) : json(result)
      } catch (e) {
        if (e instanceof Reply) return json(e.body, e.status)
        if (e instanceof RequestError) return json({ error: e.message, values: e.values }, e.status)
        // The name comes from the URL, so only harmless characters reach the log.
        const name = action.replace(/[^\w-]/g, '?').slice(0, 40)
        if (accessRoute) logError('Sign-in rejected (' + name + ')', e, 'warn')
        else logError('Request ' + name + ' failed', e)
        return accessRoute
          ? json({ error: 'Sign-in failed.' }, 403)
          : json(
              { error: 'The request failed. Please check the server and its configuration.' },
              502,
            )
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
