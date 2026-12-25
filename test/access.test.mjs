import test from 'node:test'
import assert from 'node:assert/strict'
import { access, ensureSetup, resetAccess } from '../server/access.mjs'
import { RequestError } from '../server/errors.mjs'
import { totpCode } from '../server/credentials.mjs'

const origin = 'https://piepen.example'
const password = 'Ein Test-Passwort mit 1 Zahl!'

function memoryStore() {
  const records = new Map(),
    versions = new Map()
  return {
    records,
    read: (name, fallback = null) =>
      records.has(name) ? structuredClone(records.get(name)) : fallback,
    put: (name, value) => {
      records.set(name, structuredClone(value))
      versions.set(name, (versions.get(name) || 0) + 1)
    },
    version: (name) => versions.get(name) || 0,
  }
}
function client(agent = '') {
  let cookie = ''
  return {
    req: () => ({ headers: { cookie, 'user-agent': agent } }),
    res: () => ({
      setHeader(name, value) {
        cookie = value.split(';')[0]
      },
    }),
  }
}
const call = (auth, action, args = {}, device = client()) =>
  auth.route(action, args, device.req(), device.res())
// A server with a clock the test controls, set up through its setup link.
async function installed(remember = false) {
  const db = memoryStore()
  const clock = { time: Date.parse('2026-12-20T10:00:00Z') }
  const now = () => clock.time
  const token = ensureSetup(db, origin, now).split('#setup=')[1]
  const auth = access(db, origin, now)
  const device = client()
  const { secret } = await call(auth, 'setup-start', { token })
  // Each code works once, so every sign-in moves the clock to the next 30 seconds.
  const code = () => {
    clock.time += 30000
    return totpCode(secret, Math.floor(clock.time / 30000))
  }
  await call(auth, 'setup-finish', { token, password, totp: code(), remember }, device)
  return { db, clock, now, auth, device, code, secret }
}

