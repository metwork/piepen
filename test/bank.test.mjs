import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, generateKeyPairSync, verify } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { client, banking, vault, historyStart, download } from '../server/bank.mjs'
import {
  prepare,
  applyBank,
  available,
  category,
  learn,
  contracts,
  forecast,
  day,
} from '../shared/engine.mjs'

const today = '2026-03-01'
const make = (rows = []) => prepare({ balance: 100000, rows, tags: {}, cycles: {} })
const row = (date, amount, name, account = 'main') => ({ date, amount, name, account })
test('Lernen über Filialnummern hinweg und lokale Ausnahme', () => {
  const s = make(),
    r = row(today, -50, 'Shop 1234')
  learn(s, r, 'Shopping')
  assert.equal(category({ ...r, name: 'Shop 5555' }, s), 'Shopping')
  assert.equal(category({ ...r, cat: 'Haushalt' }, s), 'Haushalt')
})
test('Umbuchung einmal paaren, normale Zahlung behalten und manuell ausschließen', () => {
  const s = make([
    row(today, -500, 'Übertrag'),
    row(today, 500, 'Empfang', 'z'),
    row(today, -500, 'Kino'),
  ])
  assert.deepEqual(
    s.rows.map((r) => r.transfer),
    [true, true, false],
  )
  assert.equal(forecast(s, today, 1).daily, -500)
  s.rows[0].noTransfer = true
  assert.equal(
    prepare(s).rows.some((r) => r.transfer),
    false,
  )
})
test('Preisänderung über 15 Prozent nach stabiler Serie', () => {
  const s = make(
    ['12', '01', '02'].map((m, i) =>
      row((i ? '2026' : '2025') + '-' + m + '-18', i === 2 ? -1699 : -1299, 'Streaming'),
    ),
  )
  assert.equal(contracts(s, today)[0].increase, 400)
})
test('Verfügbare Einnahmen bis zur Gehaltszahlung mit gebuchten und erwarteten Ausgaben', () => {
  const s = make([
    row('2026-02-05', 100000, 'Gehalt'),
    row('2026-02-03', -4000, 'Strom'),
    row(today, -2700, 'Einkauf'),
  ])
  s.cycles = { 'gehalt|1': 1, 'strom|-1': 1 }
  const v = available(s, today)
  assert.equal(v.date, '2026-03-05')
  assert.equal(v.start, '2026-02-05')
  assert.equal(v.free, 100000 - 2700 - 4000)
  assert.equal(available(make(), today), null)
})
test('Typische Wochen mit Ausreißer', () => {
  const s = make(
    Array.from({ length: 35 }, (_, i) => row(day(today, -i), i ? -100 : -80000, 'Shop ' + i)),
  )
  assert.equal(forecast(s, today, 1).daily, -120)
})
test('Signierte Anfragen mit Testschlüssel', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const api = client('app', privateKey, async (url, o) => {
    const [header, data, sig] = o.headers.Authorization.slice(7).split('.')
    assert.equal(url, 'https://api.enablebanking.com/aspsps')
    assert.ok(
      verify(
        'RSA-SHA256',
        Buffer.from(header + '.' + data),
        publicKey,
        Buffer.from(sig, 'base64url'),
      ),
    )
    return Response.json({})
  })
  await api('/aspsps')
})
test('Verschlüsselter Serverstand und falscher Schlüssel', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fm-test-'))
  try {
    const path = join(dir, 'test.enc'),
      secret = randomBytes(32).toString('hex')
    const store = await vault(path, secret)
    store.data.links.push({ session: 'secret-test-session' })
    await store.save()
    assert.equal((await readFile(path)).includes('secret-test-session'), false)
    assert.deepEqual((await vault(path, secret)).data, store.data)
    await assert.rejects(vault(path, randomBytes(32).toString('hex')))
  } finally {
    await rm(join(dir, 'test.enc'), { force: true })
    await rm(dir, { recursive: true })
  }
})
test('Enable Banking simuliert · Freigabe, Seiten, Karte, Aktualisierung und Widerruf', async () => {
  let state,
    requests = 0,
    broken = false,
    revoked = false
  const store = { data: { accounts: [], links: [] }, save: async () => {} }
  const api = async (path, body, method) => {
    if (path.startsWith('/aspsps'))
      return { aspsps: [{ name: 'Test', country: 'DE', maximum_consent_validity: 86400 }] }
    if (path === '/auth') {
      state = body.state
      return { url: 'https://auth.enablebanking.com/test' }
    }
    if (path === '/sessions')
      return {
        session_id: 'private',
        accounts: [
          { uid: '1', currency: 'EUR', account_id: { iban: 'DE123' } },
          { uid: '2', currency: 'EUR', cash_account_type: 'CARD' },
        ],
      }
    if (path === '/sessions/private') {
      revoked = method === 'DELETE'
      return {}
    }
    requests++
    if (path.endsWith('/balances'))
      return {
        balances: [{ balance_type: 'CLBD', balance_amount: { currency: 'EUR', amount: '123.45' } }],
      }
    const second = path.includes('continuation_key=next')
    if (second && broken) throw Error('offline')
    return {
      transactions: [
        {
          entry_reference: second ? 'y' : 'x',
          booking_date: today,
          credit_debit_indicator: second ? 'CRDT' : 'DBIT',
          status: 'BOOK',
          transaction_amount: { currency: 'EUR', amount: '10.00' },
          merchant_category_code: second ? undefined : '5411',
          remittance_information: ['Shop'],
        },
      ],
      continuation_key: second ? null : 'next',
    }
  }
  const service = banking(api, store, 'http://127.0.0.1:5173/callback')
  await service.list('DE')
  const { nonce } = await service.start('Test', 'DE')
  await assert.rejects(service.finish(state, 'other', 'code'))
  await service.finish(state, nonce, 'code')
  await assert.rejects(service.finish(state, nonce, 'code'))
  await service.sync()
  await service.sync()
  assert.equal(requests, 6)
  const { accounts, links } = service.snapshot()
  assert.equal(accounts[1].kind, 'Girokonto')
  assert.equal(accounts[0].rows[0].mcc, '5411')
  assert.equal(accounts[0].rows[0].amount, -1000)
  assert.equal(accounts[0].rows[1].amount, 1000)
  assert.ok(!JSON.stringify(service.snapshot()).includes('private'))
  const s = applyBank(make(), accounts)
  const corrected = s.rows[0]
  corrected.cat = 'Shopping'
  await service.sync(true)
  applyBank(s, service.snapshot().accounts)
  assert.equal(s.rows.length, 4)
  assert.equal(
    s.rows.find((r) => r.bankId === corrected.bankId && r.account === corrected.account).cat,
    'Shopping',
  )
  const snapshot = JSON.stringify(accounts)
  broken = true
  await service.sync(true)
  assert.equal(JSON.stringify(service.snapshot().accounts), snapshot)
  assert.ok(service.snapshot().links[0].error)
  await service.disconnect(links[0].id)
  assert.equal(service.snapshot().accounts.length, 0)
  assert.ok(revoked)
})

