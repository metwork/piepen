// Older bookings from an export of Finanzguru. All names, numbers and amounts are invented.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  applyBank,
  available,
  beginContract,
  bookingContracts,
  categoryInfo,
  contracts,
  day,
  dropContract,
  looseId,
  month,
  paymentContracts,
  prepare,
  removeAccount,
  salaryStarts,
  setContract,
  unnamed,
} from '../shared/engine.mjs'
import { families } from '../shared/categories.mjs'
import { needsReview, trainingStats, updateTraining } from '../shared/classifier.mjs'
import { readExport } from '../shared/finanzguru.mjs'
import {
  applyImport,
  importedAccounts,
  importedRows,
  planImport,
  undoImport,
} from '../shared/import.mjs'
import { mergeStates } from '../shared/merge.mjs'
import { changeShop, removeShop } from '../shared/merchants.mjs'
import { readSheet, sheetDay } from '../shared/workbook.mjs'
import { changes } from '../server/store.mjs'
import { excelFile, finanzguruFile } from './excel-file.mjs'

const today = '2026-12-15'
const [giro, savings, old] = [
  'DE00123056780000004711',
  'DE00123056780000004712',
  'DE00123056780000004700',
]
const card = '0b0c0d0e-0000-4000-8000-000000000001'
const own = (iban) => createHash('sha256').update(iban).digest('hex')
const bytes = (file) => file.buffer.slice(file.byteOffset, file.byteOffset + file.length)
const read = (rows, options) => readExport(bytes(finanzguruFile(rows, options)))

// What the banks have delivered: a current account since October and a card since November.
const booking = (account, date, amount, name = 'Testladen', extra) => ({
  account,
  date,
  amount,
  name,
  note: '',
  bankId: [account, date, amount, name].join('-'),
  ...extra,
})
const known = () => [
  booking('main', '2026-12-03', -2500),
  booking('main', '2026-11-20', -4000, 'Buchladen Muster GmbH'),
  booking('main', '2026-10-05', -1000, 'Cafe Muster'),
  booking('visa', '2026-12-07', -700, 'Apotheke Muster'),
  booking('visa', '2026-11-08', -1900, 'Tankstelle Muster'),
]
const state = (rows = known(), extra) =>
  prepare({
    accounts: [
      {
        id: 'main',
        own: own(giro),
        name: 'Girokonto',
        kind: 'Girokonto',
        balance: 100000,
        bank: true,
        updated: '1',
      },
      { id: 'visa', name: 'Visa', kind: 'Girokonto', balance: -5000, bank: true, updated: '1' },
    ],
    rows: rows.sort((a, b) => b.date.localeCompare(a.date)),
    tags: {},
    cycles: {},
    plans: {},
    ...extra,
  })
// The same bookings in the file. Finanzguru writes some names in its own way.
const both = () => [
  { account: giro, date: '2026-12-03', amount: -2500, name: 'Testladen' },
  { account: giro, date: '2026-11-20', amount: -4000, name: 'Buchladen Muster', contract: 'c1' },
  { account: giro, date: '2026-10-05', amount: -1000, name: 'Cafe Muster' },
  {
    account: card,
    title: 'Kreditkarte',
    date: '2026-12-07',
    amount: -700,
    name: 'Apotheke Muster',
  },
  {
    account: card,
    title: 'Kreditkarte',
    date: '2026-11-08',
    amount: -1900,
    name: 'Tankstelle Muster',
  },
]
const plan = async (s, rows) => planImport(s, await read(rows), today)
// Adds everything the file has to offer and returns the number of the import.
async function add(s, rows, from = '2000-01-01') {
  const id = applyImport(s, await plan(s, rows), from, today)
  prepare(s)
  return id
}
const plainCopy = (s) => {
  const { mirrors, possible, ...rest } = s
  return JSON.parse(JSON.stringify(rest))
}

test('An export of Finanzguru is read with days, cents and texts', async () => {
  const rows = [
    {
      account: 'de00 1230 5678 0000 0047 11',
      date: '2026-12-03',
      amount: -123456,
      balance: 7,
      name: 'Müller & Söhne <Muster>',
      iban: 'de00 1111 2222 3333 4444 55',
      note: 'Rechnung "7"\r\nvom 1.12.',
      tags: 'Urlaub',
      contract: 'c1',
    },
    { account: giro, date: '2024-02-29', amount: 29, name: '', note: 'Ohne Absender' },
    { account: giro, date: '2023-01-01', amount: -1, name: '', note: '', currency: 'USD' },
  ]
  const expected = [
    {
      date: '2026-12-03',
      account: giro,
      title: 'Girokonto',
      amount: -123456,
      balance: 7,
      foreign: false,
      name: 'Müller & Söhne <Muster>',
      iban: 'DE00111122223333444455',
      note: 'Rechnung "7"\r\nvom 1.12.',
      cat: '',
      contract: 'c1',
      memo: 'Urlaub',
    },
    ['2024-02-29', 29, 'Ohne Absender', false],
    ['2023-01-01', -1, unnamed, true],
  ]
  // The second file is what Excel makes of the first one.
  for (const shared of [false, true]) {
    const [first, ...others] = await read(rows, { shared })
    assert.deepEqual(first, expected[0])
    assert.deepEqual(
      others.map((r) => [r.date, r.amount, r.name, r.foreign]),
      expected.slice(1),
    )
  }
})

test('Days count from the year the file names, and texts are read as days too', async () => {
  const sheet = (options) => readSheet(bytes(excelFile([['Tag', 45000.75]], options)))
  assert.deepEqual(await sheet(), { rows: [['Tag', '45000.75']], epoch: '1899-12-30' })
  assert.equal((await sheet({ date1904: true })).epoch, '1904-01-01')
  // How Excel writes what XML does not allow.
  assert.deepEqual((await readSheet(bytes(excelFile([['a_x000D_b']])))).rows, [['a\rb']])
  assert.equal(sheetDay('45000.75', '1899-12-30'), '2023-03-15')
  assert.equal(sheetDay('43538', '1904-01-01'), '2023-03-15')
  assert.equal(sheetDay('15.03.2023', '1899-12-30'), '2023-03-15')
  assert.equal(sheetDay('2023-03-15T00:00:00', '1899-12-30'), '2023-03-15')
})

test('Other files are refused with a reason', async () => {
  const notExcel = { message: 'This is not an Excel file.' }
  await assert.rejects(readExport(new TextEncoder().encode('Datum;Betrag').buffer), notExcel)
  await assert.rejects(readExport(new ArrayBuffer(0)), notExcel)
  await assert.rejects(readExport(bytes(excelFile([]).subarray(0, 300))), notExcel)
  const missing = (title) => ({
    message: 'This is not an export from Finanzguru. The column “' + title + '” is missing.',
  })
  await assert.rejects(readExport(bytes(excelFile([]))), missing('Buchungstag'))
  await assert.rejects(
    readExport(bytes(excelFile([['Buchungstag', 'Referenzkonto', 'Betrag', 'Verwendungszweck']]))),
    missing('Begünstigter/Auftraggeber'),
  )
})

test('A split booking counts once, and the latest booking comes first', async () => {
  const parts = [
    { account: giro, date: '2025-05-05', amount: -3000, name: 'Testladen', id: 'x' },
    { account: giro, date: '2025-05-05', amount: -1000, name: 'Testladen', id: 'y', original: 'x' },
    { account: giro, date: '2025-05-05', amount: -2000, name: 'Testladen', id: 'z', original: 'x' },
    {
      account: giro,
      date: '2025-04-04',
      amount: -500,
      name: 'Testladen',
      id: 'q',
      original: 'gone',
    },
  ]
  assert.deepEqual(
    (await read(parts)).map((r) => r.amount),
    [-3000, -500],
  )
  // Sorted the other way round in Excel, the file means the same.
  const titles = [
    'Buchungstag',
    'Referenzkonto',
    'Betrag',
    'Beguenstigter/Auftraggeber',
    'Verwendungszweck',
  ]
  const line = (date, amount) => [date, giro, amount, 'Testladen', '']
  const sheet = excelFile([titles, line(45000, -1), line(45001, -2), line(45001, -3)])
  assert.deepEqual(
    (await readExport(bytes(sheet))).map((r) => r.amount),
    [-300, -200, -100],
  )
})

