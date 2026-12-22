import { review } from '../shared/engine.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  prepare,
  irregular,
  month,
  contracts,
  available,
  applyBank,
  setContract,
  statementGroups,
  forecast,
  paymentContracts,
  category,
} from '../shared/engine.mjs'
const today = '2026-12-20'
const state = () =>
  prepare({
    accounts: [{ id: 'main', balance: 0 }],
    cycles: {},
    tags: {},
    rows: [],
    availableUntil: 'month',
  })
const row = (name, amount, date, note = '') => ({
  name,
  amount,
  date: '2026-' + date,
  note,
  account: 'main',
})
test('Parallel deposits, two identical subscriptions and a changed processor name', () => {
  const s = state()
  for (const m of ['09', '10', '11']) {
    for (const [amount, note] of [
      [81000, 'Miete'],
      [900, 'Gas'],
      [5000, 'Strom'],
    ])
      s.rows.push(row('Partner', amount, m + '-23', note))
    for (const d of ['09', '22'])
      s.rows.push(row('PayPal Europe', -399, m + '-' + d, 'Apple Services'))
    s.rows.push(
      row('Vattenfall Europe Sales', -4100, m + '-04'),
      row('Kontoführungspreis ' + m, -500, m + '-30'),
    )
  }
  s.rows.push(
    row('Vattenfall', -4100, '12-04'),
    row('PayPal Europe', -399, '12-09', 'Apple Services'),
  )
  const a = available(s, today)
  assert.equal(a.incoming, 86900)
  assert.equal(a.fixed, 899)
  assert.equal(a.expected.length, 5)
  assert.equal(forecast(s, today, 11, 'fixed').points.at(-1).balance, a.incoming - a.fixed)
  assert.equal(new Set(paymentContracts(s, today).flatMap((c) => c.rows)).size, s.rows.length)
})
test('Two higher deposits do not reset payroll to an older salary level', () => {
  const s = state()
  const amounts = [1800, 1900, 1900, 1900, 2100, 2100, 2100, 2800, 2800, 2800, 3900, 3500]
  s.rows = amounts.map((n, i) => ({
    ...row('Employer', n * 100, '01-01', 'Gehalt'),
    date: month('2025-12-31', i, 31),
  }))
  assert.equal(contracts(s, today)[0].amount, 280000)
  assert.equal(available(s, today).incoming, 280000)
  assert.equal(forecast(s, today, 11, 'fixed').points.at(-1).balance, 280000)
})
test('Base salary, persistent raise and explicit override', () => {
  const s = state()
  for (const [i, n] of [3000, 3000, 3000, 4900, 3700].entries())
    s.rows.push(
      row(
        (i < 3 ? 'STOK ' : '') + 'Staatsoberkasse Test',
        n * 100,
        '0'.concat(7 + i).slice(-2) + '-30',
        'Gehalt',
      ),
    )
  const c = contracts(s, today)[0]
  assert.equal(c.amount, 300000)
  assert.ok(c.uncertainty)
  s.rows[2].amount = s.rows[3].amount = 370000
  assert.equal(contracts(s, today)[0].amount, 370000)
  s.plans[c.id] = { amount: 330000 }
  assert.equal(contracts(s, today)[0].amount, 330000)
})
test('Manual parallel plans settle individually and preserve transaction notes across imports', () => {
  const s = state()
  const data = { account: 'main', name: 'Test', start: '2026-12-11', interval: 1 }
  const id = setContract(s, null, { ...data, amount: -1000 })
  setContract(s, null, { ...data, amount: -1200 })
  const r = row('Other', -1000, '12-12')
  s.rows.push({ ...r, bankId: 'x', memo: 'Private', contractId: id })
  applyBank(s, [{ id: 'main', updated: '2', balance: 0, rows: [{ ...r, bankId: 'x' }] }])
  assert.equal(s.rows[0].memo, 'Private')
  assert.equal(available(s, today).fixed, 1200)
})
test('Transfers, savings, spending and statement reconcile', () => {
  const s = state()
  s.accounts.push({ id: 'two', name: 'Revolut', balance: 0 })
  s.rows = [
    row('VISA REVOLUT', -250, '12-12'),
    { ...row('Apple Pay Top-Up', 250, '12-10'), account: 'two' },
    row('Trade Republic Bank GmbH', -4000, '12-01'),
    row('Café', -800, '12-02'),
  ]
  prepare(s)
  const v = available(s, today)
  const groups = statementGroups(s, [], s.rows, v.expected, v.excluded)
  assert.equal(category(s.rows[2], s), 'Sparen')
  assert.equal(groups[2].booked.length, 1)
  assert.equal(groups[4].booked.length, 2)
  assert.equal(v.free, -4800)
})
test('Automatic monthly bank debit moves off Christmas weekend; manual date wins', () => {
  const s = state()
  s.rows = ['08-25', '09-25', '11-25', '10-26'].map((d) => row('Utility', -3500, d))
  const c = contracts(s, today)[0]
  assert.equal(c.next, '2026-12-28')
  s.plans[c.id] = { dom: 26 }
  assert.equal(contracts(s, today)[0].next, '2026-12-26')
})
test('Saved parallel plans survive a history backfill', () => {
  const s = state()
  for (const m of ['10', '11'])
    for (const amount of [2000, 3000]) s.rows.push(row('Partner', amount, m + '-22'))
  const c = contracts(s, today).find((c) => c.amount === 2000)
  s.plans[c.id] = { amount: 2500, title: 'Edited' }
  s.cycles[c.id] = 1
  for (const n of [2000, 3000]) s.rows.push(row('Partner', n, '09-22'))
  assert.deepEqual(
    contracts(s, today)
      .map((c) => c.amount)
      .sort(),
    [2500, 3000],
  )
})
test('Backtesting assigns each actual payment once and reports amount error', () => {
  const s = state()
  s.rows = ['09-25', '10-26', '11-25'].map((d, i) => row('Music', i === 2 ? -1250 : -1200, d))
  const result = review(s, today).comparison
  assert.equal(result.hits, 1)
  assert.equal(result.amountError, 50)
})

