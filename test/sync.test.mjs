import { banking } from '../server/bank.mjs'
import { parse } from 'yaml'
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStore, changes } from '../server/store.mjs'
import { pushService } from '../server/push.mjs'
import { bookingKey, prepare, setContract, contracts, available, iso } from '../shared/engine.mjs'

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
test('SQLite · version conflict, bank import, encrypted backup and restore', (t) => {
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
  assert.equal(db.lastBackup(), 0)
  // One made by hand does not count as the daily one, one of an older version does.
  db.backup()
  assert.equal(db.lastBackup(), 0)
  const older = join(dir, 'backups', 'fm-2026-01-01.fmb')
  writeFileSync(older, '')
  utimesSync(older, 1, 1)
  assert.equal(db.lastBackup(), 1000)
  const backup = db.backup(true)
  assert.equal(db.backup(true), undefined)
  assert.equal(backup.bytes.includes('Private Testbank'), false)
  const file = join(dir, 'backups', backup.name)
  assert.equal(db.lastBackup(), statSync(file).mtimeMs)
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
test('Price change and unusual expense alerts only for new transactions', () => {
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
  // The bank can book for Monday on the Saturday before.
  for (const today of ['2026-02-28', '2026-03-02'])
    assert.deepEqual(changes(old, next, today), ['price', 'expense'], today)
  assert.deepEqual(changes(next, next, '2026-03-02'), [])
})
test('An unusual expense is compared with the same shop, however it was paid', () => {
  const paypal = 'PayPal Europe S.a.r.l. et Cie S.C.A'
  const pay = (shop, amount, date) => ({
    account: 'main',
    date,
    name: paypal,
    note: `1234567890123/PP.1234.PP/. ${shop}, Ihr Einkauf bei ${shop}`,
    amount,
  })
  const direct = (name, amount, date) => ({ ...pay('', amount, date), name, note: '' })
  const dates = ['2026-01-07', '2026-01-23', '2026-02-11', '2026-02-20']
  const old = state()
  old.rows = dates.flatMap((date, i) => [
    pay('Testladen', -1000 - i * 100, date),
    pay('Musikhaus Muster', -15000 - i * 100, date),
    pay('', -900 - i * 100, date),
  ])
  const alerts = (...rows) => changes(old, { ...old, rows: [...old.rows, ...rows] }, '2026-03-02')
  const at = '2026-03-02'
  // Far more than usual there, and at least 100 euros.
  assert.deepEqual(alerts(pay('Testladen', -10500, at)), ['expense'])
  assert.deepEqual(alerts(direct('Testladen', -10500, at)), ['expense'])
  assert.deepEqual(alerts(pay('Testladen', -9500, at)), [])
  assert.deepEqual(alerts(pay('Musikhaus Muster', -16000, at)), [])
  // A new shop has nothing to compare with, and neither has a purchase that names none.
  for (const shop of ['Buchladen Muster', '']) {
    assert.deepEqual(alerts(pay(shop, -10500, at)), [], shop)
    assert.deepEqual(alerts(pay(shop, -31000, at)), ['expense'], shop)
  }
})
test('Push subscriptions · simulated delivery and removal of expired devices', async (t) => {
  const { db } = fixture(t)
  let count = 0
  const service = pushService(db, 'mailto:user@example.org', async (sub, msg) => {
    assert.deepEqual(JSON.parse(msg), {
      alerts: ['price'],
      body: 'A contract has become more expensive.',
    })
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
  for (const sub of [{ endpoint: 'http://evil.example/x' }, { endpoint: 42 }, null])
    assert.throws(() => service.subscribe(sub), { status: 400 })
  await assert.rejects(service.notify(['test'], 'https://web.push.apple.com/test'), {
    status: 404,
  })
})
test('Notifications speak the language of the installation', async (t) => {
  const { db } = fixture(t)
  const sent = []
  const send = async (sub, message) => sent.push(JSON.parse(message).body)
  const service = pushService(db, 'mailto:user@example.org', send)
  const endpoint = 'https://web.push.apple.com/test'
  service.subscribe({ endpoint, keys: { auth: 'a', p256dh: 'b' } })
  await service.notify(['price', 'expense'])
  db.put('language', 'de')
  await service.notify(['price', 'expense'])
  assert.deepEqual(sent, [
    'A contract has become more expensive. Unusual expense detected.',
    'Ein Vertrag wurde teurer. Ungewöhnliche Ausgabe erkannt.',
  ])
})
test('Compose · local service, persistent data path and optional HTTPS', () => {
  const app = parse(readFileSync('compose.yaml', 'utf8')).services.piepen
  assert.deepEqual(app.ports, ['127.0.0.1:5173:5173'])
  assert.ok(app.volumes.includes('finanzdaten:/data'))
  assert.ok(app.read_only)
  const proxy = parse(readFileSync('compose.https.yaml', 'utf8')).services.caddy
  assert.equal(proxy.depends_on.piepen.condition, 'service_healthy')
  assert.ok(proxy.ports.includes('443:443'))
})

test('The daily forecast archive survives repeated calls and client updates', (t) => {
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

test('Range and manual contracts persist in SQLite without transactions', (t) => {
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

test('A bank sync counts partial failures and keeps order and excluded accounts', async (t) => {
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
  await assert.rejects(restarted.backfill('a', '1y'), /not connected/)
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
test('A closed account keeps its bookings and is not fetched until it is opened again', async (t) => {
  const { dir, db } = fixture(t)
  const accounts = ['a', 'b'].map((id) => ({ id, uid: id, name: id, kind: 'Girokonto' }))
  const store = db.bankStore({
    accounts: [],
    links: [{ id: 'link', accounts, until: '2099-01-01' }],
  })
  let fetched = new Set()
  const gone = Object.assign(Error('Enable Banking HTTP 404'), {
    providerCode: 'ACCOUNT_DOES_NOT_EXIST',
  })
  let known = true
  const api = async (path) => {
    const [, , id] = path.split('/')
    fetched.add(id)
    if (id === 'a' && !known) throw gone
    if (path.endsWith('/balances'))
      return {
        balances: [{ balance_type: 'CLBD', balance_amount: { currency: 'EUR', amount: '7.50' } }],
      }
    return {
      transactions: [
        {
          status: 'BOOK',
          entry_reference: id,
          booking_date: iso(new Date()),
          transaction_amount: { currency: 'EUR', amount: '1.00' },
          credit_debit_indicator: 'DBIT',
          creditor: { name: 'Testladen' },
        },
      ],
    }
  }
  const bank = banking(api, store)
  assert.deepEqual(await bank.sync(true), { successful: 2, total: 2, added: 2 })
  known = false
  assert.deepEqual(await bank.sync(true), { successful: 1, total: 2 })
  assert.equal(bank.snapshot().links[0].failedCount, 1)

  const mark = (db, closed) => {
    const state = db.read('finance')
    if (closed) state.accounts.find((a) => a.id === 'a').closed = true
    else delete state.accounts.find((a) => a.id === 'a').closed
    assert.ok(db.commit(state, db.version()))
  }
  mark(db, true)
  const [link] = bank.snapshot().links
  assert.deepEqual([link.failedCount, link.error, link.accounts[0].failed], [0, '', false])
  await assert.rejects(bank.backfill('a', '1y'), /not connected/)
  // Also after a restart.
  const reopened = openStore(dir, secret)
  try {
    const restarted = banking(api, reopened.bankStore())
    for (const options of [[true], [true, true], []]) {
      fetched = new Set()
      await restarted.sync(...options)
      assert.ok(!fetched.has('a'), String(options))
    }
    const state = reopened.read('finance')
    assert.deepEqual([state.balance, state.rows.map((r) => r.account).sort()], [750, ['a', 'b']])
    assert.deepEqual(state.excludedBankIds, [])

    known = true
    mark(reopened, false)
    assert.deepEqual(await restarted.sync(true), { successful: 2, total: 2 })
    assert.equal(reopened.read('finance').balance, 1500)
    assert.equal(reopened.read('finance').rows.length, 2)
  } finally {
    reopened.close()
  }
})
test('A consent request works once, also with the encrypted store', async (t) => {
  const { db } = fixture(t)
  let state
  const api = async (path, body) => {
    if (path.startsWith('/aspsps')) return { aspsps: [{ name: 'Test', country: 'DE' }] }
    if (path === '/sessions') return { session_id: 's', accounts: [{ uid: 'u', currency: 'EUR' }] }
    state = body.state
    return { url: 'https://auth.enablebanking.com/test' }
  }
  const service = banking(api, db.bankStore(), '')
  const { nonce } = await service.start('Test', 'DE')
  await service.finish(state, nonce, 'code')
  assert.deepEqual(db.read('consents'), [])
  await assert.rejects(service.finish(state, nonce, 'code'), /Unknown or expired/)
})
test('Expired consent and excluded accounts during automatic sync', async () => {
  const data = {
    links: [{ accounts: [{ id: 'a' }, { id: 'b' }], until: '2000-01-01' }],
    accounts: [],
  }
  const bank = banking(() => assert.fail(), { data, save() {}, isExcluded: (id) => id === 'a' })
  assert.deepEqual(await bank.sync(), { successful: 0, total: 1 })
  assert.deepEqual(await bank.sync(), { successful: 0, total: 0 })
})

test('An account removed before the update stays excluded despite the bank cache', (t) => {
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

test('A sync goes on from what the bank delivered before, without what the user added', (t) => {
  const { db } = fixture(t)
  const booking = {
    bankId: 'x',
    date: '2026-03-01',
    amount: -1200,
    name: 'Testladen',
    note: 'Einkauf',
    peer: 'hash of the other number',
    iban: 'DE00123456780000004711',
    own: 'hash of the own number',
    mcc: '5411',
    country: 'DE',
    purchaseDate: '2026-02-27',
    reservedOn: '2026-02-28',
  }
  const account = {
    balance: 8800,
    balanceAt: '2026-03-02',
    balanceType: 'CLBD',
    transactionsAt: '2026-03-02T08:00:00.000Z',
    updated: '2026-03-02T08:00:01.000Z',
    pending: [],
    pendingReport: { PDNG: 0 },
    syncThrough: '2026-03-02',
    history: { requested: '2025-03-02' },
    shortDays: 90,
  }
  const value = state()
  value.accounts.push({ id: 'one', bank: true, name: 'Nordbank', named: true, ...account })
  value.rows.push(
    { account: 'one', cat: 'Haushalt', memo: 'Notiz', ...booking },
    { account: 'one', date: '2026-03-01', amount: -100, name: 'Entered by hand' },
  )
  assert.ok(db.commit(value, 0))
  const { previousAccount } = db.bankStore()
  assert.deepEqual(previousAccount('one'), { ...account, rows: [booking] })
  assert.deepEqual(previousAccount('main'), { rows: [] })
})

test('A change that crosses a training is stored and trained again', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'fm-db-'))
  let trainings = 0
  const db = openStore(dir, secret, undefined, () => trainings++)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true })
  })
  const value = state()
  const ml = { cat: 'Lebensmittel', score: 0.7 }
  value.mlStats = { trainedAt: new Date().toISOString() }
  value.rows.push({ account: 'main', amount: -250, date: '2026-03-01', name: 'Testladen', ml })
  assert.equal(db.commit(value, 0, true), true)
  await null
  const trained = db.read('finance')
  trained.rows[0].ml = { cat: 'Restaurants', score: 0.9 }
  db.publishTraining(trained)

  // The device does not know the new guess yet. Its own one stays until the next training.
  value.rows[0].memo = 'Test'
  assert.equal(db.commit(value, 1), true)
  await null
  const [r] = db.read('finance').rows
  assert.deepEqual([r.memo, r.ml, trainings], ['Test', ml, 2])
})

test('An excluded first import survives SQLite reopen and can be reactivated', async (t) => {
  const { dir, db } = fixture(t)
  const id = 'missing'
  const store = db.bankStore({
    accounts: [],
    links: [{ accounts: [{ id, uid: id, name: 'Test' }], until: '2099-01-01' }],
  })
  const service = banking(async () => {
    throw Error('fetch failed')
  }, store)
  await service.sync(true)
  assert.equal(db.read('bank').links[0].accounts[0].events[0].code, 'NETWORK')
  assert.ok(
    db.commit(
      { accounts: [], rows: [], tags: {}, cycles: {}, excludedBankIds: [id] },
      db.version(),
    ),
  )
  const reopened = openStore(dir, secret)
  try {
    const bank = reopened.bankStore()
    assert.ok(bank.isExcluded(id))
    const blocked = banking(async () => {
      throw Error('Unexpected request')
    }, bank)
    assert.deepEqual(await blocked.sync(true), { successful: 0, total: 0 })
    assert.equal(blocked.snapshot().links[0].failedCount, 0)
    const state = reopened.read('finance')
    state.excludedBankIds = []
    assert.ok(reopened.commit(state, reopened.version()))
    assert.equal(bank.isExcluded(id), false)
  } finally {
    reopened.close()
  }
})

test('A reconnected bank keeps everything it once delivered for older bookings', async (t) => {
  const { db } = fixture(t)
  const accounts = [{ id: 'one', uid: 'one', name: 'Test', own: 'hash of the own number' }]
  const store = db.bankStore({ accounts: [], links: [{ accounts, until: '2099-01-01' }] })
  let transactions = [
    {
      entry_reference: '1',
      booking_date: '2026-03-04',
      transaction_date: '2026-03-02',
      credit_debit_indicator: 'DBIT',
      transaction_amount: { currency: 'EUR', amount: '10' },
      creditor: { name: 'Testladen', postal_address: { country: 'AT' } },
      creditor_account: { iban: 'DE00111122223333444455' },
      remittance_information: ['VISA Kartenzahlung'],
      merchant_category_code: '5411',
    },
  ]
  const bank = banking(
    async (path) =>
      path.endsWith('/balances')
        ? {
            balances: [{ balance_type: 'CLBD', balance_amount: { currency: 'EUR', amount: '1' } }],
          }
        : { transactions },
    store,
  )
  await bank.sync(true)
  const [before] = db.read('finance').rows
  assert.equal(before.iban, 'DE00111122223333444455')
  for (const field of ['bankId', 'name', 'note', 'peer', 'own', 'mcc', 'country', 'purchaseDate'])
    assert.ok(before[field], field)

  // A new connection starts without the cached bookings and may only deliver recent ones.
  store.data.accounts = []
  transactions = []
  await bank.sync(true)
  assert.deepEqual(db.read('finance').rows, [before])
  assert.equal(store.data.accounts[0].rows[0].iban, before.iban)
})

test('New bookings stay marked until somebody has looked at them', async (t) => {
  const { db } = fixture(t)
  const accounts = ['one', 'two'].map((id) => ({ id, uid: id, name: id }))
  const store = db.bankStore({ accounts: [], links: [{ accounts, until: '2099-01-01' }] })
  const booking = (reference, name = 'Testladen', amount = '10') => ({
    entry_reference: reference,
    booking_date: '2026-03-0' + reference,
    credit_debit_indicator: 'DBIT',
    transaction_amount: { currency: 'EUR', amount },
    creditor: { name },
  })
  const lists = { one: [booking('5')], two: [booking('5')] }
  const bank = banking(
    async (path) =>
      path.endsWith('/balances')
        ? {
            balances: [{ balance_type: 'CLBD', balance_amount: { currency: 'EUR', amount: '1' } }],
          }
        : { transactions: lists[path.split('/')[2]] },
    store,
  )
  const marked = () => {
    const keys = new Set(db.unseen())
    const rows = db.read('finance').rows.filter((r) => keys.has(bookingKey(r)))
    assert.equal(rows.length, keys.size)
    return rows.map((r) => r.account + ' ' + r.date.at(-1)).sort()
  }
  await bank.sync(true)
  assert.deepEqual(marked(), [], 'the first import is the history')

  // Both accounts use the same references, and an empty bank notice needs nobody.
  lists.one.push(booking('6'), booking('7'), booking('8', 'Rechnungsabschluss', '0'))
  lists.two.push(booking('6'))
  await bank.sync()
  assert.deepEqual(marked(), [], 'nothing was due yet')
  await bank.sync(true)
  assert.deepEqual(marked(), ['one 6', 'one 7', 'two 6'])
  await bank.sync(true)
  assert.deepEqual(marked(), ['one 6', 'one 7', 'two 6'], 'they stay until they were seen')

  const version = db.version()
  const six = db.read('finance').rows.find((r) => r.account === 'one' && r.date.endsWith('6'))
  db.markSeen([bookingKey(six), 'one/unknown'])
  assert.deepEqual(marked(), ['one 7', 'two 6'])
  assert.equal(db.version(), version, 'edits on other devices go on undisturbed')

  lists.one.push(booking('4'))
  assert.equal((await bank.backfill('one', '1y')).added, 1)
  assert.deepEqual(marked(), ['one 7', 'two 6'], 'an import of older bookings is no news')

  // A result that cannot be stored keeps its marks for the next attempt.
  lists.one.push(booking('9'))
  store.data.circular = store.data
  await assert.rejects(bank.sync(true), /circular/)
  assert.deepEqual(marked(), ['one 7', 'two 6'])
  delete store.data.circular
  store.save()
  assert.deepEqual(marked(), ['one 7', 'one 9', 'two 6'])

  const state = db.read('finance')
  state.accounts = state.accounts.filter((a) => a.id === 'one')
  state.rows = state.rows.filter((r) => r.account === 'one')
  assert.ok(db.commit(state, db.version()))
  await bank.sync(true)
  assert.deepEqual(marked(), ['one 7', 'one 9'], 'the marks of a removed account go with it')
})

test('Independent balance and transaction snapshots preserve the other half in SQLite', async (t) => {
  const { db } = fixture(t)
  const store = db.bankStore({
    accounts: [],
    links: [{ accounts: [{ id: 'one', uid: 'one', name: 'Test' }], until: '2099-01-01' }],
  })
  let phase = 1
  const bank = banking(async (path) => {
    if (path.endsWith('/balances')) {
      if (phase === 3)
        throw Object.assign(Error('Enable Banking HTTP 400'), { providerCode: 'ASPSP_ERROR' })
      return {
        balances: [
          { balance_type: 'CLBD', balance_amount: { currency: 'EUR', amount: String(phase) } },
        ],
      }
    }
    if (phase === 2) throw Error('fetch failed')
    return {
      transactions: [
        {
          status: phase === 1 ? 'PDNG' : 'BOOK',
          entry_reference: 'ref',
          booking_date: '2026-03-01',
          credit_debit_indicator: 'DBIT',
          transaction_amount: { currency: 'EUR', amount: '1' },
        },
      ],
    }
  }, store)
  await bank.sync(true)
  const first = db.read('finance').accounts[0]
  assert.equal(first.pending.length, 1)
  phase = 2
  assert.deepEqual(await bank.sync(true), { successful: 0, total: 1, partial: 1 })
  const second = db.read('finance').accounts[0]
  assert.equal(second.balance, 200)
  assert.equal(second.transactionsAt, first.transactionsAt)
  assert.deepEqual(second.pending, first.pending)
  assert.equal(second.partial, 'transactions')
  // A new consent can have an empty cache even when finance has a valid last balance.
  store.data.accounts = []
  phase = 3
  await bank.sync(true)
  const next = db.read('finance')
  assert.equal(next.balance, 200)
  assert.equal(next.accounts[0].balanceAt, second.balanceAt)
  assert.equal(next.accounts[0].partial, 'balance')
  assert.equal(next.accounts[0].pending.length, 0)
  assert.equal(next.rows.length, 1)
  phase = 4
  await bank.sync(true)
  assert.equal(db.read('finance').accounts[0].partial, null)
})