test('Categories of Finanzguru get the names of Piepen', async () => {
  const cases = [
    ['Einnahmen', 'Lohn / Gehalt', 'Gehalt'],
    ['Einnahmen', 'Mieteinnahmen', 'Mieteinnahmen'],
    ['Einnahmen', 'Sonstige Einnahmen', 'Einnahmen'],
    ['Essen & Trinken', 'Lebensmittel', 'Lebensmittel'],
    ['Essen & Trinken', 'Lieferservice', 'Restaurants'],
    ['Freizeit', 'Buecher & Zeitungen', 'Bücher & Zeitungen'],
    ['Finanzen', 'Spende', 'Spenden'],
    ['Freizeit', 'Kino', 'Kino'],
    ['Freizeit', 'Urlaub', 'Urlaub'],
    ['Freizeit', 'Sonstige Freizeitausgaben', 'Freizeit'],
    ['Gesundheit', 'Aerztliche Behandlung', 'Arzt & Behandlung'],
    ['Haustiere', 'Futter & Tierbedarf', 'Futter & Tierbedarf'],
    ['Lifestyle', 'Geschenke', 'Geschenke'],
    ['Lifestyle', 'Mobilfunk', 'Mobilfunk'],
    ['Mobilitaet', 'Fahrrad', 'Fahrrad'],
    ['Mobilitaet', 'Tanken', 'Tanken & Laden'],
    ['Versicherungen', 'Haftpflichtversicherung', 'Versicherungen'],
    ['Wohnen', 'Internet & Telefon', 'Internet & Telefon'],
    ['Wohnen', 'Eigene Kategorie', 'Wohnen'],
    ['Sonstiges', 'Bargeld', 'Bargeld'],
    // These say nothing, so Piepen looks for a category itself.
    ['Sonstiges', 'Sonstige Ausgaben', ''],
    ['Eigene', 'Kategorie', ''],
    ['', '', ''],
  ]
  const rows = await read(
    cases.map(([main, sub], i) => ({
      account: giro,
      date: day(today, -i),
      amount: -100,
      name: 'x',
      main,
      sub,
    })),
  )
  rows.forEach((r, i) => assert.equal(r.cat, cases[i][2], cases[i].join(' › ')))
  const [transfer] = await read([
    {
      account: giro,
      date: today,
      amount: -100,
      name: 'x',
      main: 'Sparen',
      sub: 'Sparen',
      transfer: 'ja',
    },
  ])
  assert.equal(transfer.cat, 'Umbuchung')
})

test('What was excluded in Finanzguru does not count here either', async () => {
  const at = (amount, extra) => ({ account: giro, date: '2026-01-02', amount, name: 'x', ...extra })
  const main = { main: 'Lifestyle', sub: 'Shopping' }
  const rows = [
    at(-100, main),
    at(-200, { ...main, excluded: 'ja' }),
    // Of a split booking the parts count there, so the whole one is always excluded.
    at(-700, { ...main, excluded: 'ja', id: 'whole' }),
    at(-300, { original: 'whole' }),
    at(-400, { original: 'whole', excluded: 'ja' }),
    at(-900, { ...main, excluded: 'ja', id: 'other' }),
    at(-500, { original: 'other', transfer: 'ja' }),
    at(-400, { original: 'other', excluded: 'ja' }),
  ]
  assert.deepEqual(
    (await read(rows)).map((r) => [r.amount, r.cat]),
    [
      [-100, 'Shopping'],
      [-200, 'Umbuchung'],
      [-700, 'Shopping'],
      [-900, 'Umbuchung'],
    ],
  )
  const s = state()
  const id = await add(s, [...both(), ...rows])
  assert.deepEqual(
    importedRows(s, id).map((r) => [r.amount, r.transfer]),
    [
      [-100, false],
      [-200, true],
      [-700, false],
      [-900, true],
    ],
  )
})

test('An account only gets what is older than the first booking of its bank', async () => {
  const s = state()
  const older = [
    { account: giro, date: '2026-10-04', amount: -300, name: 'Testladen' },
    { account: giro, date: '2025-03-01', amount: -400, name: 'Testladen' },
    { account: card, title: 'Kreditkarte', date: '2026-11-07', amount: -500, name: 'Testladen' },
  ]
  // Later than the first booking of the bank, at a time that the bank covers.
  const between = ['2026-10-06', '2026-10-05'].map((date) => ({
    account: giro,
    date,
    amount: -999,
    name: 'Testladen',
  }))
  const ahead = [{ account: giro, date: '2026-12-20', amount: -999, name: 'Testladen' }]
  const foreign = [
    { account: giro, date: '2025-02-01', amount: -999, name: 'Testladen', currency: 'CHF' },
  ]
  const found = await plan(s, [...both(), ...older, ...between, ...ahead, ...foreign])
  assert.equal(found.known, 5)
  assert.equal(found.foreign, 1)
  // The card has no number that both would know. Its bookings give it away.
  assert.deepEqual(
    found.accounts.map((a) => [a.id, a.exists, a.rows.map((r) => r.amount)]),
    [
      ['visa', true, [-500]],
      ['main', true, [-300, -400]],
    ],
  )
})

test('The bank can book a few days apart from the file, and equal bookings pair up once', async () => {
  const s = state([
    booking('main', '2026-11-20', -1000, 'Testladen'),
    booking('main', '2026-11-20', -1000, 'Cafe Muster'),
    booking('main', '2026-11-03', -2500, 'Testladen'),
  ])
  const found = await plan(s, [
    { account: giro, date: '2026-11-20', amount: -1000, name: 'Cafe Muster' },
    { account: giro, date: '2026-11-20', amount: -1000, name: 'Testladen' },
    // The first booking of the bank stands two days earlier in the file. One more has the same
    // amount, but it is another one.
    { account: giro, date: '2026-11-01', amount: -2500, name: 'Testladen' },
    { account: giro, date: '2026-10-31', amount: -2500, name: 'Testladen' },
    { account: giro, date: '2026-10-20', amount: -2500, name: 'Testladen' },
  ])
  assert.equal(found.known, 3)
  assert.deepEqual(
    found.accounts[0].rows.map((r) => r.date),
    ['2026-10-31', '2026-10-20'],
  )
})

test('Accounts that Piepen does not have are created as closed ones', async () => {
  const s = state()
  const missing = [
    { account: old, date: '2026-03-02', amount: -900, balance: 12345, name: 'Testladen' },
    { account: old, date: '2025-02-02', amount: -800, balance: 99, name: 'Testladen' },
    { account: savings, title: 'Tagesgeldkonto', date: '2026-01-02', amount: 700, name: 'Zinsen' },
    { account: card + '2', title: 'Sparkassen-Karte', date: '2026-01-02', amount: -600, name: 'x' },
    { account: 'DE00123056780000004713', title: '', date: '2026-01-01', amount: -500, name: 'x' },
  ]
  const id = await add(s, [...both(), ...missing])
  const created = s.accounts.slice(2)
  assert.deepEqual(
    created.map(({ name, iban, kind, balance }) => [name, iban, kind, balance]),
    [
      ['Girokonto …4700', old, 'Girokonto', 12345],
      ['Tagesgeldkonto …4712', savings, 'Sparkonto', 0],
      ['Sparkassen-Karte', undefined, 'Girokonto', 0],
      ['Account …4713', 'DE00123056780000004713', 'Girokonto', 0],
    ],
  )
  assert.ok(created.every((a) => a.closed && !a.bank))
  assert.equal(s.balance, 95000, 'their last balance is no money any more')
  const dates = s.rows.map((r) => r.date)
  assert.deepEqual(dates, dates.toSorted().reverse(), 'the latest booking stands first')
  for (const a of created) assert.match(a.id, /^[-a-zA-Z0-9]+$/)
  assert.equal(importedAccounts(s, id).length, 4)
  // A second file finds them again, also the one without a number.
  const later = {
    account: card + '2',
    title: 'Sparkassen-Karte',
    date: '2026-04-01',
    amount: -50,
    name: 'x',
  }
  const again = await plan(s, [...both(), ...missing, later])
  assert.equal(again.known, 10)
  assert.deepEqual(
    again.accounts.map((a) => [a.exists, a.id, a.rows.length]),
    [[true, created[2].id, 1]],
  )
})