test('Hosting history remains one two-month subscription after a bank switch, new date and price change', () => {
  const s = state()
  s.accounts.push({ id: 'other', balance: 0 })
  s.rows = [
    ['03-01', 300],
    ['05-11', 1200],
    ['07-01', 1200],
    ['09-01', 1200],
    ['10-15', 600],
    ['12-15', 1200],
  ].map(([date, amount], i) => ({
    ...row(i < 2 ? 'OVHcloud' : 'OVH', -amount, date),
    account: i < 2 ? 'main' : 'other',
  }))
  const list = contracts(s, today)
  assert.equal(list.length, 1)
  const [c] = list
  assert.equal(c.rows.length, 6)
  assert.equal(c.interval, 2)
  assert.equal(c.next, '2027-02-15')
  assert.equal(c.account, 'other')
  assert.equal(c.increase, 600)
  assert.equal(c.amount, -1200)
  assert.match(c.recognition, /Konto gewechselt/)
  assert.equal(available(s, today).free, -1200)
  assert.equal(available(s, today).fixed, 0)
  assert.equal(statementGroups(s, list, available(s, today).booked, [], [])[1].booked.length, 1)
})
test('Known subscriptions tolerate moderate changes and a shifted billing day', () => {
  const s = state()
  s.rows = [row('Netflix', -1000, '10-20'), row('Netflix', -1300, '11-20')]
  assert.equal(contracts(s, today)[0].amount, -1300)
  s.rows.push(row('Netflix', -1300, '12-06'))
  assert.equal(contracts(s, today)[0].next, '2027-01-06')
  s.rows = s.rows.map((r) => ({ ...r, name: 'REWE' }))
  assert.equal(contracts(s, today).length, 0)
})
test('A large change with only two charges requires confirmation and respects rejection', () => {
  const s = state()
  s.rows = [row('Anthropic', -1000, '10-25'), row('Anthropic', -3000, '11-25')]
  assert.equal(available(s, today).fixed, 0)
  const suggestions = irregular(s, today, [])
  assert.equal(suggestions.length, 1)
  const [p] = suggestions
  assert.ok(p.reviewReason)
  s.cycles[p.id] = p.interval
  assert.equal(available(s, today).fixed, 3000)
  s.cycles[p.id] = 0
  assert.equal(irregular(s, today, []).length, 0)
  assert.equal(available(s, today).fixed, 0)
})
test('Overlapping subscriptions stay separate and non-overlapping switches use the latest account', () => {
  const s = state()
  s.accounts.push({ id: 'other', balance: 0 })
  const second = (date) => ({ ...row('Spotify', -1000, date), account: 'other' })
  s.rows = [
    row('Spotify', -1000, '10-23'),
    row('Spotify', -1000, '11-23'),
    second('10-24'),
    second('11-24'),
  ]
  assert.equal(contracts(s, today).length, 2)
  s.rows = [row('Spotify', -1000, '09-23'), row('Spotify', -1000, '10-23'), second('11-24')]
  const list = contracts(s, today)
  assert.equal(list.length, 1)
  assert.equal(list[0].account, 'other')
  assert.equal(available(s, today).fixed, 1000)
})