test('The setup link appears until a password exists and works once', async () => {
  const db = memoryStore()
  let time = Date.parse('2026-12-20T10:00:00Z')
  const now = () => time
  const link = ensureSetup(db, origin, now)
  assert.match(link, /^https:\/\/piepen\.example\/#setup=[\w-]{43}$/)
  const token = link.split('#setup=')[1]
  assert.equal(JSON.stringify(db.records.get('setup')).includes(token), false)
  // A restart within the hour keeps the link; afterwards a new one appears.
  assert.equal(ensureSetup(db, origin, now), null)
  const auth = access(db, origin, now)
  assert.deepEqual(await call(auth, 'session'), {
    managed: true,
    authenticated: false,
    setup: true,
    twoFactor: false,
    twoFactorMissing: false,
    language: 'en',
  })
  await assert.rejects(call(auth, 'setup-start', { token: 'wrong' }), /invalid or has expired/)
  await assert.rejects(call(auth, 'login', { password }), /not set up yet/)
  const { secret } = await call(auth, 'setup-start', { token })
  const device = client()
  await assert.rejects(
    call(auth, 'setup-finish', { token, password: 'kurz', totp: '000000' }, device),
    /at least/,
  )
  await assert.rejects(
    call(auth, 'setup-finish', { token, password, totp: '000000' }, device),
    /two-factor code is not correct/,
  )
  const totp = totpCode(secret, Math.floor(time / 30000))
  await call(auth, 'setup-finish', { token, password, totp }, device)
  assert.ok(auth.session(device.req()))
  assert.equal(JSON.stringify(db.records.get('password')).includes('Test'), false)
  await assert.rejects(call(auth, 'setup-start', { token }), /invalid or has expired/)
  assert.equal(ensureSetup(db, origin, now), null)
  assert.equal((await call(auth, 'session')).twoFactor, true)

  const expired = memoryStore()
  const old = ensureSetup(expired, origin, now).split('#setup=')[1]
  time += 3600000
  await assert.rejects(call(access(expired, origin, now), 'setup-start', { token: old }), /expired/)
  assert.notEqual(ensureSetup(expired, origin, now), null)
})

test('Sign-in needs password and code; sessions survive restarts as hashes', async () => {
  const { db, clock, now, auth, code } = await installed()
  await assert.rejects(call(auth, 'login', { password }), /two-factor code is wrong/)
  await assert.rejects(
    call(auth, 'login', { password: 'falsch', totp: code() }),
    /two-factor code is wrong/,
  )
  const phone = client('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1')
  const used = code()
  await call(auth, 'login', { password, totp: used, remember: true }, phone)
  // The same code cannot be used twice.
  await assert.rejects(call(auth, 'login', { password, totp: used }), (e) => e.status === 403)
  const id = phone.req().headers.cookie.split('=')[1]
  assert.equal(JSON.stringify(db.records.get('sessions')).includes(id), false)

  const restarted = access(db, origin, now)
  assert.equal(restarted.session(phone.req()), id)
  const { devices } = await call(restarted, 'devices', {}, phone)
  assert.equal(devices.length, 2)
  assert.equal(devices[0].current, true)
  assert.equal(devices[0].device, 'Safari · iPhone')
  assert.equal(devices[0].remember, true)
  // Without "stay signed in" the session ends after 12 hours, otherwise after 30 days.
  clock.time += 13 * 3600000
  const later = access(db, origin, now)
  assert.ok(later.session(phone.req()))
  assert.equal((await call(later, 'devices', {}, phone)).devices.length, 1)
  clock.time += 30 * 24 * 3600000
  assert.equal(access(db, origin, now).session(phone.req()), undefined)
})

test('Wrong attempts slow down further sign-ins, also the right one', async () => {
  const { clock, auth, secret } = await installed()
  // Codes from the clock without moving it, so the waits below stay exact.
  const current = () => totpCode(secret, Math.floor(clock.time / 30000))
  const next = () => {
    clock.time += 30000
    return current()
  }
  for (let i = 0; i < 5; i++)
    await assert.rejects(call(auth, 'login', { password: 'falsch', totp: '000000' }), /wrong/)
  const blocked = await call(auth, 'login', { password, totp: current() }).catch((e) => e)
  assert.ok(blocked instanceof RequestError)
  assert.equal(blocked.status, 429)
  assert.deepEqual(blocked.values, { n: 1 })
  assert.match(blocked.message, /^Too many failed attempts/)
  clock.time += 1000
  await call(auth, 'login', { password, totp: next() })
  // A success resets the counter. Wrong setup links count too.
  for (let i = 0; i < 4; i++)
    await assert.rejects(call(auth, 'setup-start', { token: 'x' }), /invalid/)
  await call(auth, 'login', { password, totp: next() })
  // The wait doubles and stops at 15 minutes.
  for (let i = 0; i < 20; i++) {
    clock.time += 16 * 60000
    await assert.rejects(call(auth, 'setup-start', { token: 'x' }), /invalid/)
  }
  clock.time += 15 * 60000 - 1
  await assert.rejects(call(auth, 'login', { password, totp: current() }), (e) => e.status === 429)
  clock.time += 1
  await call(auth, 'login', { password, totp: current() })
})

test('Devices, password changes and a new app', async () => {
  const { clock, auth, device, code } = await installed(true)
  const laptop = client()
  await call(auth, 'login', { password, totp: code() }, laptop)
  const other = (await call(auth, 'devices', {}, device)).devices.find((d) => !d.current)
  await call(auth, 'remove-device', { id: other.id }, device)
  assert.equal(auth.session(laptop.req()), undefined)
  await assert.rejects(call(auth, 'remove-device', { id: other.id }, device), /no longer/)

  await call(auth, 'login', { password, totp: code() }, laptop)
  await assert.rejects(
    call(auth, 'set-password', { current: password, password: 'zu kurz 1!' }, device),
    /at least/,
  )
  await assert.rejects(
    call(auth, 'set-password', { current: 'falsch', password: 'Noch ein Passwort 2?' }, device),
    /current password/,
  )
  await call(auth, 'set-password', { current: password, password: 'Noch ein Passwort 2?' }, device)
  assert.equal(auth.session(laptop.req()), undefined, 'other devices are signed out')
  assert.ok(auth.session(device.req()))

  // A new app needs the password and applies only after a matching code.
  await assert.rejects(call(auth, 'totp-setup', { password }, device), /password is wrong/)
  const { secret } = await call(auth, 'totp-setup', { password: 'Noch ein Passwort 2?' }, device)
  await assert.rejects(call(auth, 'totp-enable', { code: '000000' }, device), /not correct/)
  await call(
    auth,
    'totp-enable',
    { code: totpCode(secret, Math.floor(clock.time / 30000)) },
    device,
  )
  await assert.rejects(
    call(auth, 'login', { password: 'Noch ein Passwort 2?', totp: code() }),
    /two-factor code is wrong/,
    'the old app no longer works',
  )
  clock.time += 30000
  await call(auth, 'login', {
    password: 'Noch ein Passwort 2?',
    totp: totpCode(secret, Math.floor(clock.time / 30000)),
  })
  await assert.rejects(call(auth, 'totp-disable', { password }, device), (e) => e.status === 404)
})

test('Installations with a password but no app must add the app first', async () => {
  const { db, now, auth, device } = await installed()
  db.put('totp', null)
  assert.equal(auth.session(device.req()), undefined)
  assert.equal((await call(auth, 'session', {}, device)).twoFactorMissing, true)
  await assert.rejects(call(auth, 'devices', {}, device), (e) => e.status === 401)
  const phone = client()
  await call(auth, 'login', { password }, phone)
  const { secret } = await call(auth, 'totp-setup', {}, phone)
  await call(auth, 'totp-enable', { code: totpCode(secret, Math.floor(now() / 30000)) }, phone)
  assert.ok(auth.session(phone.req()))
  await assert.rejects(call(auth, 'totp-setup', {}, phone), /password is wrong/)
})

test('A reset removes password, app and sessions, also from a running server', async () => {
  const { db, now, auth, device } = await installed(true)
  assert.ok(auth.session(device.req()))
  const link = resetAccess(db, origin, now)
  assert.equal(auth.session(device.req()), undefined)
  assert.equal(db.read('password'), null)
  assert.equal(db.read('totp'), null)
  assert.equal((await call(auth, 'session')).setup, true)
  await assert.rejects(call(auth, 'login', { password }), /not set up yet/)
  const { secret } = await call(auth, 'setup-start', { token: link.split('#setup=')[1] })
  assert.match(secret, /^[A-Z2-7]{32}$/)
})

test('A new installation starts in English and an older one stays German', async () => {
  const { db, now, auth } = await installed()
  const language = async () => (await call(auth, 'session')).language
  assert.equal(await language(), 'en')
  // From before there was a choice.
  db.records.delete('language')
  assert.equal(await language(), 'de')

  // The setup after a reset begins with the current language and stores the chosen one.
  const token = resetAccess(db, origin, now).split('#setup=')[1]
  assert.equal(await language(), 'de')
  const finish = async (chosen) => {
    const { secret } = await call(auth, 'setup-start', { token })
    const totp = totpCode(secret, Math.floor(now() / 30000))
    await call(auth, 'setup-finish', { token, password, totp, language: chosen })
  }
  await finish('xx')
  assert.equal(await language(), 'de')
  assert.equal(db.read('language'), 'de')
})

const { checkTotp, fromBase32, hashPassword, toBase32, verifyPassword } =
  await import('../server/credentials.mjs')
const { deviceName } = await import('../server/access.mjs')

test('App codes match the RFC 6238 test values and work only once', () => {
  const secret = toBase32(Buffer.from('12345678901234567890'))
  assert.equal(secret, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
  assert.deepEqual(fromBase32(secret), Buffer.from('12345678901234567890'))
  // The RFC lists eight digits; six digits are their last six.
  assert.equal(totpCode(secret, 1, 8), '94287082')
  assert.equal(totpCode(secret, 37037036, 8), '07081804')
  assert.equal(totpCode(secret, 1), '287082')
  const time = 59 * 1000
  assert.equal(checkTotp(secret, '287082', time), 1)
  assert.equal(checkTotp(secret, '287 082', time + 30000), 1)
  assert.equal(checkTotp(secret, '287082', time + 61000), null)
  assert.equal(checkTotp(secret, '287082', time, 1), null)
  assert.equal(checkTotp(secret, 'abcdef', time), null)
})

test('Passwords are stored as salted hashes', async () => {
  const a = await hashPassword('Kaffee mit Milch')
  const b = await hashPassword('Kaffee mit Milch')
  assert.notEqual(a.hash, b.hash)
  assert.equal(JSON.stringify(a).includes('Kaffee'), false)
  assert.equal(await verifyPassword('Kaffee mit Milch', a), true)
  assert.equal(await verifyPassword('Kaffee mit milch', a), false)
  assert.equal(await verifyPassword(undefined, a), false)
})

test('Device names come from the browser', () => {
  const iphone =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
  assert.equal(deviceName(iphone), 'Safari · iPhone')
  assert.equal(
    deviceName('Mozilla/5.0 (Windows NT 10.0; rv:140.0) Gecko/20100101 Firefox/140.0'),
    'Firefox · Windows',
  )
  assert.equal(deviceName(''), 'Browser')
})

test('The app setup comes with a QR code of the link', async () => {
  const { qrSvg } = await import('../server/credentials.mjs')
  const svg = qrSvg('otpauth://totp/Piepen%3Apiepen.example?secret=ABC&issuer=Piepen')
  assert.match(svg, /^<svg [^>]*viewBox="0 0 (\d+) \1"/)
  assert.match(
    svg,
    /<rect width="100%" height="100%" fill="#fff"\/><path fill="#000" d="(M\d+ \d+h1v1h-1z)+"\/><\/svg>$/,
  )
})

test('Passwords need 16 characters with letters, digits and special characters', async () => {
  const { passwordProblem } = await import('../shared/password-rule.mjs')
  assert.equal(passwordProblem('Kaffee mit 2 Milch!'), '')
  assert.equal(passwordProblem('Ä1!' + 'ü'.repeat(13)), '')
  assert.equal(
    passwordProblem('kurz'),
    'The password needs at least 16 characters, numbers and symbols.',
  )
  assert.equal(passwordProblem('1234567890123456!'), 'The password needs letters.')
  assert.equal(passwordProblem('Passwort mit Leerzeichen 1'), 'The password needs symbols.')
  assert.equal(passwordProblem('Kaffee mit Milch!!'), 'The password needs numbers.')
  // "€" counts as one character, so this has 15 and is too short.
  assert.match(passwordProblem('a1' + '€'.repeat(13)), /at least 16/)
  assert.match(passwordProblem('a1!' + 'x'.repeat(300)), /at most 200/)
})

test('A remembered session from before the 30-day limit ends with that limit', async () => {
  const { db, clock, now, device } = await installed(true)
  const stored = db.records.get('sessions')
  for (const [, s] of stored) s.until = s.created + 90 * 24 * 3600000
  db.records.set('sessions', stored)
  clock.time += 29 * 24 * 3600000
  assert.ok(access(db, origin, now).session(device.req()))
  clock.time += 2 * 24 * 3600000
  assert.equal(access(db, origin, now).session(device.req()), undefined)
})