test('An account from a file is called by its bank', async () => {
  const account = (code, title) => ({
    account: 'DE00' + code + '0000004711',
    title,
    date: '2026-01-02',
    amount: -100,
    name: 'Testladen',
  })
  const names = async (...rows) => (await plan(state(), rows)).accounts.map((a) => a.account.name)
  assert.deepEqual(
    await names(
      account('50010517', 'Girokonto'),
      account('20041111', ''),
      account('50010518', 'Tagesgeld'),
      account('12030000', 'DKB-Kreditkarte'),
      account('50050201', 'Sparkassen-Karte'),
      // Nobody knows this bank.
      account('12300000', 'Girokonto'),
      { ...account('', 'Girokonto'), account: card + '2' },
    ),
    [
      'ING …4711',
      'comdirect …4711',
      'Tagesgeld …4711',
      'DKB-Kreditkarte …4711',
      'Sparkassen-Karte …4711',
      'Girokonto …4711',
      'Girokonto',
    ],
  )
})

test('A number or an earlier import tells which account it is without a common booking', async () => {
  const s = state()
  const older = { account: giro, date: '2025-05-05', amount: -100, name: 'Testladen' }
  assert.deepEqual(
    (await plan(s, [older])).accounts.map((a) => [a.id, a.exists]),
    [['main', true]],
  )
  const strange = { account: card, title: 'Karte', date: '2025-05-05', amount: -100, name: 'x' }
  await add(s, [strange])
  const next = await plan(s, [{ ...strange, date: '2024-04-04' }])
  assert.deepEqual(
    next.accounts.map((a) => [a.id, a.exists]),
    [[s.accounts[2].id, true]],
  )
})

test('No account of Piepen stands for two of the file', async () => {
  const twice = both().map((r) => ({ ...r, account: r.account === giro ? giro : card + '2' }))
  const { known: n, accounts } = await plan(state(), [...both(), ...twice.slice(3)])
  assert.equal(n, 5)
  assert.deepEqual(
    accounts.map((a) => [a.exists, a.rows.length]),
    [[false, 2]],
  )
})

test('A single common booking only counts with the same name', async () => {
  const s = state([booking('visa', '2026-12-07', -700, 'Apotheke Muster')])
  const one = (name) =>
    plan(s, [{ account: card, title: 'Karte', date: '2026-12-07', amount: -700, name }])
  assert.equal((await one('Testladen')).accounts[0].exists, false)
  assert.equal((await one('Apotheke Muster')).known, 1)
  // Two accounts that agree now and then are still two.
  const often = (account, n, amount) =>
    Array.from({ length: n }, (_, i) => ({
      account,
      title: 'Karte',
      date: day(today, -i),
      amount: amount + i,
      name: 'Testladen',
    }))
  const t = state(often('visa', 12, -5000).map((r) => booking('visa', r.date, r.amount)))
  const strange = [...often(card, 3, -5000), ...often(card, 12, -9000)]
  assert.equal((await plan(t, strange)).accounts[0].exists, false)
})

test('The import starts where the file becomes complete', async () => {
  const s = state()
  // One booking every other day since 2024, before that only a few of a single account.
  const file = [...both()]
  for (let date = '2024-01-02'; date < '2026-10-05'; date = day(date, 2))
    file.push({ account: date < '2025-06-01' ? old : giro, date, amount: -100, name: 'Testladen' })
  for (const date of ['2021-07-09', '2022-02-03', '2022-08-01', '2023-05-05'])
    file.push({ account: giro, date, amount: -100, name: 'Testladen' })
  const found = await plan(s, file)
  assert.deepEqual(found.starts, [
    '2021-07-09',
    '2022-01-01',
    '2023-01-01',
    '2024-01-01',
    '2025-01-01',
    '2026-01-01',
  ])
  assert.deepEqual([found.start, found.complete, found.before], ['2024-01-01', '2024-01-01', 1])
  // The suggested start decides what is added.
  const id = applyImport(s, found, found.start, today)
  assert.equal(importedRows(s, id).at(-1).date, '2024-01-02')
  assert.equal(importedRows(s, id).length, file.length - both().length - 4)
  // What was left out can still be added.
  const rest = await plan(s, file)
  assert.deepEqual(rest.starts, ['2021-07-09', '2022-01-01', '2023-01-01'])
  assert.equal(rest.start, '2021-07-09')
  assert.equal(rest.accounts[0].rows.length, 4)
  assert.equal(applyImport(s, rest, rest.start, today), '2')
  assert.deepEqual((await plan(s, file)).accounts, [])
})

test('A partner keeps the name it has in Piepen', async () => {
  const paypal = 'PayPal Europe S.a.r.l. et Cie S.C.A'
  const s = state([
    booking('main', '2026-12-04', -1800, 'BUCHLADEN MUSTER GMBH 4711'),
    booking('main', '2026-12-03', -2500, 'Testladen Nord 4711'),
    booking('main', '2026-12-02', -900, paypal, {
      note: '1234567890123/PP.1234.PP/. Musikhaus Muster, Ihr Einkauf bei Musikhaus Muster',
    }),
    booking('main', '2026-11-20', -4000, 'Stadtwerke Muster Netz'),
    booking('main', '2026-10-05', -1000, 'Alex Beispiel'),
  ])
  const iban = 'DE00999988887777666655'
  const rows = [
    { account: giro, date: '2026-12-04', amount: -1800, name: 'Buchladen Muster' },
    { account: giro, date: '2026-12-03', amount: -2500, name: 'Testladen' },
    { account: giro, date: '2026-12-02', amount: -900, name: 'PayPal' },
    { account: giro, date: '2026-11-20', amount: -4000, name: 'Stadtwerke', contract: 'c1' },
    { account: giro, date: '2026-10-05', amount: -1000, name: 'A. Beispiel', iban },
  ]
  const older = [
    // Piepen reads both spellings as the same shop, so this one stays.
    { account: giro, date: '2026-09-05', amount: -9, name: 'Buchladen Muster' },
    { account: giro, date: '2026-09-04', amount: -1, name: 'Testladen' },
    { account: giro, date: '2026-09-03', amount: -2, name: 'PayPal', note: 'Buchladen Muster' },
    { account: giro, date: '2026-09-02', amount: -3, name: 'Muster Energie', contract: 'c1' },
    { account: giro, date: '2026-09-01', amount: -4, name: 'Alex', iban },
    // A refund of the same shop is no expense, and an unknown partner stays what it is.
    { account: giro, date: '2026-08-31', amount: 5, name: 'Testladen' },
    { account: giro, date: '2026-08-30', amount: -6, name: 'Fahrradladen Muster' },
  ]
  const [{ rows: found }] = (await plan(s, [...rows, ...older])).accounts
  assert.deepEqual(
    found.map((r) => r.name),
    [
      'Buchladen Muster',
      'Testladen Nord',
      paypal,
      'Stadtwerke Muster Netz',
      'Alex Beispiel',
      'Testladen',
      'Fahrradladen Muster',
    ],
  )
})

