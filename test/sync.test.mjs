import { banking } from '../server/bank.mjs'
import { parse } from 'yaml'
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, generateKeyPairSync, sign, createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { encodeCBOR } from '@levischuck/tiny-cbor'
import { openStore, changes } from '../server/store.mjs'
import { access, pushService } from '../server/access.mjs'
import { prepare, setContract, contracts, available } from '../shared/engine.mjs'

const secret = randomBytes(32).toString('hex')
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'fm-db-'))
  const db = openStore(dir, secret)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true })
  })
  return { dir, db }
}
const state = () => prepare({ balance: 11000, rows: [], tags: {}, cycles: {} })
test('SQLite · Versionskonflikt, Bankübernahme, verschlüsseltes Backup und Restore', (t) => {
  const { db, dir } = fixture(t)
  const value = state()
  value.accounts[0].name = 'Private Testbank'
  assert.equal(db.commit(value, 0), true)
  assert.equal(db.commit(state(), 0), false)
  const bank = db.bankStore()
  bank.data.accounts.push({
    id: 'xyz',
    kind: 'Kreditkarte',
    balance: -500,
    rows: [],
    updated: 'v1',
  })
  bank.save()
  assert.equal(db.read('finance').balance, 10500)
  assert.equal(db.version(), 2)
  const backup = db.backup(true)
  assert.equal(db.backup(true), undefined)
  assert.equal(backup.bytes.includes('Private Testbank'), false)
  const file = join(dir, 'backups', backup.name)
  const destination = join(dir, 'restore')
  const dest = openStore(destination, secret)
  try {
    dest.restore(file)
    assert.deepEqual(dest.read('finance'), db.read('finance'))
    assert.deepEqual(dest.read('bank'), db.read('bank'))
    assert.throws(() => dest.restore(file))
  } finally {
    dest.close()
  }
  assert.ok(!readFileSync(join(destination, 'piepen.sqlite')).includes('Private Testbank'))
  assert.throws(() => openStore(destination, randomBytes(32).toString('hex')))
})
test('Hinweise auf Preisänderung und ungewöhnliche Ausgabe nur bei neuen Umsätzen', () => {
  const old = state()
  old.rows = ['01', '02'].map((m) => ({
    date: '2026-' + m + '-02',
    name: 'Abo',
    amount: -1000,
    account: 'main',
  }))
  const next = structuredClone(old)
  next.rows.push(
    { name: 'Abo', amount: -1350, account: 'main', date: '2026-03-02' },
    { name: 'Shop', amount: -50000, account: 'main', date: '2026-03-02' },
  )
  assert.deepEqual(changes(old, next, '2026-03-02'), ['price', 'expense'])
  assert.deepEqual(changes(next, next, '2026-03-02'), [])
})
test('Push-Abos · Zustellung simulieren und abgelaufene Geräte entfernen', async (t) => {
  const { db } = fixture(t)
  let count = 0
  const service = pushService(db, 'mailto:user@example.org', async (sub, msg) => {
    assert.deepEqual(JSON.parse(msg), { alerts: ['price'] })
    count++
    throw Object.assign(Error(), { statusCode: 410 })
  })
  service.subscribe({
    endpoint: 'https://web.push.apple.com/test',
    keys: { auth: 'a', p256dh: 'b' },
  })
  await service.notify(['price'])
  await service.notify(['price'])
  assert.equal(count, 1)
})
test('WebAuthn mit simuliertem Authenticator · Registrierung, Abmeldung und Login', async (t) => {
  const { db } = fixture(t)
  const origin = 'https://app.example.org'
  const api = access(db, origin, secret)
  const req = { headers: {} },
    res = {
      setHeader(k, v) {
        req.headers.cookie = v.split(';')[0]
      },
    }
  const call = (name, args = {}) => api.route(name, args, req, res)
  await assert.rejects(call('register-options'))
  await call('login', { code: secret })
  const initial = await call('register-options')
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  const jwk = publicKey.export({ format: 'jwk' })
  const id = randomBytes(32)
  const hash = (v) => createHash('sha256').update(v).digest()
  const enc = (v) => Buffer.from(v).toString('base64url')
  const client = (type, challenge) => Buffer.from(JSON.stringify({ type, origin, challenge }))
  const rp = hash('app.example.org')
  const cose = encodeCBOR(
    new Map([
      [1, 2],
      [3, -7],
      [-1, 1],
      [-2, new Uint8Array(Buffer.from(jwk.x, 'base64url'))],
      [-3, new Uint8Array(Buffer.from(jwk.y, 'base64url'))],
    ]),
  )
  const authData = Buffer.concat([
    rp,
    Buffer.from([69, 0, 0, 0, 0]),
    Buffer.alloc(16),
    Buffer.from([0, 32]),
    id,
    cose,
  ])
  const att = encodeCBOR(
    new Map([
      ['fmt', 'none'],
      ['attStmt', new Map()],
      ['authData', new Uint8Array(authData)],
    ]),
  )
  const base = { id: enc(id), rawId: enc(id), type: 'public-key', clientExtensionResults: {} }
  await call('register-finish', {
    id: initial.id,
    name: ' Test phone ',
    response: {
      ...base,
      response: {
        clientDataJSON: enc(client('webauthn.create', initial.options.challenge)),
        attestationObject: enc(att),
      },
    },
  })
  await call('logout')
  assert.equal((await call('session')).authenticated, false)
  const challenge = await call('authenticate-options')
  // Anonymous requests must not block a sign-in that is already in progress.
  for (let i = 0; i < 600; i++) await call('authenticate-options')
  await assert.rejects(
    call('authenticate-finish', { id: challenge.id.replace(/^./, (c) => (c === 'A' ? 'B' : 'A')) }),
  )
  const data = client('webauthn.get', challenge.options.challenge)
  const auth = Buffer.concat([rp, Buffer.from([5, 0, 0, 0, 1])])
  const signature = sign('sha256', Buffer.concat([auth, hash(data)]), privateKey)
  const answer = {
    id: challenge.id,
    response: {
      ...base,
      response: {
        authenticatorData: enc(auth),
        clientDataJSON: enc(data),
        signature: enc(signature),
      },
    },
  }
  await call('authenticate-finish', answer)
  assert.ok((await call('session')).authenticated)
  await assert.rejects(call('authenticate-finish', answer))
  const [passkey] = (await call('passkeys')).passkeys
  assert.equal(passkey.id, enc(id))
  assert.equal(passkey.name, 'Test phone')
  assert.ok(passkey.created && passkey.lastUsed)
  assert.equal('publicKey' in passkey, false)
  // Removing a passkey also ends every other session, such as one on a lost device.
  const owner = req.headers.cookie
  await call('login', { code: secret })
  const lost = req.headers.cookie
  req.headers.cookie = owner
  await assert.rejects(call('remove-passkey', { id: 'unknown' }))
  await call('remove-passkey', { id: passkey.id })
  assert.ok((await call('session')).authenticated)
  assert.equal((await call('session')).passkeys, 0)
  assert.equal(api.session({ headers: { cookie: lost } }), undefined)
  await assert.rejects(call('authenticate-options'))
  await call('logout-all')
  assert.equal(api.session({ headers: { cookie: owner } }), undefined)
  for (const name of ['passkeys', 'remove-passkey', 'logout-all']) await assert.rejects(call(name))
})
test('Compose · lokaler Dienst, persistenter Datenpfad und optionales HTTPS', () => {
  const app = parse(readFileSync('compose.yaml', 'utf8')).services.piepen
  assert.deepEqual(app.ports, ['127.0.0.1:5173:5173'])
  assert.ok(app.volumes.includes('finanzdaten:/data'))
  assert.ok(app.read_only)
  const proxy = parse(readFileSync('compose.https.yaml', 'utf8')).services.caddy
  assert.equal(proxy.depends_on.piepen.condition, 'service_healthy')
  assert.ok(proxy.ports.includes('443:443'))
})

