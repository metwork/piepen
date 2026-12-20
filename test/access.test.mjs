import test from 'node:test'
import assert from 'node:assert/strict'
import { access, AccessError } from '../server/access.mjs'

const origin = 'https://piepen.example'
const code = 'a'.repeat(64)

function memoryStore() {
  const records = new Map()
  return {
    records,
    read: (name, fallback = null) =>
      records.has(name) ? structuredClone(records.get(name)) : fallback,
    put: (name, value) => records.set(name, structuredClone(value)),
  }
}
function client() {
  let cookie = ''
  return {
    req: () => ({ headers: { cookie } }),
    res: () => ({
      setHeader(name, value) {
        cookie = value.split(';')[0]
      },
    }),
  }
}
const call = (auth, action, args = {}, device = client()) =>
  auth.route(action, args, device.req(), device.res())

test('Sessions survive a restart and only their hashes are stored', async () => {
  const db = memoryStore()
  const device = client()
  await call(access(db, origin, code), 'login', { code }, device)
  const cookie = device.req().headers.cookie
  const id = cookie.split('=')[1]
  assert.ok(id)
  assert.equal(JSON.stringify(db.records.get('sessions')).includes(id), false)

  const restarted = access(db, origin, code)
  assert.equal(restarted.session(device.req()), id)
  await call(restarted, 'logout-all', {}, device)
  assert.equal(access(db, origin, code).session({ headers: { cookie } }), undefined)
})

test('Expired sessions are dropped when the server starts', async () => {
  const db = memoryStore()
  let time = Date.parse('2026-12-20T10:00:00Z')
  const device = client()
  await call(
    access(db, origin, code, () => time),
    'login',
    { code },
    device,
  )
  time += 13 * 3600000
  const restarted = access(db, origin, code, () => time)
  assert.equal(restarted.session(device.req()), undefined)
  await call(restarted, 'login', { code })
  assert.equal(db.records.get('sessions').length, 1)
})

test('Wrong codes slow down further attempts, also for the right code', async () => {
  const db = memoryStore()
  let time = Date.parse('2026-12-20T10:00:00Z')
  const auth = access(db, origin, code, () => time)
  for (let i = 0; i < 5; i++)
    await assert.rejects(call(auth, 'login', { code: 'b'.repeat(64) }), /Zugangscode ist falsch/)
  const blocked = await call(auth, 'login', { code }).catch((e) => e)
  assert.ok(blocked instanceof AccessError)
  assert.equal(blocked.status, 429)
  assert.match(blocked.message, /Zu viele Fehlversuche/)
  time += 1000
  await call(auth, 'login', { code })
  // A success resets the counter.
  for (let i = 0; i < 4; i++)
    await assert.rejects(call(auth, 'login', { code: 'x' }), /Zugangscode ist falsch/)
  await call(auth, 'login', { code })
  // The wait doubles and stops at 15 minutes.
  for (let i = 0; i < 20; i++) {
    time += 16 * 60000
    await assert.rejects(call(auth, 'login', { code: 'x' }), /Zugangscode ist falsch/)
  }
  time += 15 * 60000 - 1
  await assert.rejects(call(auth, 'login', { code }), (e) => e.status === 429)
  time += 1
  await call(auth, 'login', { code })
})

test('The code can be switched off once a passkey exists and a new code restores it', async () => {
  const db = memoryStore()
  const auth = access(db, origin, code)
  const device = client()
  await call(auth, 'login', { code }, device)
  await assert.rejects(
    call(auth, 'code-login', { allowed: false }, device),
    (e) => e.status === 400,
  )
  await assert.rejects(call(auth, 'code-login', { allowed: false }), /No session/)
  db.put('passkeys', [{ id: 'phone', transports: [] }])
  assert.deepEqual(await call(auth, 'code-login', { allowed: false }, device), {
    ok: true,
    codeLogin: false,
  })
  assert.equal((await call(auth, 'session')).codeLogin, false)
  await assert.rejects(call(auth, 'login', { code }), (e) => e.status === 403)
  // Signed-in devices stay signed in.
  assert.ok(auth.session(device.req()))

  const replaced = 'c'.repeat(64)
  const fresh = access(db, origin, replaced)
  assert.equal((await call(fresh, 'session')).codeLogin, true)
  await call(fresh, 'login', { code: replaced })

  db.put('passkeys', [])
  assert.equal((await call(auth, 'session')).codeLogin, true)
  await call(auth, 'login', { code })
  await call(auth, 'code-login', { allowed: true }, device)
  assert.deepEqual(db.read('accessPolicy'), {})
})

const { checkTotp, fromBase32, hashPassword, toBase32, totpCode, verifyPassword } =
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

