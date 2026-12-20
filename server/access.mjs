import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server'
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { generateVAPIDKeys, sendNotification } from 'web-push'
import { logError } from './log.mjs'
const random = () => randomBytes(32).toString('base64url')
const digest = (v) => createHash('sha256').update(v).digest('base64url')
const sessionLength = 12 * 3600000
// Rejected codes before each further attempt waits, doubling up to the limit.
const freeAttempts = 5,
  maxDelay = 15 * 60000
// An error the server reports with its own status and message.
export class AccessError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}
export function access(db, origin, code, now = Date.now) {
  const rpID = new URL(origin).hostname
  const used = new Map()
  // Sessions survive restarts. Only hashes are stored, so the database alone cannot sign in.
  const sessions = new Map(db.read('sessions', []).filter(([, until]) => until > now()))
  const persist = () => db.put('sessions', [...sessions])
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
    if (id && sessions.get(digest(id)) > now()) return id
  }
  function login(res) {
    const id = random()
    sessions.set(digest(id), now() + sessionLength)
    persist()
    res.setHeader('Set-Cookie', cookie + '=' + id + attrs + '; Max-Age=' + sessionLength / 1000)
    return { ok: true }
  }
  function end(keep) {
    for (const id of sessions.keys()) if (id !== keep) sessions.delete(id)
    persist()
  }
  const clean = setInterval(() => {
    const before = sessions.size
    for (const [id, t] of sessions) if (t < now()) sessions.delete(id)
    if (sessions.size !== before) persist()
    for (const [id, t] of used) if (t < now()) used.delete(id)
  }, 60000)
  clean.unref()
  const keys = () => db.read('passkeys', [])
  // Switching the code off is bound to the current code. A new FM_TOKEN switches it on again,
  // which is the way back in after losing every device with a passkey.
  const codeMark = digest('code:' + code)
  const codeAllowed = () => !keys().length || db.read('accessPolicy', {}).codeOff !== codeMark
  function checkCode(given) {
    if (now() < blockedUntil) {
      const minutes = Math.ceil((blockedUntil - now()) / 60000)
      throw new AccessError(
        'Zu viele Fehlversuche. Bitte in ' +
          (minutes === 1 ? 'einer Minute' : minutes + ' Minuten') +
          ' erneut versuchen.',
        429,
      )
    }
    if (!codeAllowed())
      throw new AccessError(
        'Die Anmeldung mit Zugangscode ist abgeschaltet. Bitte mit einem Passkey anmelden.',
        403,
      )
    const bytes = Buffer.from(String(given))
    if (bytes.length !== Buffer.byteLength(code) || !timingSafeEqual(bytes, Buffer.from(code))) {
      failures++
      if (failures >= freeAttempts)
        blockedUntil = now() + Math.min(1000 * 2 ** (failures - freeAttempts), maxDelay)
      throw Error('Wrong code')
    }
    failures = 0
  }
  async function route(action, args, req, res) {
    const sid = session(req)
    if (action === 'session')
      return {
        managed: true,
        authenticated: !!sid,
        passkeys: keys().length,
        codeLogin: codeAllowed(),
      }
    if (action === 'login') {
      checkCode(args.code)
      return login(res)
    }
    if (action === 'logout') {
      if (sid) sessions.delete(digest(sid))
      persist()
      res.setHeader('Set-Cookie', cookie + '=' + attrs + '; Max-Age=0')
      return { ok: true }
    }
    if (['passkeys', 'remove-passkey', 'logout-all', 'code-login'].includes(action)) {
      if (!sid) throw Error('No session')
      if (action === 'passkeys')
        return {
          passkeys: keys().map(({ id, name, created, lastUsed }) => ({
            id,
            name,
            created,
            lastUsed,
          })),
          codeLogin: codeAllowed(),
        }
      if (action === 'code-login') {
        if (typeof args.allowed !== 'boolean') throw Error('Invalid setting')
        if (!args.allowed && !keys().length)
          throw new AccessError('Bitte zuerst einen Passkey hinzufügen.', 400)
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
        end(digest(sid))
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
    return login(res)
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