test('Tägliches Prognosearchiv bleibt bei wiederholtem Aufruf und Client-Updates erhalten', (t) => {
  const { db } = fixture(t)
  db.commit(state(), 0)
  const snapshot = db.read('finance').archive[0]
  assert.equal(snapshot.balances[30], 11000)
  db.capture(snapshot.date)
  assert.equal(db.version(), 1)
  const value = state()
  value.archive = [{ date: 'untrusted' }]
  db.commit(value, 1)
  assert.deepEqual(db.read('finance').archive, [snapshot])
  db.capture('2099-12-31')
  assert.equal(db.read('finance').archive.length, 1)
  assert.equal(db.read('finance').archive[0].date, '2099-12-31')
})

test('Zeitraum und manuelle Verträge bleiben ohne Buchung in SQLite erhalten', (t) => {
  const { db } = fixture(t)
  const value = state()
  value.availableUntil = 'month'
  setContract(value, null, {
    name: 'Demo',
    account: 'main',
    amount: -345,
    interval: 1,
    start: '2026-03-20',
    end: '2026-03-31',
  })
  assert.equal(db.commit(value, 0), true)
  const loaded = prepare(db.read('finance'))
  assert.equal(loaded.rows.length, 0)
  assert.equal(loaded.balance, 11000)
  assert.equal(contracts(loaded, '2026-03-03')[0].name, 'Demo')
  assert.equal(available(loaded, '2026-03-03').free, -345)
  assert.equal(available(loaded, '2026-04-01').free, 0)
})

