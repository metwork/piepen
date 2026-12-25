import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { generateVAPIDKeys, sendNotification } from 'web-push'
import { languages, translator } from '../shared/language.mjs'
import { logError } from './log.mjs'
import { RequestError } from './errors.mjs'
import {
  checkTotp,
  hashPassword,
  newTotpSecret,
  otpauthUri,
  passwordProblem,
  qrSvg,
  verifyPassword,
} from './credentials.mjs'
const random = () => randomBytes(32).toString('base64url')
const digest = (v) => createHash('sha256').update(v).digest('base64url')
const minute = 60000,
  hour = 60 * minute
const sessionLength = 12 * hour,
  rememberedLength = 30 * 24 * hour,
  setupLength = hour
// Rejected attempts before each further attempt waits, doubling up to the limit.
const freeAttempts = 5,
  maxDelay = 15 * minute
// The language of the interface. Installations from before there was a choice are in German.
export const languageOf = (db) =>
  db.read('language') ?? (db.version('password') || db.version() ? 'de' : 'en')

// A short name for the device list, derived from the browser's user agent.
export function deviceName(agent = '') {
  const browser =
    [
      ['Edge', /Edg\//],
      ['Firefox', /Firefox\//],
      ['Chrome', /Chrome\//],
      ['Safari', /Safari\//],
    ].find(([, re]) => re.test(agent))?.[0] || 'Browser'
  const system =
    [
      ['iPhone', /iPhone/],
      ['iPad', /iPad/],
      ['Android', /Android/],
      ['Windows', /Windows/],
      ['Mac', /Macintosh/],
      ['Linux', /Linux/],
    ].find(([, re]) => re.test(agent))?.[0] || ''
  return system ? browser + ' · ' + system : browser
}

// Removes password, two-factor app and every sign-in, and returns a one-time setup link.
// The reset command calls this while the server may be running; the server notices the
// new 'accessReset' record and drops the sessions it holds in memory.
export function resetAccess(db, origin, now = Date.now) {
  for (const name of ['password', 'totp', 'totpPending']) db.put(name, null)
  db.put('sessions', [])
  db.put('accessReset', { at: now() })
  return setupLink(db, origin, now)
}
function setupLink(db, origin, now) {
  const token = random()
  db.put('setup', { hash: digest('setup:' + token), until: now() + setupLength })
  return origin + '/#setup=' + token
}
// Creates a setup link when nobody can sign in yet and no valid link exists.
export function ensureSetup(db, origin, now = Date.now) {
  if (db.read('password')) return null
  const open = db.read('setup')
  if (open && open.until > now()) return null
  return setupLink(db, origin, now)
}

export function access(db, origin, now = Date.now) {
  const rpID = new URL(origin).hostname
  const load = () =>
    new Map(
      db
        .read('sessions', [])
        .map(([id, s]) => [id, typeof s === 'number' ? { until: s } : s])
        // Sessions from before a shorter limit end with that limit.
        .map(([id, s]) => [
          id,
          { ...s, until: Math.min(s.until, (s.created || 0) + rememberedLength) },
        ])
        .filter(([, s]) => s.until > now() && s.created),
    )
  // Sessions survive restarts. Only hashes are stored, so the database alone cannot sign in.
  let sessions = load()
  let resetSeen = db.version('accessReset')
  let saved = now()
  const persist = () => {
    saved = now()
    db.put('sessions', [...sessions])
  }
  // A reset from the command line empties the stored sessions; forget the ones held here too.
  function followReset() {
    const version = db.version('accessReset')
    if (version === resetSeen) return
    resetSeen = version
    sessions = load()
  }
  let failures = 0,
    blockedUntil = 0
  const cookie = origin.startsWith('https:') ? '__Host-fm_session' : 'fm_session'
  const attrs = '; Path=/; HttpOnly; SameSite=Lax' + (origin.startsWith('https:') ? '; Secure' : '')
  const password = () => db.read('password')
  const totp = () => db.read('totp')
  // A signed-in browser, whether or not the two-factor app is set up yet.
  function signedIn(req) {
    followReset()
    const id = req.headers.cookie
      ?.split('; ')
      .find((x) => x.startsWith(cookie + '='))
      ?.slice(cookie.length + 1)
    const entry = id && sessions.get(digest(id))
    if (!entry || entry.until <= now()) return
    // Last use is shown in the device list. Writing it on every request is not worth it.
    entry.seen = now()
    if (now() - saved > 10 * minute) persist()
    return id
  }
  // Only a sign-in with both factors opens the app. Older installations that have a password
  // but no app yet can only finish the app setup.
  const session = (req) => (totp() ? signedIn(req) : undefined)
  function login(req, res, remember) {
    const id = random()
    const length = remember ? rememberedLength : sessionLength
    sessions.set(digest(id), {
      until: now() + length,
      created: now(),
      seen: now(),
      device: deviceName(req.headers['user-agent']),
      remember: !!remember,
    })
    persist()
    res.setHeader('Set-Cookie', cookie + '=' + id + attrs + '; Max-Age=' + length / 1000)
    return { ok: true }
  }
  const signOut = (res) => res.setHeader('Set-Cookie', cookie + '=' + attrs + '; Max-Age=0')
  function end(keep) {
    for (const id of sessions.keys()) if (id !== keep) sessions.delete(id)
    persist()
  }
  const clean = setInterval(() => {
    followReset()
    const before = sessions.size
    for (const [id, s] of sessions) if (s.until < now()) sessions.delete(id)
    if (sessions.size !== before) persist()
  }, minute)
  clean.unref()
  // Password, two-factor codes and setup links share one brake.
  function guard() {
    if (now() >= blockedUntil) return
    const minutes = Math.ceil((blockedUntil - now()) / minute)
    throw new RequestError(
      minutes === 1
        ? 'Too many failed attempts. Please try again in one minute.'
        : 'Too many failed attempts. Please try again in {n} minutes.',
      429,
      { n: minutes },
    )
  }
  function reject(message) {
    failures++
    if (failures >= freeAttempts)
      blockedUntil = now() + Math.min(1000 * 2 ** (failures - freeAttempts), maxDelay)
    throw new RequestError(message, 403)
  }
  function checkSetup(token) {
    guard()
    const open = db.read('setup')
    const given = Buffer.from(digest('setup:' + String(token ?? '')))
    if (
      !open ||
      open.until <= now() ||
      !timingSafeEqual(given, Buffer.from(open.hash)) ||
      password()
    )
      reject(
        'This setup link is invalid or has expired. The command reset-access on the server creates a new one.',
      )
    failures = 0
  }
  async function checkPassword(given) {
    guard()
    if (!(await verifyPassword(given, password()))) reject('The password is wrong.')
  }
  // Starts or restarts an app setup. The secret only applies after a matching code.
  function startTotp() {
    const pending = { secret: newTotpSecret(), created: now() }
    db.put('totpPending', pending)
    const uri = otpauthUri(pending.secret, rpID)
    return { secret: pending.secret, uri, qr: qrSvg(uri) }
  }
  function finishTotp(code) {
    const pending = db.read('totpPending')
    if (!pending || now() - pending.created > 15 * minute)
      throw new RequestError('Please start the setup again.', 400)
    const counter = checkTotp(pending.secret, code, now())
    if (counter === null) throw new RequestError('The two-factor code is not correct.', 400)
    db.put('totp', { secret: pending.secret, last: counter })
    db.put('totpPending', null)
  }
  const actions = {
    session(args, req) {
      return {
        managed: true,
        authenticated: !!session(req),
        setup: !password(),
        twoFactor: !!totp(),
        // Signed in with the password, but the app still has to be set up.
        twoFactorMissing: !totp() && !!signedIn(req),
        language: languageOf(db),
      }
    },
    'setup-start'(args) {
      checkSetup(args.token)
      return startTotp()
    },
    async 'setup-finish'(args, req, res) {
      checkSetup(args.token)
      const problem = passwordProblem(args.password)
      if (problem) throw new RequestError(problem, 400)
      finishTotp(args.totp)
      db.put(
        'language',
        Object.keys(languages).find((id) => id === args.language) ?? languageOf(db),
      )
      db.put('password', await hashPassword(args.password))
      db.put('setup', null)
      end()
      return login(req, res, args.remember === true)
    },
    async login(args, req, res) {
      guard()
      if (!password()) throw new RequestError('Piepen is not set up yet.', 400)
      const second = totp()
      const counter = second && checkTotp(second.secret, args.totp, now(), second.last)
      if (!(await verifyPassword(args.password, password())) || (second && counter === null))
        reject('Password or two-factor code is wrong.')
      if (second) db.put('totp', { ...second, last: counter })
      failures = 0
      return login(req, res, args.remember === true)
    },
    logout(args, req, res) {
      const sid = signedIn(req)
      if (sid) sessions.delete(digest(sid))
      persist()
      signOut(res)
      return { ok: true }
    },
  }
  // Only for a browser signed in with the password, also before the app is set up.
  const pending = {
    'totp-setup': async (args) => {
      if (totp()) await checkPassword(args.password)
      return startTotp()
    },
    'totp-enable': (args) => {
      finishTotp(args.code)
      return { ok: true }
    },
  }
  // Only with both factors.
  const signedInActions = {
    access() {
      return { password: !!password(), totp: !!totp() }
    },
    devices(args, req, res, current) {
      return {
        devices: [...sessions]
          .filter(([, s]) => s.until > now())
          .map(([id, s]) => ({
            id: id.slice(0, 16),
            device: s.device,
            created: s.created ? new Date(s.created).toISOString() : null,
            seen: s.seen ? new Date(s.seen).toISOString() : null,
            until: new Date(s.until).toISOString(),
            remember: !!s.remember,
            current: id === current,
          }))
          .sort((a, b) => b.current - a.current || (b.seen || '').localeCompare(a.seen || '')),
      }
    },
    'remove-device'(args, req, res, current) {
      const id = [...sessions.keys()].find((k) => k.slice(0, 16) === String(args.id))
      if (!id) throw new RequestError('This device is no longer signed in.', 404)
      sessions.delete(id)
      persist()
      if (id === current) signOut(res)
      return { ok: true }
    },
    async 'set-password'(args, req, res, current) {
      const problem = passwordProblem(args.password)
      if (problem) throw new RequestError(problem, 400)
      guard()
      if (!(await verifyPassword(args.current, password())))
        reject('The current password is wrong.')
      db.put('password', await hashPassword(args.password))
      // Devices that knew the old password must sign in again.
      end(current)
      return { ok: true }
    },
    'logout-all'(args, req, res) {
      end()
      signOut(res)
      return { ok: true }
    },
  }
  const names = new Set([
    ...Object.keys(actions),
    ...Object.keys(pending),
    ...Object.keys(signedInActions),
  ])
  async function route(action, args, req, res) {
    if (!names.has(action)) throw new RequestError('Unknown action.', 404)
    if (Object.hasOwn(actions, action)) return actions[action](args, req, res)
    if (Object.hasOwn(pending, action)) {
      if (!signedIn(req)) throw new RequestError('Please sign in again.', 401)
      return pending[action](args, req, res)
    }
    const sid = session(req)
    if (!sid) throw new RequestError('Please sign in again.', 401)
    return signedInActions[action](args, req, res, digest(sid))
  }
  return { session, route, actions: names }
}
// What a notification says about each alert.
const news = {
  test: 'Notifications are active.',
  price: 'A contract has become more expensive.',
  expense: 'Unusual expense detected.',
  consentEnding: 'A bank consent ends soon.',
  consentEnded: 'A bank consent has ended.',
}
export function pushService(db, subject, send = sendNotification) {
  let pair = db.read('vapid')
  if (!pair) {
    pair = generateVAPIDKeys()
    db.put('vapid', pair)
  }
  const subscriptions = () => db.read('subscriptions', [])
  function subscribe(sub) {
    const url = URL.parse(String(sub?.endpoint))
    const domains = [
      'web.push.apple.com',
      'fcm.googleapis.com',
      'updates.push.services.mozilla.com',
      'notify.windows.com',
    ]
    if (
      !url ||
      url.protocol !== 'https:' ||
      url.port ||
      url.username ||
      url.password ||
      !domains.some((d) => url.hostname === d || url.hostname.endsWith('.' + d)) ||
      !sub.keys?.auth ||
      !sub.keys?.p256dh
    )
      throw new RequestError('The notification service of this browser is not supported.', 400)
    db.put('subscriptions', [...subscriptions().filter((s) => s.endpoint !== sub.endpoint), sub])
  }
  function remove(endpoint) {
    db.put(
      'subscriptions',
      subscriptions().filter((s) => s.endpoint !== endpoint),
    )
  }
  async function notify(alerts, endpoint) {
    const devices = subscriptions().filter((s) => !endpoint || s.endpoint === endpoint)
    if (endpoint && !devices.length)
      throw new RequestError('This device is not registered for notifications.', 404)
    const t = await translator(languageOf(db))
    const lines = Object.keys(news).filter((alert) => alerts.includes(alert))
    const body = lines.map((alert) => t(news[alert])).join(' ')
    await Promise.all(
      devices.map(async (sub) => {
        try {
          await send(sub, JSON.stringify({ alerts, body }), {
            vapidDetails: { subject, ...pair },
            TTL: 86400,
            timeout: 15000,
          })
        } catch (e) {
          if ([404, 410].includes(e.statusCode)) {
            remove(sub.endpoint)
            if (!endpoint) return
          }
          if (endpoint) throw e
          logError('Push delivery failed', e, 'warn')
        }
      }),
    )
  }
  return { subscribe, remove, notify, publicKey: pair.publicKey }
}