import { bankNotice } from '../shared/contracts.mjs'
import {
  duplicateContracts,
  distinctBillingDays,
  decidePair,
  missingDebits,
  setPaymentExcluded,
} from '../shared/forecast.mjs'
test('Zero postings cannot create schedules and only informational statements are hidden', () => {
  const s = state()
  for (const d of ['08-01', '10-01', '12-01'])
    s.rows.push(row('DKB AG', 0, d, 'Pflichtinformation siehe Anlage'))
  assert.equal(bankNotice(s.rows[0]), true)
  assert.equal(bankNotice({ ...s.rows[0], amount: 417 }), false)
  assert.equal(bankNotice(row('Test', 0, '12-01')), false)
  assert.deepEqual(paymentContracts(s, today), [])
  assert.deepEqual(irregular(s, today, []), [])
  assert.equal(s.rows.length, 3)
})
function appleState() {
  const s = state()
  for (const d of ['09-07', '09-21', '10-07', '10-21', '11-09', '11-23', '12-07'])
    s.rows.push(
      row('PayPal Europe', -249, d, 'PP.1234.PP/. Apple Services, Ihr Einkauf bei Apple Services'),
    )
  return s
}
test('Separate subscriptions keep their own names, categories and dates after a backfill', () => {
  const s = appleState()
  const [a, b] = duplicateContracts(s, paymentContracts(s, today))[0]
  assert.equal(distinctBillingDays(a, b), true)
  assert.equal(distinctBillingDays(a, a), false)
  assert.equal(distinctBillingDays(a, { ...b, rows: b.rows.slice(0, 2) }), false)
  const details = [
    { title: 'Cloudspeicher', cat: 'Digitale Dienste' },
    { title: 'Budget-App', cat: 'Bankgebühren' },
  ]
  const before = JSON.stringify(s)
  assert.throws(() => decidePair(s, a, b, false, [details[0], { title: ' ' }]))
  assert.equal(JSON.stringify(s), before)
  decidePair(s, a, b, false, details)
  const loaded = prepare(JSON.parse(JSON.stringify(s)))
  loaded.rows.push(
    row('PayPal Europe', -249, '08-07', 'Apple Services'),
    row('PayPal Europe', -249, '08-21', 'Apple Services'),
  )
  const active = paymentContracts(loaded, today)
  assert.equal(active.length, 2)
  assert.deepEqual(duplicateContracts(loaded, active), [])
  for (const [i, c] of [a, b].entries()) {
    const found = active.find((item) => item.id === c.id)
    assert.deepEqual(
      [found.name, found.cat, found.next, found.amount],
      [details[i].title, details[i].cat, c.next, -249],
    )
  }
  assert.equal(available(loaded, today).fixed, 249)
  assert.ok(loaded.rows.every((r) => r.name === 'PayPal Europe' && !r.cat))
})
test('Parallel Apple debits require a decision and separate schedules survive reload', () => {
  const s = appleState()
  const active = paymentContracts(s, today)
  const pairs = duplicateContracts(s, active)
  assert.equal(pairs.length, 1)
  assert.equal(available(s, today).fixed, 249)
  decidePair(s, ...pairs[0], false)
  const loaded = prepare(JSON.parse(JSON.stringify(s)))
  assert.equal(paymentContracts(loaded, today).length, 2)
  assert.deepEqual(duplicateContracts(loaded, paymentContracts(loaded, today)), [])
})
test('Merging keeps the selected schedule and all actual charges, even after importing history', () => {
  const s = appleState()
  const [old, current] = duplicateContracts(s, paymentContracts(s, today))[0]
  const spent = available(s, today).spent
  decidePair(s, current, old, true)
  assert.equal(available(s, today).fixed, 0)
  assert.equal(available(s, today).spent, spent)
  s.rows.push(row('PayPal Europe', -249, '08-21', 'Apple Services'))
  const active = paymentContracts(s, today)
  assert.equal(active.length, 1)
  assert.equal(active[0].rows.length, 8)
  assert.equal(active[0].next, current.next)
  assert.equal(s.rows.length, 8)
})
test('Missing debit warnings respect grace, exclusions, dismissal, late bookings and cancellation', () => {
  const s = state()
  s.rows = ['09-10', '10-10', '11-10'].map((d) => row('Provider', -249, d))
  assert.equal(missingDebits(s, '2026-12-16').length, 0)
  const [c] = missingDebits(s, '2026-12-17')
  assert.equal(c.date, '2026-12-10')
  assert.equal(missingDebits(s, '2027-01-02').length, 1)
  s.accounts[0].pending = [{ ...row('Provider', -249, '12-10'), pending: true }]
  assert.equal(missingDebits(s, today).length, 0)
  s.accounts[0].pending = []
  setPaymentExcluded(s, c, true)
  assert.equal(missingDebits(s, today).length, 0)
  s.dismissedDebits = s.excludedPayments
  s.excludedPayments = []
  assert.equal(missingDebits(s, today).length, 0)
  s.dismissedDebits = []
  s.plans[c.id] = { end: '2026-11-30' }
  assert.equal(missingDebits(s, today).length, 0)
  delete s.plans[c.id]
  s.rows.push(row('Provider', -249, '12-18'))
  assert.equal(missingDebits(s, today).length, 0)
})