test('Reconnecting waits for a running sync and revokes the replaced consent', async () => {
  let state,
    release,
    session = 0,
    failing = false
  const revoked = []
  const gate = new Promise((resolve) => {
    release = resolve
  })
  const store = { data: { accounts: [], links: [] }, save: async () => {} }
  const api = async (path, body, method) => {
    if (path.startsWith('/aspsps')) return { aspsps: [{ name: 'Test', country: 'DE' }] }
    if (path === '/auth') {
      state = body.state
      return { url: 'https://auth.enablebanking.com/test' }
    }
    if (path === '/sessions')
      return {
        session_id: 's' + ++session,
        accounts: [{ uid: 'u' + session, currency: 'EUR', account_id: { iban: 'DE123' } }],
      }
    if (method === 'DELETE') {
      if (failing) throw Error('offline')
      revoked.push(path)
      return {}
    }
    await gate
    return path.endsWith('/balances')
      ? {
          balances: [{ balance_type: 'CLBD', balance_amount: { currency: 'EUR', amount: '1.00' } }],
        }
      : { transactions: [] }
  }
  const service = banking(api, store, '')
  await service.list('DE')
  const begin = async () => {
    const { nonce } = await service.start('Test', 'DE')
    return [state, nonce, 'code']
  }
  await service.finish(...(await begin()))
  const second = await begin()
  const sync = service.sync(true)
  const finish = service.finish(...second)
  await assert.rejects(service.sync(true), /Beschäftigt/)
  release()
  assert.deepEqual(await sync, { successful: 1, total: 1 })
  await finish
  assert.deepEqual(revoked, ['/sessions/s1'])
  assert.equal(service.snapshot().links.length, 1)
  failing = true
  await service.finish(...(await begin()))
  assert.equal(store.data.links[0].session, 's3')
})

