import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server'
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { generateVAPIDKeys, sendNotification } from 'web-push'
import { logError } from './log.mjs'
import {
  checkTotp,
  hashPassword,
  newTotpSecret,
  otpauthUri,
  qrSvg,
  passwordLength,
  validPassword,
  verifyPassword,
} from './credentials.mjs'
const random = () => randomBytes(32).toString('base64url')
const digest = (v) => createHash('sha256').update(v).digest('base64url')
const hour = 3600000
const sessionLength = 12 * hour,
  rememberedLength = 90 * 24 * hour
// Rejected attempts before each further attempt waits, doubling up to the limit.
const freeAttempts = 5,
  maxDelay = 15 * 60000
// An error the server reports with its own status and message.
export class AccessError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}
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
export function access(db, origin, code, now = Date.now) {
  const rpID = new URL(origin).hostname
  const used = new Map()
  // Sessions survive restarts. Only hashes are stored, so the database alone cannot sign in.
  const sessions = new Map(
    db
      .read('sessions', [])
      .map(([id, s]) => [id, typeof s === 'number' ? { until: s } : s])
      .filter(([, s]) => s.until > now()),
  )
  let saved = now()
  const persist = () => {
    saved = now()
    db.put('sessions', [...sessions])
  }
  let failures = 0,
    blockedUntil = 0
  // Challenges are signed instead of stored, so anonymous requests cannot exhaust a shared limit.
  const secret = randomBytes(32)
  const sign = (text) => createHmac('sha256', secret).update(text).digest()
  const owner = (sid) => (sid ? sign('session:' + sid).toString('base64url') : '')
  function issue(data) {
    const body = Buffer.from(JSON.stringify(data)).toString('base64url')
    return body + '.' + sign('challenge:' + body).toString('base64url')
  }
  function redeem(id) {
    const [body, mac] = String(id).split('.')
    const given = Buffer.from(mac || '', 'base64url'),
      expected = sign('challenge:' + body)
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw Error()
    return JSON.parse(Buffer.from(body, 'base64url'))
  }
  // Only verified responses are recorded. Each challenge works once.
  function consume(c) {
    if (used.has(c.challenge)) throw Error()
    used.set(c.challenge, c.until)
  }
  const cookie = origin.startsWith('https:') ? '__Host-fm_session' : 'fm_session'
  const attrs = '; Path=/; HttpOnly; SameSite=Lax' + (origin.startsWith('https:') ? '; Secure' : '')
  function session(req) {
    const id = req.headers.cookie
      ?.split('; ')
      .find((x) => x.startsWith(cookie + '='))
      ?.slice(cookie.length + 1)
    const entry = id && sessions.get(digest(id))
    if (!entry || entry.until <= now()) return
    // Last use is shown in the device list. Writing it on every request is not worth it.
    entry.seen = now()
    if (now() - saved > 10 * 60000) persist()
    return id
  }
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
  function end(keep) {
    for (const id of sessions.keys()) if (id !== keep) sessions.delete(id)
    persist()
  }
  const clean = setInterval(() => {
    const before = sessions.size
    for (const [id, s] of sessions) if (s.until < now()) sessions.delete(id)
    if (sessions.size !== before) persist()
    for (const [id, t] of used) if (t < now()) used.delete(id)
  }, 60000)
  clean.unref()
  const keys = () => db.read('passkeys', [])
  const password = () => db.read('password')
  const totp = () => db.read('totp')
  // Switching the code off is bound to the current code. A new FM_TOKEN switches it on again,
  // which is the way back in after forgetting the password or losing every passkey.
  const codeMark = digest('code:' + code)
  const otherSignIn = () => !!password() || keys().length > 0
  const codeAllowed = () => !otherSignIn() || db.read('accessPolicy', {}).codeOff !== codeMark
  // Code, password and app codes share one brake, so switching between them gains nothing.
  function guard() {
    if (now() >= blockedUntil) return
    const minutes = Math.ceil((blockedUntil - now()) / 60000)
    throw new AccessError(
      'Zu viele Fehlversuche. Bitte in ' +
        (minutes === 1 ? 'einer Minute' : minutes + ' Minuten') +
        ' erneut versuchen.',
      429,
    )
  }
  function reject(message) {
    failures++
    if (failures >= freeAttempts)
      blockedUntil = now() + Math.min(1000 * 2 ** (failures - freeAttempts), maxDelay)
    throw new AccessError(message, 403)
  }
  function checkCode(given) {
    guard()
    if (!codeAllowed())
      throw new AccessError(
        'Die Anmeldung mit Zugangscode ist abgeschaltet. Bitte mit deinem Passwort anmelden.',
        403,
      )
    const bytes = Buffer.from(String(given))
    if (bytes.length !== Buffer.byteLength(code) || !timingSafeEqual(bytes, Buffer.from(code)))
      reject('Der Zugangscode ist falsch.')
    failures = 0
  }
  async function checkPassword(given, appCode) {
    guard()
    const stored = password()
    if (!stored) throw new AccessError('Es ist noch kein Passwort festgelegt.', 400)
    const second = totp()
    const counter = second && checkTotp(second.secret, appCode, now(), second.last)
    if (!(await verifyPassword(given, stored)) || (second && counter === null))
      reject(second ? 'Passwort oder Code aus der App ist falsch.' : 'Das Passwort ist falsch.')
    if (second) db.put('totp', { ...second, last: counter })
    failures = 0
  }
  const signedIn = [
    'passkeys',
    'remove-passkey',
    'logout-all',
    'code-login',
    'devices',
    'remove-device',
    'set-password',
    'totp-setup',
    'totp-enable',
    'totp-disable',
  ]
  async function route(action, args, req, res) {
    const sid = session(req)
    if (action === 'session')
      return {
        managed: true,
        authenticated: !!sid,
        passkeys: keys().length,
        password: !!password(),
        totp: !!totp(),
        codeLogin: codeAllowed(),
      }
    if (action === 'login') {
      checkCode(args.code)
      return login(req, res, args.remember === true)
    }
    if (action === 'password-login') {
      await checkPassword(args.password, args.totp)
      return login(req, res, args.remember === true)
    }
    if (action === 'logout') {
      if (sid) sessions.delete(digest(sid))
      persist()
      res.setHeader('Set-Cookie', cookie + '=' + attrs + '; Max-Age=0')
      return { ok: true }
    }
    if (signedIn.includes(action)) {
      if (!sid) throw Error('No session')
      const current = digest(sid)
      if (action === 'passkeys')
        return {
          passkeys: keys().map(({ id, name, created, lastUsed }) => ({
            id,
            name,
            created,
            lastUsed,
          })),
          codeLogin: codeAllowed(),
          password: !!password(),
          totp: !!totp(),
        }
      if (action === 'devices')
        return {
          devices: [...sessions]
            .filter(([, s]) => s.until > now())
            .map(([id, s]) => ({
              id: id.slice(0, 16),
              device: s.device || 'Unbekanntes Gerät',
              created: s.created ? new Date(s.created).toISOString() : null,
              seen: s.seen ? new Date(s.seen).toISOString() : null,
              until: new Date(s.until).toISOString(),
              remember: !!s.remember,
              current: id === current,
            }))
            .sort((a, b) => b.current - a.current || (b.seen || '').localeCompare(a.seen || '')),
        }
      if (action === 'remove-device') {
        const id = [...sessions.keys()].find((k) => k.slice(0, 16) === String(args.id))
        if (!id) throw new AccessError('Dieses Gerät ist nicht mehr angemeldet.', 404)
        sessions.delete(id)
        persist()
        if (id === current) res.setHeader('Set-Cookie', cookie + '=' + attrs + '; Max-Age=0')
        return { ok: true }
      }
      if (action === 'set-password') {
        if (!validPassword(args.password))
          throw new AccessError(
            'Das Passwort braucht mindestens ' + passwordLength.min + ' Zeichen.',
            400,
          )
        if (password()) {
          guard()
          if (!(await verifyPassword(args.current, password())))
            reject('Das bisherige Passwort ist falsch.')
        }
        db.put('password', await hashPassword(args.password))
        // Devices that knew the old password must sign in again.
        end(current)
        return { ok: true }
      }
      if (action === 'totp-setup') {
        if (!password()) throw new AccessError('Bitte zuerst ein Passwort festlegen.', 400)
        const pending = { secret: newTotpSecret(), created: now() }
        db.put('totpPending', pending)
        const uri = otpauthUri(pending.secret, rpID)
        return { secret: pending.secret, uri, qr: qrSvg(uri) }
      }
      if (action === 'totp-enable') {
        const pending = db.read('totpPending')
        if (!pending || now() - pending.created > 15 * 60000)
          throw new AccessError('Bitte die Einrichtung neu starten.', 400)
        const counter = checkTotp(pending.secret, args.code, now())
        if (counter === null) throw new AccessError('Der Code aus der App stimmt nicht.', 400)
        db.put('totp', { secret: pending.secret, last: counter })
        db.put('totpPending', null)
        return { ok: true }
      }
      if (action === 'totp-disable') {
        guard()
        if (!(await verifyPassword(args.password, password()))) reject('Das Passwort ist falsch.')
        db.put('totp', null)
        return { ok: true }
      }
      if (action === 'code-login') {
        if (typeof args.allowed !== 'boolean') throw Error('Invalid setting')
        if (!args.allowed && !otherSignIn())
          throw new AccessError('Bitte zuerst ein Passwort festlegen.', 400)
        db.put('accessPolicy', args.allowed ? {} : { codeOff: codeMark })
        return { ok: true, codeLogin: codeAllowed() }
      }
      if (action === 'remove-passkey') {
        if (!keys().some((k) => k.id === args.id)) throw Error()
        db.put(
          'passkeys',
          keys().filter((k) => k.id !== args.id),
        )
        // The removed device may still be signed in.
        end(current)
        return { ok: true }
      }
      end()
      res.setHeader('Set-Cookie', cookie + '=' + attrs + '; Max-Age=0')
      return { ok: true }
    }
    const register = action.startsWith('register')
    if (register && !sid) throw Error()
    if (action.endsWith('-options')) {
      const credentials = keys().map(({ id, transports }) => ({ id, transports }))
      if (!register && !credentials.length) throw Error()
      const options = register
        ? await generateRegistrationOptions({
            rpID,
            rpName: 'Piepen',
            userName: 'Piepen',
            userID: Buffer.from('owner'),
            excludeCredentials: credentials,
            authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
          })
        : await generateAuthenticationOptions({
            rpID,
            userVerification: 'required',
            allowCredentials: credentials,
          })
      return {
        id: issue({
          challenge: options.challenge,
          until: now() + 120000,
          register,
          owner: register ? owner(sid) : '',
        }),
        options,
      }
    }
    const c = redeem(args.id)
    if (c.register !== register || c.until < now() || (register && c.owner !== owner(sid)))
      throw Error()
    const check = {
      expectedOrigin: origin,
      expectedRPID: rpID,
      expectedChallenge: c.challenge,
      requireUserVerification: true,
      response: args.response,
    }
    if (register) {
      const result = await verifyRegistrationResponse(check)
      // The session may have been revoked while the response was being verified.
      if (!result.verified || !session(req)) throw Error()
      consume(c)
      const key = result.registrationInfo.credential
      if (keys().some((x) => x.id === key.id)) throw Error()
      const name = String(args.name || '')
        .trim()
        .slice(0, 60)
      db.put('passkeys', [
        ...keys(),
        {
          ...key,
          name,
          created: new Date().toISOString(),
          publicKey: Buffer.from(key.publicKey).toString('base64url'),
        },
      ])
      return { ok: true }
    }
    const saved = keys().find((k) => k.id === args.response.id)
    if (!saved) throw Error()
    const result = await verifyAuthenticationResponse({
      ...check,
      credential: { ...saved, publicKey: Buffer.from(saved.publicKey, 'base64url') },
    })
    // The passkey may have been removed while the response was being verified.
    if (!result.verified || !keys().some((k) => k.id === saved.id)) throw Error()
    consume(c)
    db.put(
      'passkeys',
      keys().map((k) =>
        k.id === saved.id
          ? {
              ...k,
              lastUsed: new Date().toISOString(),
              counter: Math.max(k.counter, result.authenticationInfo.newCounter),
            }
          : k,
      ),
    )
    // A passkey belongs to this device, so the sign-in is remembered.
    return login(req, res, true)
  }
  return { session, route }
}
export function pushService(db, subject, send = sendNotification) {
  let pair = db.read('vapid')
  if (!pair) {
    pair = generateVAPIDKeys()
    db.put('vapid', pair)
  }
  const subscriptions = () => db.read('subscriptions', [])
  function subscribe(sub) {
    const url = new URL(sub.endpoint)
    const domains = [
      'web.push.apple.com',
      'fcm.googleapis.com',
      'updates.push.services.mozilla.com',
      'notify.windows.com',
    ]
    if (
      url.protocol !== 'https:' ||
      url.port ||
      url.username ||
      url.password ||
      !domains.some((d) => url.hostname === d || url.hostname.endsWith('.' + d)) ||
      !sub.keys?.auth ||
      !sub.keys?.p256dh
    )
      throw Error()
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
    if (endpoint && !devices.length) throw Error()
    await Promise.all(
      devices.map(async (sub) => {
        try {
          await send(sub, JSON.stringify({ alerts }), {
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