test('A name that stands for several partners is not translated', async () => {
  const s = state([
    booking('main', '2026-12-03', -100, 'Testladen Nord'),
    booking('main', '2026-12-02', -200, 'Buchladen Muster'),
    booking('main', '2026-10-01', -300, 'Testladen Nord'),
  ])
  const same = (amount, date, name) => ({ account: giro, amount, date, name })
  const older = same(-400, '2026-09-01', 'Marktplatz')
  const names = async (...rows) => (await plan(s, [...rows, older])).accounts[0].rows[0].name
  const [a, c] = [same(-100, '2026-12-03', 'Marktplatz'), same(-300, '2026-10-01', 'Marktplatz')]
  assert.equal(await names(a, c), 'Testladen Nord')
  const b = same(-200, '2026-12-02', 'Marktplatz')
  assert.equal(await names(a, b, c), 'Marktplatz')
  // The partner of a contract can change its name. The latest one counts.
  const contract = 'c1'
  Object.assign(older, { contract, name: 'Musterwerk' })
  const signed = [a, b, c].map((r) => ({ ...r, contract }))
  assert.equal(await names(...signed), 'Testladen Nord')
})

test('Older payments make yearly contracts visible and lengthen the others', async () => {
  const monthly = [0, 1, 2].map((i) =>
    booking('main', month('2026-12-01', -i), -1500, 'Musikschule Muster e.V.'),
  )
  const s = state([...monthly, booking('main', '2026-10-20', -12000, 'Testversicherung AG')], {
    cycles: {},
    plans: {},
  })
  assert.deepEqual(
    contracts(s, today).map((c) => c.interval),
    [1],
  )
  const fee = (date) => ({
    account: giro,
    date,
    amount: -1500,
    name: 'Musikschule',
    main: 'Kinder',
    sub: 'Schule & Foerderung',
  })
  const insurance = (date) => ({
    account: giro,
    date,
    amount: -12000,
    name: 'Testversicherung',
    main: 'Versicherungen',
    sub: 'Hausrat',
  })
  const rows = [
    ...monthly.map((r) => fee(r.date)),
    ...[3, 4, 5, 6].map((i) => fee(month('2026-12-01', -i))),
    ...['2026-10-20', '2025-10-20', '2024-10-21'].map(insurance),
  ]
  await add(s, rows)
  const found = contracts(s, today).sort((a, b) => a.interval - b.interval)
  assert.deepEqual(
    found.map((c) => [c.interval, c.rows.length]),
    [
      [1, 7],
      [12, 3],
    ],
  )
  assert.equal(found[1].next, '2027-10-20')
})

// A monthly share of the rent at the bank, and older ones on a closed account: later in the month and
// lower, so Piepen alone would not see that they belong together.
const series = (last, n, amount, extra) =>
  Array.from({ length: n }, (_, i) =>
    booking('main', month(last, -i), amount, 'Jonas Muster', extra),
  )
const shares = () => series('2026-12-01', 4, 40000)
const inFile = (rows, contract) =>
  rows.map(({ date, amount, name }) => ({ account: giro, date, amount, name, contract }))
const before = (contract, extra) =>
  [0, 1, 2, 3, 4, 5].map((i) => ({
    account: old,
    date: month('2026-08-15', -i),
    amount: 38000,
    name: 'J. Muster',
    contract,
    ...extra,
  }))
// The contracts with the number of their payments, and the payments that stand alone.
function overview(s, now = today) {
  const active = paymentContracts(s, now)
  const contractOf = bookingContracts(s, now, active)
  return [
    active.map((c) => [c.id, c.amount, c.next, c.rows.length]),
    s.rows.filter((r) => !contractOf.has(r)).map((r) => r.amount),
  ]
}

test('Older payments continue the contract that the file puts them in', async () => {
  // Between the shares there is something else, which the file does not tell apart.
  const bank = [...shares(), booking('main', '2026-10-17', 1500, 'Jonas Muster')]
  const s = state(bank)
  const found = (now) => {
    const [active, alone] = overview(s, now)
    return [active.map(([, ...c]) => c), alone]
  }
  assert.deepEqual(found(), [[[40000, '2027-01-01', 4]], [1500]])
  const rows = [
    ...inFile(bank, 'c1'),
    ...before('c1'),
    // This one Piepen finds on its own.
    { ...before('c1')[0], account: giro, date: '2026-08-01', amount: 40000 },
    // Money that goes the other way is no payment of this contract, and neither is a transfer.
    { ...before('c1')[0], amount: -500 },
    { ...before('c1')[0], amount: 700, transfer: 'ja' },
    // The file knows nothing about this one.
    { ...before('')[0], amount: 900 },
  ]
  const id = await add(s, rows)
  assert.deepEqual(found(), [[[40000, '2027-01-01', 11]], [1500, -500, 700, 900]])
  const marked = s.rows.filter((r) => r.fileContract).map((r) => r.amount)
  assert.deepEqual(new Set(marked), new Set([38000, 700]))
  assert.deepEqual((await plan(s, rows)).accounts, [], 'the file has nothing more to give')

  // Later payments go on with it.
  const main = s.rows.filter((r) => r.bankId)
  const next = booking('main', '2027-01-01', 40000, 'Jonas Muster')
  applyBank(s, [delivery('main', [next, ...main], { own: own(giro) })])
  assert.deepEqual(found('2027-01-02')[0], [[40000, '2027-02-01', 12]])
  applyBank(s, [delivery('main', main, { own: own(giro), updated: '3' })])

  // The user can take a payment out, or make the older ones a contract of their own.
  const older = s.rows.filter((r) => r.amount === 38000)
  older[0].contractId = 'none'
  assert.equal(found()[0][0][2], 10)
  delete older[0].contractId
  const other = older[0].account + ':jonas muster|1'
  s.cycles[other] = 1
  assert.deepEqual(Object.fromEntries(found()[0].map(([amount, , n]) => [amount, n])), {
    40000: 5,
    38000: 6,
  })
  delete s.cycles[other]
  undoImport(s, id, today)
  assert.deepEqual(found(), [[[40000, '2027-01-01', 4]], [1500]])
  assert.equal(JSON.stringify(plainCopy(s)).includes('import'), false)
})

test('Only payments follow what the file says about a contract', () => {
  const said = (date, amount, extra) => ({
    ...booking('visa', date, amount, 'Laden Muster GmbH'),
    fileContract: 'jonas muster|1',
    ...extra,
  })
  const s = state([
    ...shares(),
    said('2026-08-01', 38000),
    said('2026-07-01', 0),
    said('2026-06-01', 37000, { cat: 'Umbuchung' }),
    // A refund belongs to its purchase.
    booking('visa', '2026-05-02', -6000, 'Laden Muster GmbH'),
    said('2026-05-04', 6000, { note: 'Erstattung' }),
  ])
  assert.deepEqual(
    [...s.refunds.keys()].map((r) => r.amount),
    [6000],
  )
  // Another contract that waits for its first payment stays as well.
  const source = { account: 'main', name: 'Lena Muster', amount: -900 }
  const values = { ...source, start: '2027-01-08', interval: 1, cat: '', title: '' }
  const waiting = setContract(s, '', values)
  const [active, alone] = overview(s)
  assert.deepEqual(
    active.map((c) => [c[0], c[3]]),
    [
      ['jonas muster|1', 5],
      [waiting, 0],
    ],
  )
  assert.deepEqual(alone, [0, 37000, 6000, -6000])
})