test('Transactions without an entry reference stay stable when transaction_id changes', async () => {
  const tx = (id, extra = {}) => ({
    transaction_id: id,
    booking_date: today,
    credit_debit_indicator: 'DBIT',
    transaction_amount: { currency: 'EUR', amount: '4.50' },
    creditor: { name: 'Cafe' },
    ...extra,
  })
  let transactions = [tx('a1'), tx('a2')]
  const api = async (path) =>
    path.endsWith('/balances')
      ? {
          balances: [
            { balance_type: 'CLBD', balance_amount: { currency: 'EUR', amount: '10.00' } },
          ],
        }
      : { transactions }
  const load = (old) => download(api, { id: 'one', uid: '1', name: 'A' }, old, today)
  const first = await load()
  assert.equal(first.rows.length, 2)
  transactions = [tx('b1'), tx('b2')]
  assert.deepEqual((await load(first)).rows, first.rows)
  // Rows imported by older versions carry a hash of the unstable transaction_id.
  const legacy = { ...first, rows: first.rows.map((r, i) => ({ ...r, bankId: 'legacy' + i })) }
  assert.deepEqual(
    (await load(legacy)).rows.map((r) => r.bankId),
    ['legacy0', 'legacy1'],
  )
  transactions.push(tx('b3'))
  assert.equal((await load(legacy)).rows.length, 3)
  // A referenced twin must keep its own row, regardless of the order in the response.
  transactions = [tx('c1', { entry_reference: 'ref' })]
  const referenced = await load()
  transactions = [tx('d1'), tx('d2', { entry_reference: 'ref' })]
  assert.equal((await load(referenced)).rows.length, 2)
})

test('Alle Abrufzeiträume einschließlich Schaltjahr', () => {
  const expected = {
    '90d': '2023-12-01',
    '180d': '2023-09-02',
    '1y': '2023-02-28',
    '2y': '2022-02-28',
    '3y': '2021-02-28',
    '5y': '2019-02-28',
  }
  for (const [range, start] of Object.entries(expected))
    assert.equal(historyStart('2024-02-29', range), start)
  assert.throws(() => historyStart(today, '4y'))
})
test('Historie pro Konto zusammenführen, Fehler und doppelte Abrufe ohne Datenverlust', async () => {
  const accounts = [
    { id: 'one', uid: 'private1', name: 'A' },
    { id: 'two', uid: 'private2', name: 'B' },
  ]
  const link = { accounts, until: '2099-01-01' }
  let saves = 0,
    broken = false,
    failSave = false
  const store = {
    data: { accounts: [], links: [link] },
    previousRows: (id) =>
      id === 'one' ? [{ bankId: 'old', date: '2018-01-01', amount: 100, name: 'Alt' }] : [],
    save: () => {
      if (failSave) throw Error('Speicherfehler')
      saves++
    },
  }
  const requests = []
  const api = async (path) => {
    if (path.endsWith('/balances'))
      return {
        balances: [{ balance_type: 'CLBD', balance_amount: { currency: 'EUR', amount: '7.50' } }],
      }
    const url = new URL(path, 'https://example.invalid')
    requests.push(url)
    const q = url.searchParams
    const next = q.get('continuation_key')
    if (next && broken) throw Error('offline')
    const history = q.has('date_to') && q.get('date_from') === historyStart(q.get('date_to'), '5y')
    return {
      transactions: [
        {
          entry_reference: next ? 'prior' : 'same',
          booking_date: next ? '2023-01-01' : '2026-03-01',
          credit_debit_indicator: 'DBIT',
          transaction_amount: { currency: 'EUR', amount: '1.00' },
        },
      ],
      continuation_key: history && !next ? 'page2' : null,
    }
  }
  const service = banking(api, store, '', () => '180d')
  await service.sync()
  assert.equal(requests.length, 2)
  const now = store.data.accounts[0].syncThrough
  assert.equal(requests[0].searchParams.get('date_from'), day(now, -180))
  assert.equal(store.data.accounts[0].rows.length, 2)
  assert.ok(!JSON.stringify(service.snapshot().links).includes('private'))
  const other = store.data.accounts[1]
  const prior = structuredClone(store.data.accounts[0])
  broken = true
  await assert.rejects(service.backfill('one', '5y'), /offline/)
  assert.deepEqual(store.data.accounts[0], prior)
  broken = false
  failSave = true
  await assert.rejects(service.backfill('one', '5y'), /Speicherfehler/)
  assert.deepEqual(store.data.accounts[0], prior)
  failSave = false
  assert.deepEqual(await service.backfill('one', '5y'), { added: 1, earliest: '2018-01-01' })
  assert.equal((await service.backfill('one', '5y')).added, 0)
  assert.equal((await service.backfill('one', '90d')).added, 0)
  assert.equal(store.data.accounts[0].rows.length, 3)
  assert.equal(store.data.accounts[1], other)
  assert.ok(requests.slice(2).every((u) => u.pathname.includes('private1')))
  assert.equal(saves, 4)
  await service.sync(true)
  assert.equal(requests.at(-2).searchParams.get('date_from'), day(now, -14))
  await assert.rejects(service.backfill('unknown', '1y'), /nicht verbunden/)
  link.until = '2000-01-01'
  await assert.rejects(service.backfill('one', '1y'), /abgelaufen/)
})
