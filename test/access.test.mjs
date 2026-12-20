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
    await assert.rejects(call(auth, 'login', { code: 'b'.repeat(64) }), /Wrong code/)
  const blocked = await call(auth, 'login', { code }).catch((e) => e)
  assert.ok(blocked instanceof AccessError)
  assert.equal(blocked.status, 429)
  assert.match(blocked.message, /Zu viele Fehlversuche/)
  time += 1000
  await call(auth, 'login', { code })
  // A success resets the counter.
  for (let i = 0; i < 4; i++) await assert.rejects(call(auth, 'login', { code: 'x' }), /Wrong code/)
  await call(auth, 'login', { code })
  // The wait doubles and stops at 15 minutes.
  for (let i = 0; i < 20; i++) {
    time += 16 * 60000
    await assert.rejects(call(auth, 'login', { code: 'x' }), /Wrong code/)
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