import { isTopUp, recognitionInfo } from '../shared/contracts.mjs'
test('Top-ups stay in the ledger without suggesting a recurring plan or a missed debit', () => {
  for (const title of [
    'KANTINE AUFLADUNG GUTHABENKARTE',
    'Prepaid-Aufladung',
    'Wallet Top-Up',
    'Guthaben aufladen',
    'Wallet Recharge',
  ]) {
    const s = state()
    s.rows = ['05-11', '07-14', '09-08'].map((d) => row(title, -1500, d))
    assert.equal(isTopUp(s.rows[0]), true)
    assert.deepEqual(paymentContracts(s, '2026-10-25'), [])
    assert.deepEqual(irregular(s, '2026-10-25', []), [])
    assert.deepEqual(missingDebits(s, today), [])
    assert.equal(s.rows.length, 3)
  }
  const s = state()
  s.rows = ['10-10', '11-10', '12-10'].map((d) => row('Mobile', -2000, d, 'Prepaid Aufladung'))
  assert.equal(available(s, today).spent, 2000)
  assert.equal(isTopUp(row('Prepaid Tarif', -2000, '12-10')), false)
  assert.equal(isTopUp(row('Wallet', -2000, '12-10', 'Apple Pay')), false)
  s.cycles['mobile|-1'] = 1
  assert.equal(paymentContracts(s, today)[0].manual, true)
})
test('Irregular equal charges are review-only until confirmed, with a reason', () => {
  const s = state()
  s.rows = ['08-10', '10-22', '11-22'].map((d) => row('Club', -900, d))
  assert.equal(available(s, today).fixed, 0)
  const [p] = irregular(s, today, [])
  assert.equal(recognitionInfo(p).level, 'Niedrig')
  assert.match(recognitionInfo(p).reason, /Bedarf/)
  s.cycles[p.id] = p.interval
  assert.equal(available(s, today).fixed, 900)
  s.cycles[p.id] = 0
  assert.deepEqual(irregular(s, today, []), [])
})
test('Confidence reflects the evidence and a rejected track stays separate on backfill', () => {
  const s = appleState()
  const [a, b] = paymentContracts(s, today)
  assert.equal(recognitionInfo(a).level, 'Hoch')
  assert.equal(recognitionInfo({ ...b, rows: b.rows.slice(0, 2) }).level, 'Mittel')
  s.cycles[a.id] = 0
  s.rows.push(row('PayPal Europe', -249, '08-21', 'Apple Services'))
  const loaded = prepare(JSON.parse(JSON.stringify(s)))
  const active = paymentContracts(loaded, today)
  assert.deepEqual(
    active.map((c) => c.id),
    [b.id],
  )
  assert.deepEqual(irregular(loaded, today, active), [])
})