test('Without a clear contract older payments stand alone', async () => {
  const alone = before('c1').map((r) => r.amount)
  // Two contracts of Piepen are one in the file.
  const second = [0, 1, 2, 3].map((i) =>
    booking('main', month('2026-12-09', -i), 9000, 'Lena Muster'),
  )
  const both = state([...shares(), ...second])
  await add(both, [...inFile([...shares(), ...second], 'c1'), ...before('c1')])
  assert.deepEqual(
    overview(both).map((list) => list.map((x) => x[3] ?? x)),
    [[4, 4], alone],
  )
  // One that stopped only goes on if there is a category for it.
  for (const [cat, n] of [
    ['', 10],
    ['Mieteinnahmen', 0],
  ]) {
    const last = [0, 1, 2].map((i) =>
      booking('main', month('2026-10-01', -i), 40000, 'Jonas Muster'),
    )
    const s = state(last, { plans: cat ? { 'jonas muster|1': { cat } } : {} })
    const extra = { ...before('c1')[0], date: '2026-06-21', amount: 21000 }
    await add(s, [...inFile(last, 'c1'), ...before('c1'), extra])
    const [active, alone] = overview(s)
    assert.deepEqual([active, alone.length], [[], n])
  }
  // The same bookings with and without a contract in the file.
  for (const [contract, n] of [
    ['c1', 10],
    ['', 4],
  ]) {
    const s = state(shares())
    await add(s, [...inFile(shares(), contract), ...before(contract, { name: 'Jonas Muster' })])
    assert.deepEqual(overview(s), [
      [['jonas muster|1', 40000, '2027-01-01', n]],
      contract ? [] : alone,
    ])
  }
  // The user said that the payments of this partner on that account are no contract.
  const no = state(shares(), { cycles: { 'visa:jonas muster|1': 0 } })
  const visa = before('c1', { account: card, title: 'Kreditkarte' })
  const known = { account: 'visa', date: '2026-12-02', amount: -100, name: 'Testladen', note: '' }
  no.rows.push({ ...known, bankId: 'x' })
  await add(no, [...inFile(shares(), 'c1'), ...visa, { ...known, account: card }])
  assert.deepEqual(overview(no), [[['jonas muster|1', 40000, '2027-01-01', 4]], [-100, ...alone]])
  // Nobody has confirmed this contract, and with the older payments it would have no rhythm.
  const few = [0, 1, 2].map((i) => booking('main', month('2026-12-01', -i), -500, 'Musterverein'))
  const odd = ['2026-08-20', '2026-06-02', '2026-05-15', '2026-01-04'].map((date) => ({
    ...before('c1')[0],
    date,
    amount: -400,
  }))
  const s = state(few)
  await add(s, [...inFile(few, 'c1'), ...odd])
  assert.deepEqual(overview(s), [
    [['musterverein|-1', -500, '2027-01-01', 3]],
    [-400, -400, -400, -400],
  ])
})

test('The file tells apart what one partner pays for', async () => {
  // Rent, electricity and gas. Before, the share of the electricity was about as low as the one of
  // the gas is now, so Piepen alone would take the one for the other.
  const [rent, power, gas] = [41000, 4000, 1000].map((amount) => series('2026-12-08', 6, amount))
  const older = [
    ...inFile(series('2026-06-09', 6, 35900), 'c1'),
    ...inFile(series('2026-06-12', 6, 1800), 'c2'),
  ]
  const current = [...inFile(rent, 'c1'), ...inFile(power, 'c2'), ...inFile(gas, 'c3')]
  const ids = [rent, power, gas].map((rows) => `jonas muster|1|2026-07-08|${rows[0].amount}`)
  const confirmed = () => ({ cycles: Object.fromEntries(ids.map((id) => [id, 1])) })
  const counts = (s) => Object.fromEntries(overview(s)[0].map(([id, , , n]) => [id, n]))
  const s = state([...rent, ...power, ...gas], confirmed())
  await add(s, [...current, ...older])
  assert.deepEqual(counts(s), { [ids[0]]: 12, [ids[1]]: 12, [ids[2]]: 6 })
  const mixed = state([...rent, ...power, ...gas], confirmed())
  await add(mixed, [...current, ...older.map((r) => ({ ...r, contract: '' }))])
  assert.deepEqual(counts(mixed), { [ids[0]]: 12, [ids[1]]: 6, [ids[2]]: 12 })
})

test('An older payment stays in the contract that the user begins with it', () => {
  // For the file, all payments of this partner are one contract.
  const older = { imported: '1', fileContract: 'jonas muster|1' }
  const s = state([
    ...series('2026-12-09', 6, 4000),
    ...series('2026-06-01', 4, 40000),
    ...series('2026-02-01', 6, 38000, older),
  ])
  const counts = () => overview(s)[0].map((c) => c[3])
  assert.deepEqual(counts(), [16])
  // Beginning with one of the bank says nothing about them.
  for (const [date, expected] of [
    ['2026-02-01', [10, 6]],
    ['2026-06-01', [4, 12]],
  ]) {
    s.cycles = {}
    const r = s.rows.find((x) => x.date === date)
    beginContract(s, looseId(s, r, contracts(s, today)), r, 1, today)
    assert.deepEqual(counts(), expected, date)
  }
})

test('A file does not break up contracts', async () => {
  const yearly = (date, amount, contract, extra) => ({
    account: giro,
    date,
    amount,
    name: 'Testversicherung',
    contract,
    ...extra,
  })
  const found = (s) => overview(s)[0].map(([, amount, , n]) => [amount, n])
  // Two contracts with one insurance. Without the payment of last year the yearly one would be none
  // any more, even if the file counts that payment to the other one.
  const monthly = [0, 1, 2].map((i) =>
    booking('main', month('2026-12-01', -i), -1500, 'Testversicherung'),
  )
  const fee = booking('main', '2026-11-20', -90000, 'Testversicherung')
  const two = state([...monthly, fee], { cycles: { 'testversicherung|-1|2026-10-01|-1500': 1 } })
  await add(two, [
    ...inFile(monthly, 'c1'),
    ...inFile([fee], 'c2'),
    yearly('2025-11-20', -90000, 'c1'),
  ])
  assert.deepEqual(found(two), [
    [-1500, 3],
    [-90000, 2],
  ])
  // The bank no longer delivers anything of this one, and it goes on into the past as well.
  const gone = state(shares())
  await add(gone, [
    ...inFile(shares(), 'c1'),
    yearly('2026-02-10', -5000, 'c2'),
    yearly('2025-02-10', -5000, 'c2'),
    yearly('2024-02-12', -3000, 'c2', { account: old }),
  ])
  assert.deepEqual(found(gone), [
    [40000, 4],
    [-5000, 3],
  ])
})

test('Older payments go along when their contract changes', async () => {
  const rows = [...inFile(shares(), 'c1'), ...before('c1')]
  // Nobody has confirmed this one. Other payments of the partner give it another identifier.
  const open = state(shares())
  await add(open, rows)
  const others = ['2026-12-14', '2026-12-10', '2026-11-10', '2026-10-10'].map((date, i) =>
    booking('main', date, i ? 9000 : 1500, 'Jonas Muster'),
  )
  applyBank(open, [delivery('main', [...others, ...shares()], { own: own(giro) })])
  assert.deepEqual(overview(open), [
    [
      ['jonas muster|1|2026-09-01|40000', 40000, '2027-01-01', 10],
      ['jonas muster|1|2026-10-10|9000', 9000, '2027-01-10', 3],
    ],
    [1500],
  ])

  const lent = () => state(shares(), { cycles: { 'jonas muster|1': 1 } })
  const s = lent()
  await add(s, rows)
  const source = { account: 'main', name: 'Jonas Muster', amount: 40000 }
  const values = { ...source, start: '2026-09-01', interval: 1, cat: '', title: 'Miete' }
  const byHand = setContract(s, 'jonas muster|1', values)
  const renamed = setContract(s, byHand, { ...values, name: 'Lena Muster' })
  assert.notEqual(renamed, byHand)
  const { rows: paid } = paymentContracts(s, today).find((c) => c.id === renamed)
  assert.deepEqual(new Set(paid.map((r) => r.amount)), new Set([38000]))

  // As no contract any more, it takes only its own partner along.
  const dropped = lent()
  await add(dropped, rows)
  dropContract(dropped, 'jonas muster|1', [], today)
  assert.deepEqual(dropped.cycles, { 'jonas muster|1': 0 })

  // It had moved here from an account that goes away now.
  const fee = (account, date) => booking(account, date, -1500, 'Musikschule Muster')
  const moved = state(
    [
      ...['2026-12-01', '2026-11-02', '2026-10-01'].map((date) => fee('main', date)),
      ...['2026-09-01', '2026-08-03', '2026-07-01'].map((date) => fee('visa', date)),
    ],
    { cycles: { 'visa:musikschule muster|-1': 1 } },
  )
  const first = { ...before('c1')[0], date: '2025-02-15', amount: -900 }
  await add(moved, [...inFile(moved.rows.slice(0, 3), 'c1'), first])
  assert.deepEqual(
    paymentContracts(moved, today).map((c) => [c.id, c.rows.length]),
    [['visa:musikschule muster|-1', 7]],
  )
  removeAccount(moved, 'visa', today)
  assert.deepEqual(
    paymentContracts(prepare(moved), today).map((c) => [c.id, c.rows.length]),
    [['musikschule muster|-1', 4]],
  )
})

