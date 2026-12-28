import test from 'node:test'
import assert from 'node:assert/strict'
import { createCipheriv, randomBytes, generateKeyPairSync, verify } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { banking } from '../server/bank.mjs'
import { historyStart } from '../server/bank-bookings.mjs'
import { client } from '../server/enable-banking.mjs'
import { readOldBankFile } from '../server/old-bank-file.mjs'
import {
  prepare,
  applyBank,
  available,
  category,
  learn,
  contracts,
  forecast,
  day,
  unnamed,
} from '../shared/engine.mjs'
import { download } from './download.mjs'

const today = '2026-03-01'
const make = (rows = []) => prepare({ balance: 100000, rows, tags: {}, cycles: {} })
const row = (date, amount, name, account = 'main') => ({ date, amount, name, account })
test('Learning ignores branch numbers and keeps a local exception', () => {
  const s = make(),
    r = row(today, -50, 'Shop 1234')
  learn(s, r, 'Shopping')
  assert.equal(category({ ...r, name: 'Shop 5555' }, s), 'Shopping')
  assert.equal(category({ ...r, cat: 'Haushalt' }, s), 'Haushalt')
})
test('The latest arrivals stand first within their day and known bookings keep their place', () => {
  const s = make()
  s.accounts = []
  let updated = 0
  const deliver = (id, ...bookings) => {
    const rows = bookings.map((key) => ({
      ...row('2026-03-0' + key[0], -1000, 'Testladen'),
      bankId: key,
    }))
    applyBank(s, [{ id, name: id, updated: ++updated, balance: 0, rows }])
    return s.rows.map((r) => r.account + r.bankId).join(' ')
  }
  assert.equal(deliver('A', '2a', '1a'), 'A2a A1a')
  assert.equal(deliver('B', '2a', '1a'), 'B2a A2a B1a A1a')
  s.rows.find((r) => r.account === 'A' && r.bankId === '1a').memo = 'Notiz'
  // The bank lists its bookings in another order. One is new, one belongs to an older day.
  assert.equal(deliver('A', '1a', '1b', '2a', '2b'), 'A2b B2a A2a A1b B1a A1a')
  assert.equal(s.rows.at(-1).memo, 'Notiz')
  assert.equal(deliver('B', '1a'), 'A2b A2a A1b B1a A1a', 'removed by the bank')
})
test('A transfer pairs once, a normal payment stays and a pair can be excluded manually', () => {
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
test('Only pairs that can be a transfer are suggested, the newest first', () => {
  const pairs = (list, ownerNames = ['Alex Beispiel']) => {
    const s = prepare({
      tags: {},
      cycles: {},
      ownerNames,
      accounts: ['a', 'b', 'c'].map((id) => ({ id, own: 'iban ' + id, balance: 0 })),
      rows: list.flatMap(([debit, credit], i) => [
        { ...row(day(today, i), -5000 - i, unnamed, 'a'), ...debit },
        { ...row(day(today, i + 1), 5000 + i, unnamed, 'b'), ...credit },
      ]),
    })
    assert.ok(!s.rows.some((r) => r.transfer), 'nothing is decided without a person')
    return s.possible
  }
  const owner = { name: 'Beispiel, Alex' }
  const stranger = { name: 'Jonas Muster' }
  for (const [reason, debit, credit, shown, ownerNames] of [
    ['one side names nobody', stranger, {}, 1],
    ['one side names the owner', stranger, owner, 1],
    ['two strangers', stranger, { name: 'Lena Muster' }, 0],
    ['a merchant', { name: 'REWE' }, {}, 0],
    ['a card payment', { name: 'VISA TESTLADEN' }, {}, 0],
    ['a card payment by its code', { name: 'Testladen', mcc: '5999' }, {}, 0],
    ['a broker', { name: 'Trade Republic' }, {}, 1],
    ['the money went to somebody else', { ...stranger, peer: 'iban x' }, {}, 0],
    ['the money came from somebody else', {}, { ...stranger, peer: 'iban x' }, 0],
    ['the money went to a third own account', { ...owner, peer: 'iban c' }, {}, 0],
    ['the owner has a further number', { ...owner, peer: 'iban x' }, {}, 1],
    ['alike names of an owner nobody entered', owner, { name: 'Alex Maria Beispiel' }, 1, []],
    [
      'the name of a merchant in that of the owner',
      { name: 'Alex Rewe' },
      { name: 'Rewe, Alex K' },
      1,
      [],
    ],
  ])
    assert.equal(pairs([[debit, credit]], ownerNames).length, shown, reason)
  assert.deepEqual(
    pairs([[], [stranger], [owner]]).map(({ r }) => r.amount),
    [-5002, -5001, -5000],
  )
})
test('A price change above 15 percent after a stable series', () => {
  const s = make(
    ['12', '01', '02'].map((m, i) =>
      row((i ? '2026' : '2025') + '-' + m + '-18', i === 2 ? -1699 : -1299, 'Streaming'),
    ),
  )
  assert.equal(contracts(s, today)[0].increase, 400)
})
test('Available income until payday with booked and expected expenses', () => {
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
test('Typical weeks with an outlier', () => {
  const s = make(
    Array.from({ length: 35 }, (_, i) => row(day(today, -i), i ? -100 : -80000, 'Shop ' + i)),
  )
  assert.equal(forecast(s, today, 1).daily, -120)
})
test('Signed requests with a test key', async () => {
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
test('The encrypted bank file of old versions needs the right key', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fm-test-'))
  try {
    const path = join(dir, 'test.enc')
    const [key, iv] = [randomBytes(32), randomBytes(12)]
    const data = { accounts: [], links: [{ session: 'test-session' }] }
    const cipher = createCipheriv('aes-256-gcm', key, iv)
    const bytes = Buffer.concat([cipher.update(JSON.stringify(data)), cipher.final()])
    await writeFile(path, Buffer.concat([iv, cipher.getAuthTag(), bytes]))
    assert.deepEqual(await readOldBankFile(path, key.toString('hex')), data)
    await assert.rejects(readOldBankFile(path, randomBytes(32).toString('hex')))
  } finally {
    await rm(dir, { recursive: true })
  }
})
test('Simulated Enable Banking · consent, pages, card, refresh and revocation', async () => {
  let state,
    language = 'de',
    requests = 0,
    broken = false,
    revoked = false
  const store = { data: { accounts: [], links: [] }, save: async () => {} }
  const api = async (path, body, method) => {
    if (path.startsWith('/aspsps'))
      return { aspsps: [{ name: 'Test', country: 'DE', maximum_consent_validity: 86400 }] }
    if (path === '/auth') {
      state = body.state
      assert.equal(body.language, language, 'the page of the consent speaks the same language')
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
  const redirect = 'http://127.0.0.1:5173/callback'
  const service = banking(api, store, redirect, undefined, undefined, () => language)
  await service.list('DE')
  await service.start('Test', 'DE')
  language = 'en'
  const { nonce } = await service.start('Test', 'DE')
  await assert.rejects(service.finish(state, 'other', 'code'))
  await service.finish(state, nonce, 'code')
  await assert.rejects(service.finish(state, nonce, 'code'))
  await service.sync()
  await service.sync()
  assert.equal(requests, 6)
  const { accounts, links } = service.snapshot()
  assert.equal(links[0].country, 'DE')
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
  const snapshot = structuredClone(accounts)
  broken = true
  await service.sync(true)
  for (const [i, a] of service.snapshot().accounts.entries()) {
    assert.deepEqual(a.rows, snapshot[i].rows)
    assert.equal(a.transactionsAt, snapshot[i].transactionsAt)
    assert.equal(a.partial, 'transactions')
  }
  assert.ok(service.snapshot().links[0].error)
  await service.disconnect(links[0].id)
  assert.equal(service.snapshot().accounts.length, 0)
  assert.ok(revoked)
})

test('What a bank says about an account is stored, of a card only the end of its number', async () => {
  let state
  const store = { data: { accounts: [], links: [] }, save: async () => {} }
  const holder = { name: 'Alex Beispiel', currency: 'EUR' }
  const card = (identification) => ({ account_id: { other: { identification } } })
  const accounts = [
    {
      ...holder,
      uid: '1',
      details: 'Haushalt',
      product: 'Giro Plus',
      cash_account_type: 'CACC',
      account_id: { iban: 'DE00 1111 2222 3333 4444 55' },
    },
    { ...holder, uid: '2', cash_account_type: 'CARD', ...card('5500********4711') },
    { uid: '3', currency: 'EUR', ...card('5500 1234 **** ****') },
    { uid: '4', currency: 'EUR', account_id: null, details: null },
    { uid: '5', currency: 'EUR', account_id: { iban: 'DE00 **** **** **** **47 13' } },
  ]
  const api = async (path, body) => {
    if (path.startsWith('/aspsps')) return { aspsps: [{ name: 'Test', country: 'DE' }] }
    if (path === '/sessions') return { session_id: 's', accounts }
    state = body.state
    return { url: 'https://auth.enablebanking.com/test' }
  }
  const service = banking(api, store, '')
  const { nonce } = await service.start('Test', 'DE')
  await service.finish(state, nonce, 'code')
  assert.deepEqual(
    service.snapshot().links[0].accounts.map((a) => [a.iban, a.about]),
    [
      [
        'DE00111122223333444455',
        {
          type: 'CACC',
          label: 'Haushalt',
          product: 'Giro Plus',
          holder: 'Alex Beispiel',
          iban: '4455',
        },
      ],
      ['', { type: 'CARD', holder: 'Alex Beispiel', number: '4711' }],
      ['', {}],
      ['', {}],
      ['', { iban: '4713' }],
    ],
  )
  assert.doesNotMatch(JSON.stringify(store.data.links[0].accounts), /5500/)
})

test('An older connection asks for the IBAN once, and no sync suffers from it', async () => {
  const link = (name, ids) => ({
    id: name,
    name,
    until: '2099-01-01',
    accounts: ids.map((id) => ({ id, uid: id, name: id })),
  })
  const ids = ['giro', 'card', 'refused', 'busy', 'slow', 'excluded']
  const links = [link('Nordbank', ids), link('Musterbank', ['broken'])]
  links[0].accounts[0].about = { label: 'Haushalt', iban: '4711' }
  const answers = {
    giro: { product: 'Giro Plus', account_id: { iban: 'DE00 1234 5678 0000 0047 11' } },
    card: { account_id: { other: { identification: '5500********4712' } } },
    refused: Error('Enable Banking HTTP 404'),
    busy: Error('Enable Banking HTTP 429'),
    slow: Object.assign(Error('private'), { name: 'TimeoutError' }),
    broken: {},
  }
  let asked,
    broken = true
  const api = async (path) => {
    const [, , id, stage] = path.split(/[/?]/)
    if (stage === 'transactions') return { transactions: [] }
    if (stage === 'details') asked.push(id)
    else if (id === 'broken' && broken) throw Error('Enable Banking HTTP 422')
    else
      return {
        balances: [{ balance_type: 'CLBD', balance_amount: { currency: 'EUR', amount: '1' } }],
      }
    if (answers[id] instanceof Error) throw answers[id]
    return answers[id]
  }
  const data = { accounts: [], links }
  const isExcluded = (id) => id === 'excluded'
  const service = banking(api, { data, save: async () => {}, isExcluded })
  const sync = async () => {
    asked = []
    const result = await service.sync(true)
    return [asked.sort(), result]
  }
  // An account with other trouble is not asked about its number as well.
  assert.deepEqual(await sync(), [
    ['busy', 'card', 'giro', 'refused', 'slow'],
    { successful: 5, total: 6, partial: 1 },
  ])
  const [{ failedCount, pausedUntil, accounts }] = service.snapshot().links
  assert.deepEqual([failedCount, pausedUntil], [0, null])
  assert.deepEqual(
    accounts.map((a) => a.diagnostics.map((event) => event.stage + event.message)),
    ids.map((id) => (isExcluded(id) ? [] : ['transactionsSuccessful', 'balanceSuccessful'])),
  )
  // The next time only those are asked again that may answer differently.
  broken = false
  assert.deepEqual(await sync(), [['broken', 'busy', 'slow'], { successful: 6, total: 6 }])
  assert.deepEqual(links[0].accounts[0].about, {
    label: 'Haushalt',
    iban: '4711',
    product: 'Giro Plus',
  })
  // What a file told about an account stays if its bank does not name a number.
  const s = make()
  s.accounts = ['giro', 'card'].map((id) => ({ id, name: id, own: 'hash', iban: 'from a file' }))
  applyBank(s, service.snapshot().accounts)
  const [first, second, ...others] = s.accounts.map((a) => [a.own, a.iban])
  assert.deepEqual(first, ['hash', 'DE00123456780000004711'])
  assert.deepEqual(second, ['hash', 'from a file'])
  assert.deepEqual(others, Array(4).fill([undefined, undefined]))
})

test('Missing details of an account are asked for once, also when it is excluded', async () => {
  const account = { id: 'a', uid: 'u/1', name: 'Test' }
  const link = { id: 'l', name: 'Test', until: '2099-01-01', accounts: [account] }
  const calls = []
  const answer = { name: 'Alex Beispiel', cash_account_type: 'SVGS' }
  let saved = 0,
    broken = true
  const api = async (path, body, method, visitor) => {
    calls.push([path, method, visitor])
    if (broken) throw Error('Enable Banking HTTP 404')
    return answer
  }
  const save = async () => void saved++
  const service = banking(api, {
    data: { links: [link], accounts: [] },
    save,
    isExcluded: () => true,
  })
  const person = { 'Psu-Ip-Address': '203.0.113.7' }
  await assert.rejects(service.describe('a', person), /HTTP 404/)
  assert.deepEqual([account.about, saved], [undefined, 0], 'a failure leaves nothing behind')
  broken = false
  const about = { type: 'SVGS', holder: 'Alex Beispiel' }
  assert.deepEqual(await service.describe('a', person), { about, iban: '' })
  assert.deepEqual(await service.describe('a', person), { about, iban: '' })
  // Neither balance nor bookings are fetched.
  assert.deepEqual(calls, Array(2).fill(['/accounts/u%2F1/details', 'GET', person]))
  assert.equal(saved, 1)
  assert.deepEqual(service.snapshot().links[0].accounts[0].about, about)

  // A connection that knows all but the number asks once more and keeps what it knew.
  delete account.iban
  Object.assign(answer, { name: '', account_id: { iban: 'DE00 1234 5678 0000 0047 11' } })
  const iban = 'DE00123456780000004711'
  const complete = { about: { ...about, iban: '4711' }, iban }
  assert.deepEqual(await service.describe('a', person), complete)
  assert.deepEqual(await service.describe('a', person), complete)
  assert.equal(calls.length, 3)

  // Nothing is asked without a valid consent or while the bank wants a pause.
  delete account.about
  calls.length = 0
  await assert.rejects(service.describe('b'), /not connected/)
  link.retryAt = Date.now() + 60000
  await assert.rejects(service.describe('a'), /HTTP 429/)
  link.maintenance = true
  await assert.rejects(service.describe('a'), /HTTP 503/)
  link.until = '2000-01-01'
  await assert.rejects(service.describe('a'), /consent expired/)
  assert.deepEqual(calls, [])
})

test('An account that comes back has the name it was given while it was excluded', () => {
  const s = make()
  s.accountNames = { travel: 'Reisekarte', other: 'Anderes Konto' }
  const bank = { name: 'Alex Beispiel · a1b2', kind: 'Girokonto', bank: true, balance: 0, rows: [] }
  const arrive = (id, updated) => applyBank(s, [{ ...bank, id, updated }]).accounts.at(-1)
  const travel = arrive('travel', '1')
  assert.equal(travel.name, 'Reisekarte')
  assert.deepEqual(s.accountNames, { other: 'Anderes Konto' })
  // From then on it is renamed like any other account.
  travel.name = 'Urlaub'
  assert.equal(arrive('travel', '2').name, 'Urlaub')
  assert.equal(arrive('unknown', '1').name, 'Alex Beispiel · a1b2')
})

test('Reconnecting does not wait for a running sync, which drops its outdated answer', async () => {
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
  await assert.rejects(service.sync(true), /busy/)
  await service.finish(...second)
  assert.deepEqual(revoked, ['/sessions/s1'])
  // The new consent is fetched next, although the bank has not answered for the old one yet.
  const next = service.connected()
  release()
  assert.deepEqual(await sync, { successful: 0, total: 0 })
  assert.deepEqual(await next, { successful: 1, total: 1 })
  assert.equal(service.snapshot().links.length, 1)
  assert.equal(service.snapshot().links[0].failedCount, 0)
  assert.equal(service.snapshot().accounts.length, 1)
  failing = true
  await service.finish(...(await begin()))
  assert.equal(store.data.links[0].session, 's3')
})

test('Disconnecting works during a sync and nothing of the late answer stays', async (t) => {
  const { data, api } = retryFixture(t)
  let release
  const gate = new Promise((resolve) => (release = resolve))
  const slow = banking(
    async (path, body, method) => (method === 'DELETE' ? {} : gate.then(() => api(path))),
    { data, save: async () => {} },
  )
  const sync = slow.sync()
  await slow.disconnect('A')
  release()
  assert.deepEqual(await sync, { successful: 1, total: 1 })
  assert.deepEqual(
    data.accounts.map((a) => a.id),
    ['d'],
  )
  assert.deepEqual(
    data.links.map((l) => l.id),
    ['B'],
  )
})

test('A silent bank holds up neither the other banks nor their stored result', async (t) => {
  const { data, calls, api } = retryFixture(t)
  let release
  const gate = new Promise((resolve) => (release = resolve))
  const stored = []
  const service = banking(
    (path) => (path.includes('/a/') ? gate.then(() => api(path)) : api(path)),
    { data, save: async () => stored.push(structuredClone(data)) },
  )
  const sync = service.sync()
  while (!stored.length) await new Promise(setImmediate)
  assert.deepEqual(
    stored[0].accounts.map((a) => a.id),
    ['d'],
  )
  const { progress } = service.status()
  assert.deepEqual(progress, { started: Date.now(), total: 2, done: 1, added: 0, active: ['A'] })
  // After a crash at this point only the silent bank is due.
  calls.length = 0
  await banking(api, { data: stored[0], save: async () => {} }).sync()
  assert.deepEqual(calls, ['a', 'b', 'c'])
  release()
  assert.deepEqual(await sync, { successful: 4, total: 4 })
  assert.deepEqual(service.status(), {
    progress: null,
    last: { started: Date.now(), successful: 4, total: 4 },
  })
  // A check that finds nothing to do keeps the result of the last sync.
  await service.sync()
  assert.equal(service.status().last.total, 4)
  await service.sync(true, true)
  assert.equal(service.status().last.total, 0)
})

test('A sync reports how many bookings are new, without empty bank notices', async (t) => {
  const { data } = retryFixture(t)
  data.links.length = 1
  data.links[0].accounts.length = 1
  const booking = (reference, amount, name) => ({
    entry_reference: reference,
    booking_date: '2026-02-27',
    credit_debit_indicator: 'DBIT',
    transaction_amount: { currency: 'EUR', amount },
    creditor: { name },
  })
  const transactions = [
    booking('1', '12.00', 'Markt'),
    booking('2', '0.00', 'Rechnungsabschluss'),
    booking('3', '5.00', 'Kiosk'),
  ]
  const service = banking(
    async (path) =>
      path.endsWith('/balances')
        ? {
            balances: [{ balance_type: 'CLBD', balance_amount: { currency: 'EUR', amount: '1' } }],
          }
        : { transactions },
    { data, save: async () => {} },
  )
  assert.deepEqual(await service.sync(true), { successful: 1, total: 1, added: 2 })
  assert.deepEqual(await service.sync(true), { successful: 1, total: 1 })
  transactions.push(booking('4', '8.00', 'Markt'))
  assert.deepEqual(await service.sync(true), { successful: 1, total: 1, added: 1 })
})

test('A stop waits for running banks and leaves a connection that has not started due', async (t) => {
  const { service, data, calls, api } = retryFixture(t)
  // Two connections to the same bank follow one another.
  data.links[1].name = 'A'
  let release, stored
  const gate = new Promise((resolve) => (release = resolve))
  const store = { data, save: async () => (stored = structuredClone(data)) }
  const slow = banking((path) => gate.then(() => api(path)), store)
  const sync = slow.sync()
  let closed = false
  const close = slow.close().then(() => (closed = true))
  await new Promise(setImmediate)
  assert.equal(closed, false)
  release()
  await close
  assert.deepEqual(await sync, { successful: 3, total: 3 })
  assert.deepEqual(calls, ['a', 'b', 'c'])
  assert.deepEqual(
    stored.accounts.map((a) => a.id),
    ['a', 'b', 'c'],
  )
  assert.deepEqual(await slow.sync(), { successful: 0, total: 0 }, 'nothing new starts')
  // After the restart only the connection that was left out is due.
  calls.length = 0
  await banking(api, { data: stored, save: async () => {} }).sync()
  assert.deepEqual(calls, ['d'])
  await service.close()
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

test('The account number of the other side stays readable with the booking', async () => {
  const number = 'DE00111122223333444455'
  const tx = (reference, side, iban, extra = {}) => ({
    entry_reference: reference,
    booking_date: today,
    credit_debit_indicator: side === 'creditor' ? 'DBIT' : 'CRDT',
    transaction_amount: { currency: 'EUR', amount: '4.50' },
    // Banks also name the own account, which must never stand for the other side.
    creditor_account: { iban: 'DE00999988887777666655' },
    debtor_account: { iban: 'DE00999988887777666655' },
    [side + '_account']: iban && { iban },
    ...extra,
  })
  const load = (transactions, old, historical) =>
    download(
      async (path) =>
        path.endsWith('/balances')
          ? {
              balances: [
                { balance_type: 'CLBD', balance_amount: { currency: 'EUR', amount: '10.00' } },
              ],
            }
          : { transactions },
      { id: 'one', uid: '1', name: 'A' },
      old,
      today,
      '1y',
      historical,
    )
  const numbers = (result) => result.rows.map((r) => r.iban)
  const first = await load([
    tx('1', 'creditor', 'de00 1111 2222 3333 4444 55'),
    tx('2', 'debtor', number),
    tx('3', 'creditor', 'DE00****4455'),
    tx('4', 'creditor'),
    tx('5', 'creditor', number, { status: 'PDNG' }),
  ])
  assert.deepEqual(numbers(first), [number, number, undefined, undefined])
  assert.equal(first.pending[0].iban, number)
  // Own accounts are still recognized by the hash, however the bank writes the number.
  assert.match(first.rows[0].peer, /^[a-f\d]{64}$/)
  assert.equal(first.rows[0].peer, first.rows[1].peer)
  assert.ok(first.rows[2].peer)
  assert.equal(first.rows[3].peer, undefined)

  assert.equal(numbers(await load([tx('1', 'creditor')], first))[0], number, 'it is not lost again')

  // Bookings from older versions get theirs when the bank delivers them once more.
  const older = { ...first, rows: first.rows.map((r) => ({ ...r, iban: undefined })) }
  assert.deepEqual(numbers(await load([], older)), [undefined, undefined, undefined, undefined])
  assert.deepEqual(numbers(await load([tx('2', 'debtor', number)], older, true)), [
    undefined,
    number,
    undefined,
    undefined,
  ])
})

test('All history ranges including a leap year', () => {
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
test('History merges per account without data loss on errors and repeated fetches', async () => {
  const accounts = [
    { id: 'one', uid: 'private1', name: 'A', iban: '' },
    { id: 'two', uid: 'private2', name: 'B', iban: '' },
  ]
  const link = { accounts, until: '2099-01-01' }
  let saves = 0,
    broken = false,
    failSave = false
  const store = {
    data: { accounts: [], links: [link] },
    previousAccount: (id) => ({
      rows: id === 'one' ? [{ bankId: 'old', date: '2018-01-01', amount: 100, name: 'Alt' }] : [],
    }),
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
    const history =
      q.get('strategy') === 'longest' ||
      (q.has('date_to') && q.get('date_from') === historyStart(q.get('date_to'), '5y'))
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
  const fiveYears = await service.backfill('one', '5y')
  assert.equal(fiveYears.added, 1)
  assert.equal(fiveYears.earliest, '2018-01-01')
  // The bank went back to 2023, although five years were requested.
  assert.equal(fiveYears.history.delivered, '2023-01-01')
  assert.equal(fiveYears.history.requested, historyStart(now, '5y'))
  assert.equal((await service.backfill('one', '5y')).added, 0)
  assert.equal((await service.backfill('one', '90d')).added, 0)
  assert.equal(store.data.accounts[0].history.delivered, '2026-03-01')
  // "As far as possible" leaves the period to Enable Banking.
  const before = requests.length
  const longest = await service.backfill('one', 'max')
  const q = requests[before].searchParams
  assert.equal(q.get('strategy'), 'longest')
  assert.equal(q.get('transaction_status'), 'BOOK')
  assert.equal(q.has('date_from'), false)
  assert.equal(q.has('date_to'), false)
  assert.equal(longest.added, 0)
  assert.deepEqual(
    { requested: longest.history.requested, delivered: longest.history.delivered },
    { requested: null, delivered: '2023-01-01' },
  )
  await assert.rejects(service.backfill('one', 'all'), /Invalid range/)
  assert.equal(store.data.accounts[0].rows.length, 3)
  assert.equal(store.data.accounts[1], other)
  assert.ok(requests.slice(2).every((u) => u.pathname.includes('private1')))
  // A failed history request persists its diagnostic event without changing the ledger.
  assert.equal(saves, 6)
  await service.sync(true)
  // A regular sync keeps what the last import found out.
  assert.equal(store.data.accounts[0].history.delivered, '2023-01-01')
  const listed = service.snapshot().links[0].accounts.find((a) => a.id === 'one')
  assert.equal(listed.history.delivered, '2023-01-01')
  assert.equal(requests.at(-2).searchParams.get('date_from'), day(now, -14))
  await assert.rejects(service.backfill('unknown', '1y'), /not connected/)
  link.until = '2000-01-01'
  await assert.rejects(service.backfill('one', '1y'), /consent expired/)
})

const hour = 3600000
function retryFixture(t) {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-03-01T10:00:00Z') })
  const makeLink = (name, ids) => ({
    name,
    id: name,
    until: '2099-01-01',
    // Without an IBAN, which these banks have already been asked for.
    accounts: ids.map((id) => ({ id, uid: id, name: id, iban: '' })),
  })
  const data = { accounts: [], links: [makeLink('A', ['a', 'b', 'c']), makeLink('B', ['d'])] }
  const calls = [],
    errors = new Map()
  const api = async (path) => {
    const id = path.split('/')[2]
    if (path.endsWith('/balances')) {
      calls.push(id)
      if (errors.has(id)) throw errors.get(id)
      return {
        balances: [{ balance_type: 'CLBD', balance_amount: { currency: 'EUR', amount: '1' } }],
      }
    }
    return { transactions: [] }
  }
  const store = { data, save: async () => {} }
  return { data, calls, errors, api, service: banking(api, store) }
}
const limit = (retryAfter) => Object.assign(Error('Enable Banking HTTP 429'), { retryAfter })

test('Retry-After blocks all sync paths, survives reload and retries just outstanding accounts', async (t) => {
  const { service, errors, calls, data, api } = retryFixture(t)
  errors.set('b', limit('120'))
  assert.deepEqual(await service.sync(true), { successful: 2, total: 3, paused: 1 })
  assert.deepEqual(calls.sort(), ['a', 'b', 'd'])
  const restart = banking(api, { data: structuredClone(data), save: async () => {} })
  const [a, b] = restart.snapshot().links
  assert.equal(a.nextSync, Date.now() + 120000)
  assert.equal(a.pausedUntil, a.nextSync)
  assert.equal(a.failedCount, 2)
  assert.equal(b.nextSync, Date.now() + 8 * hour)
  calls.length = 0
  await restart.sync(true, true)
  await assert.rejects(restart.backfill('b', '1y'), /429/)
  assert.deepEqual(calls, [])
  await restart.sync(true)
  assert.deepEqual(calls, ['d'])
  calls.length = 0
  errors.clear()
  t.mock.timers.tick(119999)
  await restart.sync()
  assert.deepEqual(calls, [])
  t.mock.timers.tick(1)
  await restart.sync()
  assert.deepEqual(calls, ['b', 'c'])
  assert.equal(restart.snapshot().links[0].failedCount, 0)
  assert.equal(restart.snapshot().links[0].nextSync, b.nextSync)
})
test('Repeated limits back off, cap at a day, then reset on success', async (t) => {
  const { service, errors } = retryFixture(t)
  errors.set('a', limit())
  for (const n of [8, 16, 24, 24]) {
    await service.sync(true)
    assert.equal(service.snapshot().links[0].pausedUntil, Date.now() + n * hour)
    t.mock.timers.tick(n * hour)
  }
  errors.clear()
  await service.sync(true, true)
  errors.set('a', limit('invalid'))
  await service.sync(true)
  assert.equal(service.snapshot().links[0].pausedUntil, Date.now() + 8 * hour)
})
test('Manual retry skips healthy accounts, excluded accounts and expired links', async (t) => {
  const { data, errors, calls, api } = retryFixture(t)
  const ignored = new Set()
  const service = banking(api, { data, save: async () => {}, isExcluded: (id) => ignored.has(id) })
  errors.set('b', Error('offline'))
  errors.set('c', Error('offline'))
  data.links[1].until = '2000-01-01'
  await service.sync(true)
  ignored.add('c')
  errors.clear()
  calls.length = 0
  assert.deepEqual(await service.sync(true, true), { successful: 1, total: 1 })
  assert.deepEqual(calls, ['b'])
  assert.equal(service.snapshot().links[1].nextSync, null)
  assert.deepEqual(await service.sync(true, true), { successful: 0, total: 0 })
})
test('History throttling honors an HTTP date and pauses other connections to the same bank', async (t) => {
  const { data, service, errors, calls } = retryFixture(t)
  data.links[1].name = 'A'
  const until = Date.now() + 2 * hour
  errors.set('a', limit(new Date(until).toUTCString()))
  await assert.rejects(service.backfill('a', '1y'), /429/)
  await service.sync(true)
  assert.deepEqual(calls, ['a'])
  assert.ok(service.snapshot().links.every((l) => l.pausedUntil === until))
})
test('An existing 429 starts with the remaining part of the original eight hours', async (t) => {
  const { data, api, calls } = retryFixture(t)
  Object.assign(data.links[0], {
    error: 'Enable Banking HTTP 429 · Account',
    attempt: Date.now() - 3 * hour,
  })
  // The chosen interval says nothing about how long a limit lasts.
  const service = banking(api, { data, save: async () => {} }, '', undefined, () => '24h')
  assert.equal(service.snapshot().links[0].nextSync, Date.now() + 5 * hour)
  await service.sync(true, true)
  assert.deepEqual(calls, [])
})
test('A chosen interval counts from the last fetch and applies at once', async (t) => {
  const { data, calls, api } = retryFixture(t)
  let interval = '6h'
  const service = banking(api, { data, save: async () => {} }, '', undefined, () => interval)
  const next = () => service.snapshot().links.map((link) => (link.nextSync - Date.now()) / hour)
  const fetched = async () => {
    calls.length = 0
    await service.sync()
    return calls.sort().join('')
  }
  assert.equal(await fetched(), 'abcd', 'the first fetch waits for nothing')
  assert.deepEqual(next(), [6, 6])
  t.mock.timers.tick(6 * hour - 1)
  assert.equal(await fetched(), '')
  t.mock.timers.tick(1)
  assert.equal(await fetched(), 'abcd')
  interval = '24h'
  assert.deepEqual(next(), [24, 24])
  t.mock.timers.tick(13 * hour)
  assert.equal(await fetched(), '')
  // A shorter interval that has passed already makes the banks due.
  interval = '12h'
  assert.deepEqual(next(), [-1, -1])
  assert.equal(await fetched(), 'abcd')
  assert.deepEqual(next(), [12, 12])
})
test('HTTP client forwards the provider cooldown without exposing the response body', async (t) => {
  const timeout = t.mock.method(AbortSignal, 'timeout')
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const api = client(
    'app',
    privateKey,
    async () => new Response('private', { status: 429, headers: { 'retry-after': '90' } }),
  )
  await assert.rejects(api('/accounts/test'), {
    message: 'Enable Banking HTTP 429',
    retryAfter: '90',
  })
  assert.equal(timeout.mock.calls[0].arguments[0], 60000)
})

test('A successful full retry near the scheduled tick prevents another immediate request', async (t) => {
  const { service, calls, errors } = retryFixture(t)
  errors.set('a', limit('120'))
  await service.sync(true)
  errors.clear()
  calls.length = 0
  t.mock.timers.tick(8 * hour)
  await service.sync(true, true)
  assert.deepEqual(calls, ['a', 'b', 'c'])
  assert.equal(service.snapshot().links[0].nextSync, Date.now() + 8 * hour)
  calls.length = 0
  await service.sync()
  assert.deepEqual(calls, ['d'])
})

test('Per-account diagnostics keep only safe codes, stage and time across restarts', async (t) => {
  const { data, api, errors } = retryFixture(t)
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const request = client('app', privateKey, async (path) =>
    Response.json(
      {
        error: path.includes('/b/') ? 'PSU_HEADER_NOT_PROVIDED' : 'private',
        message: 'private',
        detail: { iban: 'private' },
      },
      { status: 422 },
    ),
  )
  errors.set('a', Object.assign(Error('private'), { cause: { code: 'ECONNRESET' } }))
  const service = banking(
    (path) => (/^\/accounts\/[bc]\/transactions/.test(path) ? request(path) : api(path)),
    { data, save: async () => {} },
  )
  await service.sync()
  const restored = banking(api, { data: structuredClone(data), save: async () => {} })
  const [a, b, c] = restored.snapshot().links[0].accounts
  assert.equal(a.failure.stage, 'balance')
  assert.equal(a.failure.code, 'NETWORK')
  assert.equal(b.failure.stage, 'transactions')
  assert.equal(b.failure.status, 422)
  assert.equal(b.failure.code, 'PSU_HEADER_NOT_PROVIDED')
  assert.match(b.failure.message, /active use/)
  assert.equal(c.failure.code, undefined)
  assert.equal(c.failure.status, 422)
  assert.ok(!JSON.stringify(data.links).includes('private'))
  assert.deepEqual(Object.keys(a.diagnostics.find((e) => e.stage === 'balance')).sort(), [
    'at',
    'code',
    'durationMs',
    'message',
    'mode',
    'stage',
  ])
  errors.clear()
  for (let i = 0; i < 14; i++) await restored.sync(true)
  const fixed = restored.snapshot().links[0].accounts[0]
  assert.equal(fixed.diagnostics.length, 12)
  assert.equal(fixed.failure, undefined)
})
test('Automatic retries only touch transient failures and preserve other failures and the regular clock', async (t) => {
  const { service, errors, data, api, calls } = retryFixture(t)
  errors.set('a', Object.assign(Error('private'), { name: 'TimeoutError' }))
  errors.set('b', Error('Enable Banking HTTP 422'))
  errors.set('c', Error('Enable Banking HTTP 503'))
  const start = Date.now()
  await service.sync()
  const restarted = banking(api, { data, save: async () => {} })
  assert.equal(restarted.snapshot().links[0].nextSync, start + 900000)
  calls.length = 0
  errors.delete('a')
  t.mock.timers.tick(899999)
  await restarted.sync()
  assert.deepEqual(calls, [])
  t.mock.timers.tick(1)
  await restarted.sync()
  assert.deepEqual(calls, ['a', 'c'])
  const link = restarted.snapshot().links[0]
  assert.equal(link.nextSync, start + 8 * hour)
  assert.equal(link.failedCount, 2)
  assert.equal(link.accounts[0].diagnostics[0].mode, 'retry')
  assert.equal(link.accounts[1].failure.status, 422)
  t.mock.timers.tick(8 * hour)
  await restarted.sync()
  assert.equal(restarted.snapshot().links[0].nextSync, Date.now() + 8 * hour)
})
test('A never imported account can be excluded from all sync paths and restored', async (t) => {
  const { data, api, errors, calls } = retryFixture(t)
  let excluded = false
  const service = banking(api, {
    data,
    isExcluded: (id) => excluded && id === 'b',
    save: async () => {},
  })
  errors.set('b', Error('fetch failed'))
  await service.sync()
  excluded = true
  calls.length = 0
  assert.equal(service.snapshot().links[0].failedCount, 0)
  assert.equal(service.snapshot().links[0].error, '')
  await assert.rejects(service.backfill('b', '90d'), /not connected/)
  t.mock.timers.tick(hour)
  await service.sync()
  await service.sync(true, true)
  await service.sync(true)
  assert.ok(!calls.includes('b'))
  excluded = false
  errors.clear()
  await service.sync(true)
  assert.ok(service.snapshot().accounts.some((a) => a.id === 'b'))
})

test('An account excluded while its balance is fetched is not asked for bookings', async () => {
  const accounts = [{ id: 'a', uid: 'a', iban: '' }]
  const data = { links: [{ accounts, until: '2099-01-01' }], accounts: [] }
  let excluded = false
  const asked = []
  async function api(path) {
    asked.push(path)
    excluded = true
    const balance_amount = { currency: 'EUR', amount: '10.00' }
    return { balances: [{ balance_type: 'CLBD', balance_amount }] }
  }
  const service = banking(api, { data, save: async () => {}, isExcluded: () => excluded })
  await service.sync(true)
  assert.deepEqual(asked, ['/accounts/a/balances'])
  assert.deepEqual(service.snapshot().accounts, [])
})

test('A provider maintenance window overrides the regular clock and manual retries', async (t) => {
  const { service, calls, errors, data, api } = retryFixture(t)
  errors.set('b', Object.assign(Error('Enable Banking HTTP 503'), { retryAfter: '36000' }))
  await service.sync()
  const restarted = banking(api, { data, save: async () => {} })
  const link = restarted.snapshot().links[0]
  assert.equal(link.nextSync, Date.now() + 10 * hour)
  assert.equal(link.pausedUntil, link.nextSync)
  calls.length = 0
  t.mock.timers.tick(8 * hour)
  await restarted.sync(true, true)
  await restarted.sync()
  await assert.rejects(restarted.backfill('b', '1y'), /503/)
  assert.deepEqual(calls, ['d'])
  t.mock.timers.tick(2 * hour)
  errors.clear()
  await restarted.sync()
  assert.deepEqual(calls, ['d', 'a', 'b', 'c'])
})

test('An initial 422 shortens only the transaction window once, without refetching balances', async (t) => {
  const { data, api, calls } = retryFixture(t)
  data.links = data.links.slice(0, 1)
  data.links[0].accounts.length = 1
  const dates = []
  const service = banking(
    async (path) => {
      if (path.endsWith('/balances')) return api(path)
      dates.push(new URL(path, 'https://test.invalid').searchParams.get('date_from'))
      if (dates.length === 1 || dates.length > 2) throw Error('Enable Banking HTTP 422')
      return { transactions: [] }
    },
    { data, save: async () => {} },
  )
  assert.deepEqual(await service.sync(), { successful: 1, total: 1 })
  assert.deepEqual(dates, ['2025-03-01', day('2026-03-01', -90)])
  assert.equal(calls.length, 1)
  const a = service.snapshot().accounts[0]
  assert.equal(a.shortDays, 90)
  assert.equal(a.partial, null)
  assert.equal(service.snapshot().links[0].failedCount, 0)
  assert.equal(service.snapshot().links[0].accounts[0].diagnostics[1].status, 422)
  await service.sync(true)
  assert.equal(dates.length, 3)
  assert.equal(dates[2], day('2026-03-01', -14))
})
test('A balance-only import keeps the initial history range and never loops on 422', async (t) => {
  const { data, api } = retryFixture(t)
  data.links = data.links.slice(0, 1)
  data.links[0].accounts.length = 1
  const dates = []
  const service = banking(
    async (path) => {
      if (path.endsWith('/balances')) return api(path)
      dates.push(new URL(path, 'https://test.invalid').searchParams.get('date_from'))
      throw Error('Enable Banking HTTP 422')
    },
    { data, save: async () => {} },
    '',
    () => '90d',
  )
  assert.deepEqual(await service.sync(), { successful: 0, total: 1, partial: 1 })
  const a = data.accounts[0]
  assert.equal(a.balance, 100)
  assert.equal(a.transactionsAt, null)
  assert.equal(a.partial, 'transactions')
  assert.equal(a.syncThrough, undefined)
  await service.sync(true, true)
  assert.deepEqual(
    dates,
    [90, 30, 90].map((n) => day('2026-03-01', -n)),
  )
  assert.equal(service.snapshot().links[0].nextSync, Date.now() + 8 * hour)
})
test('ASPSP errors schedule only one extra attempt per day and recover independently', async (t) => {
  const { data, api, calls, errors, service } = retryFixture(t)
  const error = Object.assign(Error('Enable Banking HTTP 400'), { providerCode: 'ASPSP_ERROR' })
  errors.set('b', error)
  await service.sync()
  const b = data.accounts.find((a) => a.id === 'b')
  assert.equal(b.balanceAt, null)
  assert.ok(b.transactionsAt)
  assert.equal(b.partial, 'balance')
  const restarted = banking(api, { data, save: async () => {} })
  assert.equal(restarted.snapshot().links[0].nextSync, Date.now() + 900000)
  calls.length = 0
  t.mock.timers.tick(900000)
  await restarted.sync()
  assert.deepEqual(calls, ['b'])
  assert.equal(restarted.snapshot().links[0].nextSync, Date.now() + 8 * hour - 900000)
  errors.clear()
  await restarted.sync(true, true)
  assert.equal(data.accounts.find((a) => a.id === 'b').partial, null)
  assert.equal(restarted.snapshot().links[0].failedCount, 0)
})

test('Staggered retries keep the successful part across restarts and only repeat transient calls', async (t) => {
  const { data, api, errors } = retryFixture(t)
  const timeout = Object.assign(Error('private'), { name: 'TimeoutError' })
  errors.set('a', timeout)
  errors.set('c', Error('Enable Banking HTTP 422'))
  errors.set('d', timeout)
  const requests = []
  let first = true
  const provider = async (path) => {
    const id = path.split('/')[2]
    const balance = path.endsWith('/balances')
    requests.push(id + (balance ? '-balance' : '-bookings'))
    if (first && !balance) {
      t.mock.timers.tick(1000)
      if (id !== 'a') throw timeout
    }
    return api(path)
  }
  const bank = banking(provider, { data, save: async () => {} })
  const start = Date.now()
  await bank.sync()
  const [a, b, c] = bank.snapshot().links[0].accounts
  // The clock also moves for the other bank, which is fetched at the same time.
  assert.deepEqual(
    [a.retryDue, b.retryDue, c.retryDue],
    [902000, 903000, 904000].map((delay) => start + delay),
  )
  assert.equal(bank.snapshot().links[1].accounts[0].retryDue, start + 902000)
  const saved = structuredClone(data)
  const restarted = banking(provider, { data: saved, save: async () => {} })
  first = false
  errors.clear()
  requests.length = 0
  t.mock.timers.tick(898000)
  assert.deepEqual(await restarted.sync(), { successful: 2, total: 2 })
  assert.deepEqual(requests.sort(), ['a-balance', 'd-balance', 'd-bookings'])
  requests.length = 0
  t.mock.timers.tick(2000)
  assert.deepEqual(await restarted.sync(), { successful: 1, total: 2, partial: 1 })
  assert.deepEqual(requests, ['b-bookings', 'c-bookings'])
  const get = (id) => saved.accounts.find((a) => a.id === id)
  assert.equal(get('a').transactionsAt, data.accounts[0].transactionsAt)
  assert.equal(get('b').balanceAt, data.accounts[1].balanceAt)
  assert.equal(get('a').partial, null)
  assert.equal(get('b').partial, null)
  assert.equal(get('c').partial, 'balance')
  assert.equal(restarted.snapshot().links[0].accounts[2].failure.status, 422)
  assert.equal(get('d').partial, null)
})
test('Diagnostics time every page and balance including failed pages and backfills', async (t) => {
  const { data, api } = retryFixture(t)
  data.links.length = 1
  data.links[0].accounts.length = 1
  const bank = banking(
    async (path) => {
      if (path.endsWith('/balances')) return api(path)
      if (path.includes('continuation_key')) throw Error('fetch failed')
      return { transactions: [], continuation_key: 'private' }
    },
    { data, save: async () => {} },
  )
  await bank.sync()
  await assert.rejects(bank.backfill('a', '1y'), /fetch failed/)
  const { diagnostics, failure } = bank.snapshot().links[0].accounts[0]
  assert.equal(failure.mode, 'regular')
  assert.equal(diagnostics.length, 6)
  for (const mode of ['regular', 'history']) {
    const entries = diagnostics.filter((e) => e.mode === mode)
    assert.deepEqual(
      entries.map((e) => [e.stage, e.page, e.code]),
      [
        ['transactions', 2, 'NETWORK'],
        ['transactions', 1, undefined],
        ['balance', undefined, undefined],
      ],
    )
    assert.ok(entries.every((e) => Number.isInteger(e.durationMs) && e.durationMs >= 0))
  }
  assert.ok(!JSON.stringify(diagnostics).includes('private'))
})
test('A provider pause on transactions resumes without another balance call', async (t) => {
  const { data, api, calls } = retryFixture(t)
  data.links.length = 1
  data.links[0].accounts.length = 1
  let paused = true
  const service = banking(
    async (path) => {
      if (paused && path.includes('/transactions?')) throw limit('120')
      return api(path)
    },
    { data, save: async () => {} },
  )
  await service.sync()
  const a = service.snapshot().links[0].accounts[0]
  assert.equal(a.retryDue, Date.now() + 120000)
  assert.deepEqual(a.retryStages, ['transactions'])
  paused = false
  t.mock.timers.tick(120000)
  assert.deepEqual(await service.sync(), { successful: 1, total: 1 })
  assert.deepEqual(calls, ['a'])
  assert.equal(data.accounts[0].partial, null)
  assert.equal(service.snapshot().links[0].accounts[0].retryDue, undefined)
})
test('A scheduled retry skips the successful stage of an older partial import', async (t) => {
  const { data, api, calls } = retryFixture(t)
  data.links.length = 1
  const link = data.links[0]
  link.accounts.length = 1
  link.attempt = Date.now() - 900000
  link.failedIds = ['a']
  Object.assign(link.accounts[0], {
    retryDue: Date.now(),
    failure: { stage: 'transactions', code: 'TIMEOUT', at: link.attempt },
  })
  const stamp = new Date(link.attempt).toISOString()
  data.accounts.push({
    id: 'a',
    balance: 123,
    balanceAt: stamp,
    updated: stamp,
    partial: 'transactions',
    transactionsAt: null,
    rows: [],
  })
  const service = banking(api, { data, save: async () => {} })
  assert.deepEqual(await service.sync(), { successful: 1, total: 1 })
  assert.deepEqual(calls, [])
  assert.equal(data.accounts[0].balance, 123)
  assert.equal(data.accounts[0].partial, null)
})

test('A bank consent survives a server restart and unknown input gets a clear message', async () => {
  let state
  const saved = []
  const consents = { read: () => saved.at(-1) || [], write: (list) => saved.push(list) }
  const store = { data: { accounts: [], links: [] }, consents, save: async () => {} }
  const api = async (path, body) => {
    if (path.startsWith('/aspsps')) return { aspsps: [{ name: 'Test', country: 'DE' }] }
    if (path === '/auth') {
      state = body.state
      return { url: 'https://auth.enablebanking.com/test' }
    }
    if (path === '/sessions') return { session_id: 's', accounts: [{ uid: 'u', currency: 'EUR' }] }
    throw Error('unexpected ' + path)
  }
  // Starting without a loaded list loads it first, as after a restart.
  const { nonce } = await banking(api, store, '').start('Test', 'DE')
  const restarted = banking(api, store, '')
  await restarted.finish(state, nonce, 'code')
  assert.equal(restarted.snapshot().links.length, 1)
  assert.deepEqual(consents.read(), [])
  await assert.rejects(restarted.finish(state, nonce, 'code'))
  const message = (promise) =>
    promise.then(
      () => assert.fail('accepted'),
      (e) => [e.status, e.message],
    )
  assert.deepEqual(await message(restarted.list('de')), [400, 'Unknown country.'])
  assert.equal((await message(restarted.start('Andere', 'DE')))[0], 400)
  assert.equal((await message(restarted.disconnect('fehlt')))[0], 404)
})