test('Known subscriptions keep their cadence through one gap without charging twice', () => {
  for (const provider of ['Ollama', 'Anthropic', 'Netflix', 'Spotify']) {
    const s = state()
    s.rows = ['08-05', '09-05', '11-05', '12-05'].map((d, i) => row(provider, -1500 - i * 20, d))
    const list = paymentContracts(s, today)
    assert.equal(list.length, 1)
    const [c] = list
    assert.equal(c.interval, 1)
    assert.equal(c.next, '2027-01-05')
    assert.equal(recognitionInfo(c).level, 'Mittel')
    assert.match(recognitionInfo(c).reason, /fehlt/)
    assert.equal(available(s, today).fixed, 0)
    assert.equal(available(s, '2027-01-01').fixed, 1560)
    assert.deepEqual(irregular(s, today, list), [])
    s.cycles[c.id] = 0
    assert.equal(paymentContracts(s, today).length, 0)
  }
})
test('Calendar evidence distinguishes one missed cycle from a longer cadence', () => {
  const s = state()
  const series = (dates, name = 'Supplier') => dates.map((d) => row(name, -1200, d))
  s.rows = series(['08-05', '09-05', '10-05', '12-05'])
  assert.equal(contracts(s, today)[0].interval, 1)
  s.rows = series(['06-05', '08-05', '10-05', '12-05'], 'Netflix')
  assert.equal(contracts(s, today)[0].interval, 2)
  s.rows = series(['09-05', '11-05', '12-05'])
  assert.equal(contracts(s, today).length, 0)
  s.rows = series(['09-05', '11-05', '12-05'], 'Netflix')
  assert.equal(contracts(s, today)[0].interval, 1)
  s.rows = series(['07-05', '09-05', '11-05', '12-05'], 'Netflix')
  assert.equal(contracts(s, today).length, 0)
  s.rows = series(['08-05', '09-05', '11-19', '12-19'], 'Netflix')
  assert.equal(contracts(s, today).length, 0)
})
test('Retail spending stays out of review unless there is strong subscription evidence', () => {
  for (const name of ["Yorma's", 'eBay', 'REWE']) {
    const s = state()
    s.rows = ['08-05', '10-19', '11-19'].map((d) => row(name, -450, d))
    assert.deepEqual(contracts(s, today), [])
    assert.deepEqual(irregular(s, today, []), [])
    s.rows = ['09-05', '10-05', '11-05', '12-05'].map((d) => row(name, -450, d))
    assert.equal(contracts(s, today).length, 1)
  }
})