test('Old salaries lead to the pay periods of the past but do not start the current one', async () => {
  const salary = (date) => ({
    account: giro,
    date,
    amount: 200000,
    name: 'Testfirma',
    main: 'Einnahmen',
    sub: 'Lohn / Gehalt',
  })
  const paid = (last) => Array.from({ length: 5 }, (_, i) => salary(month(last, -i)))
  const start = async (rows, bank = []) => {
    const s = state([...known(), ...bank])
    await add(s, [...both(), ...rows])
    return [available(s, today)?.start, salaryStarts(s, today)?.length]
  }
  // Nothing from the bank looks like a salary, so there is still none to go by.
  assert.deepEqual(await start(paid('2026-09-28')), [undefined, undefined])
  // The account of the salary was closed a short time ago. The next salary can also be late.
  const moved = (last) => paid(last).map((r) => ({ ...r, account: old }))
  assert.deepEqual(await start(moved('2026-11-27')), ['2026-11-27', 5])
  assert.deepEqual(await start(moved('2026-10-28')), ['2026-10-28', 5])
  const current = ['2026-11-27', '2026-10-28'].map((date) =>
    booking('main', date, 200000, 'Testfirma', { cat: 'Gehalt' }),
  )
  assert.deepEqual(await start(paid('2026-09-28'), current), ['2026-11-27', 7])
})

test('Transfers of the file count as such, without a question about the others', async () => {
  const s = state()
  const transfer = (account, date, amount, extra) => ({
    account,
    date,
    amount,
    name: 'Alex Beispiel',
    transfer: 'ja',
    ...extra,
  })
  await add(s, [
    ...both(),
    // To the closed account.
    transfer(giro, '2026-09-10', -5000, { iban: old }),
    transfer(old, '2026-09-11', 5000, { iban: giro }),
    // To an account that is not in the file either.
    transfer(giro, '2026-09-01', -7000, { iban: savings }),
    // The file does not say so, but the number leads to the closed account.
    transfer(giro, '2026-08-20', -6000, { iban: old, transfer: 'nein', name: 'Sparen' }),
    transfer(old, '2026-08-21', 6000, { transfer: 'nein', name: 'Eingang' }),
    // Between bookings of the bank Piepen would ask about these.
    transfer(giro, '2026-08-10', -900, { transfer: 'nein', name: 'Jonas Muster' }),
    transfer(old, '2026-08-12', 900, { transfer: 'nein', name: 'Jonas Muster' }),
  ])
  const byAmount = (amount) => s.rows.find((r) => r.amount === amount)
  for (const amount of [-5000, 5000, -7000, -6000, 6000]) {
    assert.equal(byAmount(amount).transfer, true, String(amount))
    assert.equal(categoryInfo(byAmount(amount), s).cat, 'Umbuchung')
  }
  assert.equal(s.mirrors.get(byAmount(-5000)), byAmount(5000))
  assert.equal(s.mirrors.get(byAmount(-6000)), byAmount(6000))
  assert.equal(byAmount(-900).transfer, false)
  assert.deepEqual(s.possible, [])
  for (const r of s.rows) delete r.imported
  assert.equal(prepare(s).possible.length, 1)
  // The answer of the user counts more than the file.
  byAmount(-7000).noTransfer = true
  prepare(s)
  assert.equal(byAmount(-7000).transfer, false)
  assert.notEqual(categoryInfo(byAmount(-7000), s).cat, 'Umbuchung')
})

test('Categories of the file come after the own rules and need no review', async () => {
  const s = state(
    [...known(), { ...booking('main', '2026-12-01', -100, 'Fahrradladen Muster'), cat: 'Sport' }],
    {
      tags: { 'fahrradladen muster': 'Sport' },
    },
  )
  const at = (name, main, sub) => ({
    account: giro,
    date: '2026-01-02',
    amount: -100,
    name,
    main,
    sub,
  })
  const id = await add(s, [
    ...both(),
    { account: giro, date: '2026-12-01', amount: -100, name: 'Fahrradladen Muster' },
    at('Fahrradladen Muster', 'Mobilitaet', 'Fahrrad'),
    at('Studio Muster', 'Freizeit', 'Musik & Podcasts'),
    at('Netflix', 'Freizeit', 'Kino'),
    at('Alex Beispiel', 'Sonstiges', 'Sonstige Ausgaben'),
  ])
  const found = Object.fromEntries(importedRows(s, id).map((r) => [r.name, r]))
  const info = (name) => categoryInfo(found[name], s)
  assert.equal(info('Fahrradladen Muster').cat, 'Sport')
  assert.deepEqual(info('Studio Muster'), { cat: 'Streaming', file: true })
  // A merchant that the user has put into a category is a rule of its own, one of the directory
  // is not.
  assert.deepEqual(info('Netflix'), { cat: 'Kino', file: true })
  changeShop(s, '', 'Studio Muster', 'Sport', [])
  assert.equal(info('Studio Muster').cat, 'Sport')
  removeShop(s, '@studio muster')
  assert.equal(needsReview(found['Studio Muster'], s), false)
  assert.equal(needsReview(found['Alex Beispiel'], s), true)
  // Only what the user has decided is an example to learn from.
  const examples = trainingStats(s).merchants
  found['Studio Muster'].cat = 'Sport'
  assert.equal(categoryInfo(found['Studio Muster'], s).cat, 'Sport')
  assert.equal(trainingStats(s).merchants, examples + 1)
})

test('Money that goes out is no income, whatever the file says', async () => {
  const s = state()
  const at = (name, amount, sub, note) => ({
    account: giro,
    date: '2026-01-02',
    amount,
    name,
    main: 'Einnahmen',
    sub,
    note,
  })
  const id = await add(s, [
    ...both(),
    at('Netflix', -1299, 'Sonstige Einnahmen'),
    at('Testbank', -12, 'Kapitalertraege', 'Kapitalertragsteuer'),
    at('Alex Beispiel', -2500, 'Mieteinnahmen', 'Danke'),
    at('Alex Beispiel', 2000, 'Mieteinnahmen', 'Danke'),
  ])
  const found = importedRows(s, id).map((r) => [
    r.amount,
    categoryInfo(r, s).cat,
    needsReview(r, s),
  ])
  assert.deepEqual(found.sort(), [
    [-12, 'Steuern & Abgaben', false],
    [-1299, 'Streaming', false],
    [-2500, 'Sonstiges', true],
    [2000, 'Mieteinnahmen', false],
  ])
  // That goes for all categories of income, and for no other.
  const info = (amount, fileCat) =>
    categoryInfo({ ...booking('main', '2026-01-02', amount, 'Jonas Muster'), fileCat }, s)
  for (const cat of ['Einnahmen', ...families.Einnahmen]) {
    assert.deepEqual(info(100, cat), { cat, file: true })
    assert.deepEqual(info(-100, cat), { cat: 'Sonstiges' })
  }
  for (const amount of [100, -100])
    assert.deepEqual(info(amount, 'Kino'), { cat: 'Kino', file: true })
})

