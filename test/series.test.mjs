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
  contractGroups,
  cycleKey,
  day,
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
  assert.match(recognitionReason(c), /changing amounts/)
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
  assert.equal(groups.savings.booked.length, 1)
  assert.equal(groups.ignored.booked.length, 2)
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
  assert.match(c.recognition, /Account changed/)
  assert.equal(available(s, today).free, -1200)
  assert.equal(available(s, today).fixed, 0)
  const { contracts: fixed } = statementGroups(s, list, available(s, today).booked, [], [])
  assert.equal(fixed.booked.length, 1)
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
  // Naming them also confirms them, so nothing asks about them again.
  assert.ok(active.every((c) => c.manual))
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

import { isTopUp } from '../shared/contract-groups.mjs'
import { recognitionReason } from '../shared/contracts.mjs'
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
  assert.match(recognitionReason(p), /when you need/)
  s.cycles[p.id] = p.interval
  assert.equal(available(s, today).fixed, 900)
  s.cycles[p.id] = 0
  assert.deepEqual(irregular(s, today, []), [])
})
test('The reason names the evidence and a rejected track stays separate on backfill', () => {
  const s = appleState()
  const [a, b] = paymentContracts(s, today)
  assert.match(recognitionReason(a), /^Regular intervals and similar amounts/)
  assert.match(recognitionReason({ ...b, rows: b.rows.slice(0, 2) }), /^Only two transactions/)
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
    assert.match(recognitionReason(c), /missing/)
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
test('Visits to a hairdresser are no contract, the dues of a club are one', () => {
  const found = (name, note, payments) => {
    const s = state()
    s.rows = payments.map(([date, amount]) => ({ ...row(name, amount, '01-01', note), date }))
    const active = contracts(s, today)
    return [active.map((c) => c.interval), irregular(s, today, active).length]
  }
  const monthly = ['2026-12-05', '2026-11-05', '2026-10-05']
  for (const name of ['Friseur Beispiel', 'Barber Beispiel'])
    for (const amounts of [
      [-3500, -3500, -3500],
      [-3500, -4800, -2900],
    ]) {
      const visits = monthly.map((date, i) => [date, amounts[i]])
      assert.deepEqual(found(name, 'Kartenzahlung', visits), [[], 0], name)
    }
  const dues = monthly.map((date) => [date, -1500])
  assert.deepEqual(found('Musikverein Beispiel', 'Beitrag', dues), [[1], 0])
  const yearly = [
    ['2026-03-02', -6000],
    ['2025-03-03', -6000],
  ]
  assert.deepEqual(found('TSV Beispiel', 'Mitgliedsbeitrag', yearly), [[12], 0])
})

// Bookings of one person: something monthly and whatever else there is.
const person = 'Alex Beispiel'
const payment = (date, amount, note) => ({ ...row(person, amount, '01-01', note), date })
const monthly = (amount, last, count = 8, note) =>
  Array.from({ length: count }, (_, i) => payment(month(last, -i), amount, note))
const single = (sign, list) => list.map(([date, amount]) => payment(date, amount * sign))
const personState = (...rows) => {
  const s = state()
  s.rows = rows.flat().sort((a, b) => b.date.localeCompare(a.date))
  return s
}
const sameRows = (found, rows, hint) => {
  assert.ok(found, hint)
  assert.deepEqual(
    [found.length, found.filter((r) => rows.includes(r)).length],
    [rows.length, rows.length],
    hint,
  )
}
// Some come a few days before the monthly payment, one of them with more than half of it.
const others = [
  ['2026-12-14', 2300],
  ['2026-11-22', 4100],
  ['2026-11-15', 40000],
  ['2026-10-26', 1750],
  ['2026-10-04', 3600],
]
test('Other payments of the same person stay out of a series', () => {
  for (const sign of [1, -1]) {
    const rent = monthly(65000 * sign, '2026-12-19')
    // Two payments a month apart each before the first one do not begin the series.
    const before = [
      ['2026-04-17', 2100],
      ['2026-03-18', 900],
    ]
    const s = personState(rent, single(sign, [...others, ...before]))
    const list = paymentContracts(s, today)
    assert.deepEqual(
      list.map((c) => [c.amount, c.next]),
      [[65000 * sign, '2027-01-19']],
    )
    sameRows(list[0].rows, rent)
  }
})
test('A series stays complete on every day while other payments arrive', () => {
  // No three of them are a month apart.
  const more = [
    ['2026-10-04', 3600],
    ['2026-11-22', 4100],
    ['2026-12-29', 2600],
    ['2027-01-15', 3100],
    ['2027-02-04', 5200],
    ['2027-02-18', 2000],
    ['2027-02-23', 1500],
  ]
  for (const sign of [1, -1]) {
    const rent = monthly(65000 * sign, '2027-02-19', 10)
    const all = [...rent, ...single(sign, more)]
    for (let at = today; at < '2027-03-01'; at = day(at, 1)) {
      const list = paymentContracts(personState(all.filter((r) => r.date <= at)), at)
      assert.equal(list.length, 1, at)
      sameRows(
        list[0].rows,
        rent.filter((r) => r.date <= at),
        at,
      )
    }
  }
})
test('Parallel series of one person are told apart', () => {
  const crossing = (days, amount, note) =>
    days.map((d, i) => payment('2026-' + String(i + 5).padStart(2, '0') + '-' + d, amount, note))
  const [one, two] = [
    ['03', '06', '03', '06', '03', '06', '03', '06'],
    ['06', '03', '06', '03', '06', '03', '06', '03'],
  ]
  const near = [
    ['07', '03', '03', '03', '03', '03', '03', '03'],
    ['05', '05', '05', '05', '05', '05', '05', '05'],
  ]
  for (const [name, series] of Object.entries({
    amount: [crossing(one, -65000), crossing(two, -48000)],
    purpose: [crossing(one, -65000, 'Miete'), crossing(two, -65000, 'Strom')],
    day: near.map((days) => crossing(days, -65000)),
    // One ended two months ago. What comes now belongs to the one that goes on.
    interval: [
      ['2026-04-12', '2026-05-12', '2026-06-12'],
      [
        '2026-04-15',
        '2026-05-15',
        '2026-06-15',
        '2026-07-14',
        '2026-08-13',
        '2026-09-13',
        '2026-10-13',
      ],
    ].map((dates) => dates.map((d) => payment(d, -65000))),
    // Another purpose with another amount begins something new.
    'new purpose': [
      monthly(-65000, '2026-08-03', 6, 'Miete'),
      monthly(-9000, '2026-12-03', 4, 'Strom'),
      monthly(-3000, '2026-12-14', 9),
    ],
  })) {
    const groups = [...contractGroups(personState(...series), today).values()]
    for (const rows of series)
      sameRows(
        groups.find((g) => g.includes(rows[1])),
        rows,
        name,
      )
  }
})
test('What happens to fit before a series does not begin it', () => {
  for (const sign of [1, -1]) {
    const around = [
      ['2026-11-22', 1100],
      ['2026-10-26', 900],
    ]
    const found = (amount, first, count = 8) => {
      const regular = monthly(amount * sign, '2026-12-19', count)
      const before = payment(month(regular.at(-1).date, -1), first * sign)
      const list = paymentContracts(personState(regular, before, single(sign, around)), today)
      assert.equal(list.length, 1)
      return list[0].rows.includes(before)
    }
    assert.equal(found(65000, 2300), false)
    assert.equal(found(4500, 40000), false)
    // A lower price at the beginning is another matter. Two payments alone are no series yet.
    assert.equal(found(6500, 5000), true)
    if (sign > 0) assert.equal(found(6500, 2300, 2), true)
  }
})
test('A price that falls by more than half and a late payment stay in the series', () => {
  const [now, before] = [monthly(-4000, '2026-12-03', 3), monthly(-10000, '2026-09-03', 5)]
  const late = payment('2026-07-19', -10000)
  const rows = [...now, ...before.filter((r) => r.date !== '2026-07-03'), late]
  const [c, more] = paymentContracts(personState(rows, single(-1, [['2026-11-20', 1500]])), today)
  assert.deepEqual([c.amount, more], [-4000, undefined])
  sameRows(c.rows, rows)
})
test('Varying payments become no contract because three dates happen to fit', () => {
  const s = personState(
    single(-1, [
      ['2026-12-10', 2000],
      ['2026-11-11', 9000],
      ['2026-10-10', 4100],
      ['2026-11-28', 3300],
      ['2026-09-21', 1200],
      ['2026-08-03', 5200],
      ['2026-06-15', 800],
      ['2026-05-26', 700],
    ]),
  )
  assert.deepEqual(paymentContracts(s, today), [])
})
// Two series with the same person. The first one has settings.
function twoSeries(sign, last = '2026-12-14', amount = 4500, count = 8) {
  const rent = monthly(65000 * sign, '2026-12-03')
  const second = monthly(amount * sign, last, count)
  const s = personState(rent, second)
  const { id } = paymentContracts(s, today).find((c) => c.rows.includes(rent.at(-1)))
  s.plans[id] = { title: 'Miete' }
  const found = () => paymentContracts(s, today).find((c) => c.id === id)?.rows
  return { s, rent, second, id, found }
}
const takeOut = (rows) => rows.forEach((r) => (r.contractId = 'none'))
const isIn = (r) => r.contractId !== 'none'
test('A series keeps its settings whatever is taken out', () => {
  for (const sign of [1, -1]) {
    for (const change of [
      ({ rent }) => takeOut(rent.slice(-1)),
      ({ rent }) => takeOut(rent.slice(-5)),
      ({ rent, id }) => (rent.at(-1).contractId = id),
      ({ second }) => second.forEach((r) => (r.transfer = true)),
      // Another payment on that day takes the first place.
      ({ s, rent }) => takeOut(rent.slice(-1)) || s.rows.push(payment('2026-05-03', 48000 * sign)),
    ]) {
      const x = twoSeries(sign)
      change(x)
      const rows = x.found()?.filter((r) => x.rent.includes(r))
      sameRows(rows, x.rent.filter(isIn), String(change))
    }
    // A rejected one does not come back either.
    for (const change of [
      ({ second }) => takeOut(second),
      ({ rent, second }) => takeOut([...second, rent.at(-1)]),
    ]) {
      const x = twoSeries(sign)
      delete x.s.plans[x.id]
      x.s.cycles[x.id] = 0
      change(x)
      assert.deepEqual(paymentContracts(x.s, today), [], String(change))
    }
  }
})
test('A series keeps its settings when it begins earlier or later than before', () => {
  for (const sign of [1, -1]) {
    const rent = monthly(65000 * sign, '2026-12-03', 4)
    const s = personState(
      rent,
      single(sign, [
        ['2026-08-05', 2300],
        ['2026-11-20', 1500],
      ]),
    )
    const ids = () => paymentContracts(s, today).map((c) => c.id)
    const id = (r) => cycleKey(r) + '|' + r.date + '|' + r.amount
    // Settings from a time when a payment that only happened to fit still began the series.
    s.plans[id(s.rows.at(-1))] = { title: 'Miete' }
    assert.deepEqual(ids(), [id(s.rows.at(-1))])
    s.plans = { [id(rent.at(-1))]: { title: 'Miete' } }
    s.rows.push(...monthly(50000 * sign, '2026-08-03', 6))
    assert.deepEqual(ids(), [id(rent.at(-1))])
  }
})
test('The settings of a series go to no other one', () => {
  for (const sign of [1, -1]) {
    // Equal amounts a few days apart, or on the same day but one of them began later.
    for (const [last, count] of [
      ['2026-12-06', 8],
      ['2026-12-03', 5],
    ]) {
      const x = twoSeries(sign, last, 65000, count)
      const other = paymentContracts(x.s, today).find((c) => c.id !== x.id)
      x.s.plans[other.id] = { title: 'Garage' }
      const sizes = Object.fromEntries(
        paymentContracts(x.s, today).map((c) => [c.id, c.rows.length]),
      )
      assert.deepEqual(sizes, { [x.id]: 8, [other.id]: count })
      if (count < 8) continue
      sameRows(x.found(), x.rent)
      // The one that is left keeps its own settings, with or without its first payment.
      takeOut(x.second)
      sameRows(x.found(), x.rent)
      x.second.forEach((r) => delete r.contractId)
      delete x.s.plans[other.id]
      takeOut(x.rent.slice(-1))
      sameRows(x.found(), x.rent.filter(isIn))
    }
    // Nothing of it is left. The other one is on the same day, has the same amount or began a
    // month after a rejected one.
    for (const [last, amount, count, rejected] of [
      ['2026-12-04', 4500, 4],
      ['2026-12-14', 65000, 4],
      ['2026-12-04', 4500, 7, true],
    ]) {
      const x = twoSeries(sign, last, amount, count)
      if (rejected) {
        delete x.s.plans[x.id]
        x.s.cycles[x.id] = 0
      }
      takeOut(x.rent)
      const list = paymentContracts(x.s, today)
      assert.deepEqual([list.length, list[0]?.id === x.id], [1, false])
    }
    // Single payments do not fill up a contract of which one payment is left.
    const pair = monthly(65000 * sign, '2026-12-03', 2)
    const s = personState(pair, single(sign, others))
    const id = cycleKey(pair[1]) + '|' + pair[1].date + '|' + pair[1].amount
    s.plans[id] = { title: 'Miete' }
    s.cycles[id] = 1
    takeOut(pair.slice(1))
    assert.deepEqual(
      (contractGroups(s, today).get(id) || []).filter((r) => r !== pair[0]),
      [],
    )
  }
})
test('Settings follow their payment when both series have one on that day of the month', () => {
  for (const sign of [1, -1]) {
    const dated = (days) => days.map((d, i) => payment(`2026-0${i + 4}-${d}`, 65000 * sign))
    const first = dated(['03', '03', '03', '05', '03', '03'])
    const second = dated(['06', '05', '06', '06', '06', '06'])
    const s = personState(first, second)
    const id = cycleKey(second[1]) + '|' + second[1].date + '|' + second[1].amount
    s.plans[id] = { title: 'Garage' }
    sameRows(contractGroups(s, '2026-09-20').get(id), second)
  }
})
test('Of several saved identifiers in one series the latest contract counts', () => {
  const rent = monthly(65000, '2026-12-03')
  const id = (i) => cycleKey(rent[i]) + '|' + rent[i].date + '|' + rent[i].amount
  const s = personState(rent)
  const found = () => paymentContracts(s, today).map((c) => [c.id, c.rows.length])
  s.cycles[id(2)] = 0
  assert.deepEqual(found(), [])
  s.plans[id(6)] = { title: 'Früher' }
  assert.deepEqual(found(), [[id(6), 8]])
  s.plans[id(4)] = { title: 'Später' }
  assert.deepEqual(found(), [[id(4), 8]])
  s.plans[cycleKey(rent[0])] = { title: 'Alle' }
  assert.deepEqual(found(), [[cycleKey(rent[0]), 8]])
})
test('A person with many series keeps them apart once one of them has settings', () => {
  const series = [3, 7, 11, 15, 19, 23, 27].map((d, i) =>
    monthly(-5000 * (i + 1), '2026-11-' + String(d).padStart(2, '0')),
  )
  const s = personState(...series)
  const all = () => contractGroups(s, today)
  assert.deepEqual([...all().keys()], [cycleKey(s.rows[0])])
  const rows = series[2]
  const id = cycleKey(rows[0]) + '|' + rows.at(-1).date + '|' + rows[0].amount
  s.plans[id] = { title: 'Garage' }
  sameRows(all().get(id), rows)
  assert.equal(all().size, 7)
})