test('Bankabruf zählt Teilfehler und bewahrt Reihenfolge und ausgeschlossene Konten', async (t) => {
  const { db } = fixture(t),
    calls = []
  const accounts = ['a', 'b', 'c'].map((id) => ({ id, uid: id, name: id, kind: 'Girokonto' }))
  const store = db.bankStore({ accounts: [], links: [{ accounts, until: '2099-01-01' }] })
  let fail = false
  const api = async (path) => {
    calls.push(path)
    if (fail && path.includes('/b/')) throw Error('offline')
    return path.endsWith('/balances')
      ? {
          balances: [{ balance_type: 'CLBD', balance_amount: { currency: 'EUR', amount: '7.50' } }],
        }
      : { transactions: [] }
  }
  const bank = banking(api, store)
  assert.deepEqual(await bank.sync(true), { successful: 3, total: 3 })
  const state = db.read('finance')
  state.accounts = [state.accounts[2], state.accounts[1]]
  assert.ok(db.commit(state, db.version()))
  calls.length = 0
  fail = true
  const restarted = banking(api, db.bankStore())
  assert.deepEqual(await restarted.sync(true), { successful: 1, total: 2 })
  assert.equal(
    calls.some((p) => p.includes('/a/')),
    false,
  )
  await assert.rejects(restarted.backfill('a', '1y'), /nicht verbunden/)
  const current = db.read('finance')
  assert.deepEqual(
    current.accounts.map((a) => a.id),
    ['c', 'b'],
  )
  assert.equal(current.balance, 1500)
  assert.deepEqual(current.excludedBankIds, ['a'])
  assert.equal(
    db.read('bank').accounts.some((a) => a.id === 'a'),
    false,
  )
  current.excludedBankIds = []
  assert.ok(db.commit(current, db.version()))
  fail = false
  assert.deepEqual(await restarted.sync(true), { successful: 3, total: 3 })
  assert.deepEqual(
    db.read('finance').accounts.map((a) => a.id),
    ['c', 'b', 'a'],
  )
})
test('Abgelaufene Freigabe und ausgeschlossene Konten beim automatischen Abruf', async () => {
  const data = {
    links: [{ accounts: [{ id: 'a' }, { id: 'b' }], until: '2000-01-01' }],
    accounts: [],
  }
  const bank = banking(() => assert.fail(), { data, save() {}, isExcluded: (id) => id === 'a' })
  assert.deepEqual(await bank.sync(), { successful: 0, total: 1 })
  assert.deepEqual(await bank.sync(), { successful: 0, total: 0 })
})

test('Vor dem Update entferntes Konto bleibt bei vorhandenem Bankcache ausgeschlossen', (t) => {
  const { db } = fixture(t)
  db.put('finance', state())
  db.put('bank', { links: [], accounts: [{ id: 'removed', bank: true, rows: [], balance: 300 }] })
  const store = db.bankStore()
  assert.ok(store.isExcluded('removed'))
  store.save()
  assert.deepEqual(
    db.read('finance').accounts.map((a) => a.id),
    ['main'],
  )
  assert.deepEqual(db.read('finance').excludedBankIds, ['removed'])
})