test('The purpose of an older payment says more than the answer for its partner', async () => {
  const s = state()
  Object.assign(s.tags, { 'jonas muster': 'Sport', 'netzwerk muster|+': 'Gehalt' })
  const words = [
    ['Miete Januar', 'Mieteinnahmen', 'Miete'],
    ['Miete Januar', 'Miete', 'Miete', -1],
    // The first word counts.
    ['Strom und Internet', 'Strom & Gas', 'Strom'],
    ['Internet, Strom', 'Internet & Telefon', 'Internet'],
    ['GAS 2025', 'Strom & Gas', 'GAS'],
    ['Nachzahlung Heizung', 'Strom & Gas', 'Heizung'],
    ['Stromrückzahlung', 'Strom & Gas', 'Stromrückzahlung', -1],
    // What a bank writes before the purpose does not count.
    ['mandatereference:Strom, creditorid:x, remittanceinformation: Miete', 'Miete', 'Miete', -1],
  ]
  const others = ['Abendessen', 'Ausflug Stromberg', 'Gasthaus Muster', 'Mieter', 'Stromtankstelle']
  const at = (note, sign = 1, extra) => ({
    account: giro,
    date: '2026-01-02',
    amount: 100 * sign,
    name: 'Jonas Muster',
    main: 'Freizeit',
    sub: 'Kino',
    note,
    ...extra,
  })
  const salary = { main: 'Einnahmen', sub: 'Gehalt' }
  const exceptions = [
    // Shops, cards, services and employers can have such a word in their name.
    [at('Internet', -1, { name: 'Netflix' }), 'Kino'],
    [at('Kartenzahlung Internet Muster', -1, { name: 'Laden Muster' }), 'Kino'],
    [at('1234/. Strom Muster, Ihr Einkauf bei Strom Muster', -1, { name: 'PayPal' }), 'Kino'],
    [at('Strom Muster GmbH 01/2026', 1, { name: 'Testfirma', ...salary }), 'Gehalt'],
    [at('Strom Muster GmbH 01/2026', 1, { name: 'Netzwerk Muster' }), 'Gehalt'],
  ]
  const rows = [
    ...words.map(([note, , , sign]) => at(note, sign)),
    ...others.map((note) => at(note)),
    ...exceptions.map(([r]) => r),
  ]
  const id = await add(s, [...both(), ...rows])
  const found = importedRows(s, id)
  const info = ({ note, name, amount }, ...rest) =>
    categoryInfo(
      found.find((r) => r.note === note && r.name === name && r.amount === amount),
      s,
      ...rest,
    )
  for (const [note, cat, match, sign] of words)
    assert.deepEqual(info(at(note, sign)), { cat, match, byWording: true }, note)
  for (const note of others) assert.equal(info(at(note)).cat, 'Sport', note)
  for (const [r, cat] of exceptions) assert.equal(info(r).cat, cat, r.name)
  assert.equal(
    found.some((r) => needsReview(r, s)),
    false,
  )

  // What the user decided about the booking or its contract counts more. Money from the bank follows
  // the answer as before.
  const rent = found.find((r) => r.note === 'Miete Januar' && r.amount > 0)
  s.plans.c1 = { cat: 'Geschenke' }
  assert.equal(categoryInfo(rent, s, 'c1').cat, 'Geschenke')
  assert.equal(categoryInfo({ ...rent, cat: 'Bildung' }, s, 'c1').cat, 'Bildung')
  const { fileCat, imported, ...fresh } = rent
  assert.equal(categoryInfo(fresh, s).cat, 'Sport')
})

test('Undoing an import leaves no trace, and a second import stays', async () => {
  const s = state(known(), {
    cycles: { 'main:cafe muster|-1': 1 },
    plans: { 'main:cafe muster|-1': { title: 'Kaffee' } },
  })
  const before = plainCopy(s)
  const rows = [
    ...both(),
    { account: giro, date: '2025-05-05', amount: -100, name: 'Testladen', tags: 'Urlaub' },
    { account: old, date: '2025-05-04', amount: -200, name: 'Testladen' },
  ]
  const first = await add(s, rows)
  assert.deepEqual([first, importedRows(s, first).map((r) => r.memo)], ['1', ['Urlaub', undefined]])
  assert.deepEqual(s.imports, [{ id: '1', date: today }])
  undoImport(s, first, today)
  assert.deepEqual(plainCopy(prepare(s)), before)

  // The second import brings more for an account that the first one created.
  await add(s, rows)
  const second = await add(s, [
    ...rows,
    { account: old, date: '2024-01-01', amount: -300, name: 'Testladen' },
    { account: savings, date: '2024-01-01', amount: 400, name: 'Zinsen' },
  ])
  assert.deepEqual(
    [second, importedRows(s, second).length, importedAccounts(s, second).length],
    ['2', 2, 1],
  )
  assert.deepEqual(importedAccounts(s, '1'), [], 'the account holds bookings of the second import')
  undoImport(s, '1', today)
  prepare(s)
  assert.deepEqual(s.imports, [{ id: '2', date: today }])
  assert.deepEqual(
    s.rows
      .filter((r) => r.imported)
      .map((r) => r.amount)
      .sort(),
    [-300, 400],
  )
  assert.equal(s.accounts.length, 4)
  // The numbers go on, so none is used twice.
  assert.equal(await add(s, rows), '3')
})

test('Contracts entered for an account go with it', () => {
  const plan = (account) => ({
    title: 'Vertrag',
    source: { account, date: today, amount: -100, name: 'x' },
  })
  const s = state(known(), { plans: { a: plan('main'), b: plan('visa') }, cycles: { a: 1, b: 1 } })
  removeAccount(s, 'visa', today)
  assert.deepEqual([Object.keys(s.plans), Object.keys(s.cycles)], [['a'], ['a']])
  assert.deepEqual(
    s.accounts.map((a) => a.id),
    ['main'],
  )
  assert.ok(s.rows.length && s.rows.every((r) => r.account === 'main'))
})

// What a bank delivers for an account.
const delivery = (id, rows, extra) => ({
  id,
  name: 'Konto der Bank',
  kind: 'Girokonto',
  bank: true,
  balance: 200000,
  updated: '2',
  rows: rows.map(({ account, ...r }) => r),
  ...extra,
})

test('A sync leaves imported bookings alone', async () => {
  const s = state()
  await add(s, [...both(), { account: giro, date: '2025-05-05', amount: -100, name: 'Testladen' }])
  const fresh = booking('main', '2026-12-14', -100)
  const main = known().filter((r) => r.account === 'main')
  applyBank(s, [delivery('main', [fresh, ...main], { own: own(giro) })])
  assert.deepEqual(
    s.rows.filter((r) => r.account === 'main').map((r) => [r.date, !!r.imported]),
    [
      ['2026-12-14', false],
      ['2026-12-03', false],
      ['2026-11-20', false],
      ['2026-10-05', false],
      ['2025-05-05', true],
    ],
  )
  // A booking that the bank takes back disappears as before.
  applyBank(s, [delivery('main', main.slice(1), { updated: '3' })])
  assert.equal(s.rows.filter((r) => r.account === 'main').length, 3)
})