test('Password sign-in with an app code, remembered devices and the device list', async () => {
  const db = memoryStore()
  let time = Date.parse('2026-12-20T10:00:00Z')
  const auth = access(db, origin, code, () => time)
  const first = client()
  await call(auth, 'login', { code }, first)
  await assert.rejects(call(auth, 'password-login', { password: 'x' }), (e) => e.status === 400)
  await assert.rejects(call(auth, 'set-password', { password: 'kurz' }, first), /mindestens 16/)
  await assert.rejects(
    call(auth, 'set-password', { password: 'nur Buchstaben und Leerzeichen' }, first),
    /braucht Zahlen und Sonderzeichen/,
  )
  await call(auth, 'set-password', { password: 'ein 1anges Passwort!' }, first)
  assert.equal((await call(auth, 'session')).password, true)

  // A second device signs in with the password and is remembered for 90 days.
  const phone = client()
  await call(auth, 'password-login', { password: 'ein 1anges Passwort!', remember: true }, phone)
  const { devices } = await call(auth, 'devices', {}, phone)
  assert.equal(devices.length, 2)
  assert.equal(devices[0].current, true)
  assert.equal(devices[0].remember, true)
  time += 30 * 24 * 3600000
  assert.ok(auth.session(phone.req()))
  assert.equal(auth.session(first.req()), undefined)

  // Setting up the app needs a correct code before it applies.
  const { secret, uri } = await call(auth, 'totp-setup', {}, phone)
  assert.match(uri, /^otpauth:\/\/totp\/Piepen%3Apiepen\.example\?secret=[A-Z2-7]+&issuer=Piepen/)
  await assert.rejects(call(auth, 'totp-enable', { code: '000000' }, phone), /stimmt nicht/)
  const now = () => totpCode(secret, Math.floor(time / 30000))
  await call(auth, 'totp-enable', { code: now() }, phone)
  assert.equal((await call(auth, 'session')).totp, true)
  await assert.rejects(
    call(auth, 'password-login', { password: 'ein 1anges Passwort!' }),
    /Code aus der App ist falsch/,
  )
  // The code used for the setup cannot be used again.
  await assert.rejects(
    call(auth, 'password-login', { password: 'ein 1anges Passwort!', totp: now() }),
    (e) => e.status === 403,
  )
  time += 30000
  const laptop = client()
  await call(auth, 'password-login', { password: 'ein 1anges Passwort!', totp: now() }, laptop)
  assert.equal(auth.session(laptop.req()) !== undefined, true)

  // Removing a device signs it out.
  const listed = (await call(auth, 'devices', {}, phone)).devices
  const other = listed.find((d) => !d.current)
  await call(auth, 'remove-device', { id: other.id }, phone)
  assert.equal(auth.session(laptop.req()), undefined)

  // Changing the password needs the old one and signs out every other device.
  time += 30000
  await call(auth, 'password-login', { password: 'ein 1anges Passwort!', totp: now() }, laptop)
  await assert.rejects(
    call(auth, 'set-password', { current: 'falsch', password: 'noch 1 langes Passwort!' }, phone),
    /bisherige Passwort/,
  )
  await call(
    auth,
    'set-password',
    { current: 'ein 1anges Passwort!', password: 'noch 1 langes Passwort!' },
    phone,
  )
  assert.equal(auth.session(laptop.req()), undefined)
  assert.ok(auth.session(phone.req()))

  // The code sign-in can be switched off once a password exists.
  await call(auth, 'code-login', { allowed: false }, phone)
  await assert.rejects(call(auth, 'login', { code }), /mit deinem Passwort/)
  await assert.rejects(call(auth, 'totp-disable', { password: 'falsch' }, phone), /falsch/)
  await call(auth, 'totp-disable', { password: 'noch 1 langes Passwort!' }, phone)
  assert.equal((await call(auth, 'session')).totp, false)
})

test('Wrong passwords and app codes share the brake with the access code', async () => {
  const db = memoryStore()
  const time = Date.parse('2026-12-20T10:00:00Z')
  const auth = access(db, origin, code, () => time)
  const device = client()
  await call(auth, 'login', { code }, device)
  await call(auth, 'set-password', { password: 'ein 1anges Passwort!' }, device)
  for (let i = 0; i < 3; i++)
    await assert.rejects(call(auth, 'password-login', { password: 'falsch' }), /falsch/)
  for (let i = 0; i < 2; i++) await assert.rejects(call(auth, 'login', { code: 'x' }), /falsch/)
  await assert.rejects(
    call(auth, 'password-login', { password: 'ein 1anges Passwort!' }),
    (e) => e.status === 429,
  )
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
    'Das Passwort braucht mindestens 16 Zeichen, Zahlen und Sonderzeichen.',
  )
  assert.equal(passwordProblem('1234567890123456!'), 'Das Passwort braucht Buchstaben.')
  assert.equal(passwordProblem('Passwort mit Leerzeichen 1'), 'Das Passwort braucht Sonderzeichen.')
  assert.equal(passwordProblem('Kaffee mit Milch!!'), 'Das Passwort braucht Zahlen.')
  // "€" counts as one character, so this has 15 and is too short.
  assert.match(passwordProblem('a1' + '€'.repeat(13)), /mindestens 16/)
  assert.match(passwordProblem('a1!' + 'x'.repeat(300)), /höchstens 200/)
})