test('What the bank delivers later takes the place of the imported booking', async () => {
  const s = state()
  const twins = [
    ['Buchladen Muster', 'Buecher & Zeitungen', 'Bücher & Zeitungen'],
    ['Apotheke Muster', 'Apotheke', 'Apotheke'],
  ]
  const older = [
    ...twins.map(([name, sub]) => ({ account: giro, date: '2026-09-07', amount: -700, name, sub })),
    {
      account: giro,
      date: '2026-09-09',
      amount: -100,
      name: 'Testladen',
      main: 'Freizeit',
      sub: 'Sport',
    },
    { account: giro, date: '2026-09-08', amount: -200, name: 'Studio Muster' },
    { account: giro, date: '2026-08-08', amount: -300, name: 'Testladen' },
  ]
  await add(s, [...both(), ...older])
  s.rows.find((r) => r.amount === -100).fileContract = 'c'
  const studio = s.rows.find((r) => r.amount === -200)
  Object.assign(studio, { cat: 'Sport', memo: 'Kurs', contractId: 'none', noTraining: true })
  const main = known().filter((r) => r.account === 'main')
  const longer = [
    ...main,
    booking('main', '2026-09-09', -100, 'TESTLADEN GMBH'),
    booking('main', '2026-09-10', -200, 'STUDIO MUSTER'),
    ...twins.toReversed().map(([name]) => booking('main', '2026-09-07', -700, name)),
  ]
  applyBank(s, [delivery('main', longer, { own: own(giro) })])
  const rows = s.rows.filter((r) => r.account === 'main' && r.date < '2026-10-01')
  assert.deepEqual(
    rows.map((r) => [r.date, r.name, !!r.bankId, r.imported]),
    [
      ['2026-09-10', 'STUDIO MUSTER', true, undefined],
      ['2026-09-09', 'TESTLADEN GMBH', true, undefined],
      ['2026-09-07', 'Apotheke Muster', true, undefined],
      ['2026-09-07', 'Buchladen Muster', true, undefined],
      ['2026-08-08', 'Testladen', false, '1'],
    ],
  )
  const { cat, memo, contractId, noTraining } = rows[0]
  assert.deepEqual([cat, memo, contractId, noTraining], ['Sport', 'Kurs', 'none', true])
  assert.equal(categoryInfo(rows[1], s).cat, 'Sport')
  for (const [name, , cat] of twins) assert.equal(rows.find((r) => r.name === name).fileCat, cat)
  // It keeps what the file says with the next sync, and loses it when the import is undone.
  applyBank(s, [delivery('main', longer, { own: own(giro), updated: '3' })])
  const { fileCat, fileContract } = s.rows.find((r) => r.amount === -100)
  assert.deepEqual([fileCat, fileContract], ['Sport', 'c'])
  undoImport(s, '1', today)
  assert.equal(
    s.rows.some((r) => r.fileCat || r.fileContract || r.imported),
    false,
  )
  assert.equal(s.rows.length, 9)
})

test('An account from a file goes on with the bank once it is connected', async () => {
  const s = state()
  const missing = [
    { account: old, date: '2026-12-01', amount: -900, name: 'Testladen' },
    { account: old, date: '2026-10-01', amount: -800, name: 'Testladen' },
    ...[1, 2, 3].map((i) => ({
      account: card + '2',
      title: 'Karte',
      date: '2026-11-0' + i,
      amount: -i,
      name: 'x',
    })),
  ]
  await add(s, [...both(), ...missing])
  const [first, second] = s.accounts.slice(2)
  const contract = first.id + ':testladen|-1'
  s.plans[contract] = { title: 'Mein Vertrag' }
  s.cycles[contract] = 1
  applyBank(s, [
    delivery('new-1', [booking('', '2026-12-10', -50), booking('', '2026-12-01', -900)], {
      own: own(old),
    }),
    delivery('new-2', [booking('', '2026-11-03', -3, 'x'), booking('', '2026-11-02', -2, 'x')]),
  ])
  assert.deepEqual(
    s.accounts.map(({ id, name, closed, imported, bank }) => [id, name, closed, imported, bank]),
    [
      ['main', 'Girokonto', undefined, undefined, true],
      ['visa', 'Visa', undefined, undefined, true],
      ['new-1', 'Girokonto …4700', undefined, undefined, true],
      ['new-2', 'Karte', undefined, undefined, true],
    ],
  )
  const rows = (id) => s.rows.filter((r) => r.account === id).map((r) => [r.date, !!r.imported])
  assert.deepEqual(rows('new-1'), [
    ['2026-12-10', false],
    ['2026-12-01', false],
    ['2026-10-01', true],
  ])
  assert.deepEqual(rows('new-2'), [
    ['2026-11-03', false],
    ['2026-11-02', false],
    ['2026-11-01', true],
  ])
  assert.deepEqual(rows(first.id).concat(rows(second.id)), [])
  assert.deepEqual(s.plans, { 'new-1:testladen|-1': { title: 'Mein Vertrag' } })
  assert.deepEqual(s.cycles, { 'new-1:testladen|-1': 1 })
  // Undoing the import takes its bookings but not the account of the bank.
  undoImport(s, '1', today)
  assert.deepEqual(
    s.accounts.map((a) => a.id),
    ['main', 'visa', 'new-1', 'new-2'],
  )
  assert.deepEqual(
    rows('new-1')
      .concat(rows('new-2'))
      .filter(([, imported]) => imported),
    [],
  )
})

test('Without a number from the bank the bookings tell which account it is', async () => {
  const connect = async (rows) => {
    const s = state()
    const older = [1, 2, 3].map((i) => ({
      account: old,
      date: '2026-11-0' + i,
      amount: -i,
      name: 'x',
    }))
    await add(s, [...both(), ...older])
    applyBank(s, [delivery('new', rows)])
    return s.accounts.slice(2).map((a) => a.id)
  }
  const [x, y] = [booking('', '2026-11-03', -3, 'x'), booking('', '2026-11-02', -2, 'x')]
  assert.deepEqual(await connect([x, y]), ['new'])
  const others = [booking('', '2026-11-03', -9), booking('', '2026-11-02', -8), x]
  assert.equal((await connect(others)).length, 2)
})

test('Another account of the bank does not take over the one from the file', async () => {
  const s = state()
  await add(s, [...both(), { account: old, date: '2026-12-01', amount: -900, name: 'Testladen' }])
  applyBank(s, [delivery('new', [booking('', '2026-12-01', -900)], { own: own(savings) })])
  assert.equal(s.accounts.length, 4)
  assert.equal(s.accounts[2].closed, true)
})

test('An import raises no alarm and renews what was learned', async () => {
  const before = state()
  const after = structuredClone(plainCopy(before))
  const big = { account: old, date: '2026-12-14', amount: -90000, name: 'Testladen' }
  await add(after, [...both(), big])
  assert.deepEqual(changes(before, after, today), [])
  const spent = {
    ...plainCopy(before),
    rows: [...before.rows, booking('main', '2026-12-14', -90000)],
  }
  assert.deepEqual(changes(before, prepare(spent), today), ['expense'])
  const stats = { trainedAt: new Date().toISOString(), pending: 0 }
  for (const s of [before, after]) s.mlStats = { ...stats }
  assert.equal(updateTraining(structuredClone(plainCopy(before)), before), false)
  assert.equal(updateTraining(after, before), true)
})

test("An import and an edit on another device do not get in each other's way", async () => {
  const base = plainCopy(state())
  const mine = structuredClone(base)
  await add(mine, [
    ...both(),
    { account: old, date: '2026-05-05', amount: -900, name: 'Testladen' },
  ])
  const theirs = structuredClone(base)
  theirs.rows.find((r) => r.amount === -2500).cat = 'Sport'
  theirs.rows.unshift(booking('main', '2026-12-14', -100))
  const merged = prepare(mergeStates(base, plainCopy(mine), theirs))
  assert.equal(merged.rows.length, base.rows.length + 2)
  assert.deepEqual([merged.accounts.length, merged.accounts[2].closed], [3, true])
  assert.deepEqual(merged.imports, [{ id: '1', date: today }])
  assert.equal(merged.rows.find((r) => r.amount === -2500).cat, 'Sport')
  assert.equal(importedRows(merged, '1').length, 1)
})
