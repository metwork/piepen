import test from 'node:test'
import assert from 'node:assert/strict'
import {
  freeShare,
  counterpart,
  accountNumber,
  otherSide,
  setTransfer,
  pastPeriod,
  salaryStarts,
  dayGroups,
  payments,
  setPaymentExcluded,
  categoryInfo,
  contracts,
  forecast,
  category,
  month,
  cents,
  unnamed,
} from '../shared/engine.mjs'
const today = '2026-03-01'
const rows = [
  { date: '2026-01-31', name: 'Spotify', note: 'A', amount: -1299 },
  { date: '2026-02-28', name: 'Spotify', note: 'B', amount: -1299 },
  { date: '2026-03-01', name: 'REWE', note: 'C', amount: -3000 },
]
const s = { rows, tags: {}, cycles: {}, balance: 100000 }
test('Cent amounts', () => {
  assert.equal(cents('1.234,56 €'), 123456)
  assert.equal(cents('-€1,234,567.8'), -123456780)
  // Somebody is still typing.
  assert.equal(cents('45,'), 4500)
  for (const text of ['zwölf', ',', '4.567', '4,56,7']) assert.throws(() => cents(text), text)
})
test('Categories and custom rules', () => {
  assert.equal(category(rows[2], s), 'Lebensmittel')
  assert.equal(category(rows[2], { tags: { rewe: 'Haushalt' } }), 'Haushalt')
})
test('Month end and leap year', () => {
  assert.equal(month('2024-01-31', 1), '2024-02-29')
  assert.equal(contracts(s, today)[0].next, '2026-03-31')
})
test('The forecast counts contracts once', () => {
  const f = forecast(s, today, 30)
  assert.equal(f.daily, -100)
  assert.equal(f.points.at(-1).balance, 95701)
  assert.equal(contracts({ ...s, cycles: { 'spotify|-1': 0 } }, today).length, 0)
})
test('Quarterly and yearly payments', () => {
  for (const interval of [3, 12]) {
    const pair = [rows[1], { ...rows[1], date: month(rows[1].date, -interval) }]
    assert.equal(contracts({ ...s, rows: pair }, today)[0].interval, interval)
  }
})
import { review, special, labelNames } from '../shared/engine.mjs'
test('Card payments, salary and delivery services are told apart', () => {
  for (const [name, note, amount, expected] of [
    ['Uber *Eats', '', -900, 'Restaurants'],
    ['Lidl', 'Gehalt', 200000, 'Gehalt'],
    ['Mietwagen', '', -5000, 'Taxi & Sharing'],
  ]) {
    assert.equal(category({ name, note, amount }, s), expected)
  }
})
test('Two supermarket purchases are no contract', () => {
  const rows = ['2026-01-03', '2026-02-03'].map((date) => ({ date, name: 'REWE', amount: -6000 }))
  assert.equal(contracts({ ...s, rows }, today).length, 0)
  assert.equal(contracts({ ...s, rows, cycles: { 'rewe|-1': 1 } }, today).length, 1)
})
test('The review separates the historic forecast from actual payments', () => {
  const rows = ['2026-01-12', '2026-02-12', '2026-03-14'].map((date) => ({
    date,
    name: 'Spotify',
    amount: -1200,
    account: 'main',
  }))
  const data = { ...s, rows, accounts: [{ id: 'main', balance: s.balance }] }
  const base = review(data, '2026-03-31')
  assert.equal(base.comparison.hits, 1)
  assert.equal(base.comparison.estimate, s.balance)
  const extra = { date: '2026-03-28', name: 'Beispiel', amount: -900, account: 'main' }
  const result = review({ ...data, rows: [...rows, extra], balance: s.balance - 900 }, '2026-03-31')
  assert.equal(result.comparison.estimate, base.comparison.estimate)
  assert.deepEqual(result.open, [extra])
  assert.equal(review({ ...data, rows: [extra] }, '2026-03-31').comparison, null)
})

import {
  prepare,
  changeLabel,
  learn,
  parentOf,
  projected,
  coverage,
  irregular,
} from '../shared/engine.mjs'
test('Merchant rules apply retroactively and keep manual exceptions', () => {
  const state = prepare({
    ...s,
    tags: {},
    rows: [
      { name: 'Hetzner', amount: -100 },
      { name: 'Hetzner', amount: -200, cat: 'Haushalt' },
    ],
  })
  const [r, other] = state.rows
  assert.equal(category(r, state), 'Hosting & Server')
  changeLabel(state, '', 'Hobby', { parent: '' })
  changeLabel(state, '', 'Server', { parent: 'Hobby' })
  learn(state, r, 'Server')
  changeLabel(state, 'Server', 'Cloud', { parent: 'Hobby' })
  assert.equal(parentOf(state, category(r, state)), 'Hobby')
  assert.equal(category(r, state), 'Cloud')
  assert.equal(category(other, state), 'Haushalt')
})
test('A variable series and a cent increase stay independent of the planned amount', () => {
  const state = prepare({
    ...s,
    rows: [-300, -800, -801].map((amount, i) => ({
      name: 'Testdienst',
      date: month('2025-12-10', i),
      amount,
    })),
  })
  const [c] = contracts(state, today)
  assert.ok(c.variable)
  state.plans[c.id] = { amount: 1200, dom: 15 }
  const [plan] = contracts(state, today)
  assert.equal(plan.increase, 1)
  assert.equal(plan.rows[0].amount, -801)
  assert.equal(plan.next, '2026-03-15')
  assert.equal(forecast(state, today, 15).points.at(-1).balance, 98800)
  state.rows[2].date = '2026-02-20'
  assert.equal(contracts(state, today).length, 0)
  assert.equal(irregular(state, today, []).length, 1)
})
test('Account coverage and possible transfers are evaluated separately', () => {
  const accounts = [
    { id: 'a', balance: 10, kind: 'Tagesgeld' },
    { id: 'b', balance: 500, kind: 'Kreditkarte' },
  ]
  const state = prepare({
    ...s,
    accounts,
    rows: [
      { account: 'a', amount: -20, date: today, name: 'X' },
      { account: 'b', amount: 20, date: today, name: unnamed },
    ],
  })
  assert.deepEqual(
    accounts.map((a) => a.kind),
    ['Sparkonto', 'Girokonto'],
  )
  assert.equal(state.possible.length, 1)
  assert.equal(JSON.parse(JSON.stringify(state)).possible, undefined)
  const a = projected(state, 'a')
  assert.equal(coverage(a.balance, forecast(a, today, 1).points).first.balance, -10)
  assert.equal(coverage(state.balance, forecast(state, today, 1).points).first, undefined)
  for (const r of state.rows) r.cat = 'Umbuchung'
  prepare(state)
  assert.equal(state.possible.length, 0)
  assert.equal(forecast(state, today, 1).points[0].balance, state.balance)
})

import { captureForecast, accuracy, day, sum } from '../shared/engine.mjs'
test('Fixed costs drop on their due date, also at month end and with reversals', () => {
  const state = prepare({
    ...s,
    cycles: { 'miete|-1': 1, 'gehalt|1': 1 },
    rows: [
      { date: '2026-01-31', name: 'Miete', amount: -60000 },
      { date: '2026-02-28', name: 'Miete', amount: -60000 },
      { date: '2026-02-28', name: 'Gehalt', amount: 90000 },
      { date: today, name: 'REWE', amount: -700 },
    ],
  })
  const { points } = forecast(state, today, 60, 'fixed')
  assert.equal(points[25].balance, s.balance)
  assert.equal(points[26].events[0].salary, true)
  assert.equal(points[28].balance, s.balance + 90000)
  assert.equal(points[29].balance, s.balance + 30000)
  assert.equal(points[29].events[0].date, '2026-03-31')
  assert.equal(points[59].events[0].date, '2026-04-30')
  assert.equal(points[59].balance, s.balance + 60000)
  assert.ok(points.every((p) => !p.estimates.length && p.high === p.low))
})
test('Shopping rhythm, scenarios and end-of-day balances agree', () => {
  for (const period of [7, 14]) {
    const state = prepare({
      ...s,
      rows: Array.from({ length: 6 }, (_, i) => ({
        date: day(today, -i * period),
        amount: -700,
        name: 'REWE',
      })),
    })
    const base = forecast(state, today, 30),
      safe = forecast(state, today, 30, 'safe')
    assert.deepEqual(
      base.points.filter((p) => p.variable).map((p) => p.date),
      Array.from({ length: Math.floor(30 / period) }, (_, i) => day(today, (i + 1) * period)),
    )
    let balance = s.balance
    for (const [i, p] of base.points.entries()) {
      balance += sum(p.events) + sum(p.estimates)
      assert.equal(p.balance, balance)
      assert.equal(p.low, safe.points[i].balance)
      assert.ok(p.low <= p.balance && p.balance <= p.high)
    }
  }
})
test('Weekdays and new behaviour affect the estimate', () => {
  const model = (reverse) =>
    prepare({
      ...s,
      rows: [0, 7, 21, 28, 42, 49, 63, 70, 84].map((age, i) => ({
        name: 'REWE',
        date: day(today, -age),
        amount: i < 4 !== reverse ? -2000 : -200,
      })),
    })
  const f = forecast(model(false), today, 7)
  assert.ok(f.points[6].variable < f.points[0].variable)
  assert.ok(f.daily < forecast(model(true), today, 7).daily)
})
test('The archive compares real past estimates and drops changed account groups', () => {
  const state = prepare({ ...s, rows: [] })
  captureForecast(state, today)
  captureForecast(state, today)
  assert.equal(state.archive.length, 1)
  state.balance += 700
  assert.deepEqual(accuracy(state, day(today, 30)), [{ n: 30, estimate: s.balance, error: 700 }])
  state.accounts.push({ id: 'extra', balance: 700 })
  assert.deepEqual(accuracy(state, day(today, 30)), [])
})
test('Repeated deviations correct categories and dates while manual settings stay', () => {
  const state = prepare({
    ...s,
    rows: Array.from({ length: 60 }, (_, i) => ({
      date: day(today, -i),
      name: 'REWE',
      amount: -100,
    })).concat(['2026-01-12', '2026-02-12'].map((date) => ({ date, name: 'Abo', amount: -200 }))),
  })
  const base = forecast(state, today, 1).daily
  state.archive = Array.from({ length: 60 }, (_, i) => {
    const date = day(today, i - 60)
    return {
      date,
      ids: '["main"]',
      costs: { Lebensmittel: 60 },
      due: date.endsWith('-09') ? ['abo|-1'] : [],
    }
  })
  assert.ok(forecast(state, today, 1).daily < base)
  assert.equal(contracts(state, today)[0].next, '2026-03-12')
  state.rows.push({ name: 'Abo', amount: -200, date: '2026-03-14', account: 'main' })
  assert.equal(contracts(state, '2026-03-15')[0].next, '2026-04-12')
  state.plans['abo|-1'] = { dom: 11 }
  assert.equal(contracts(state, '2026-03-15')[0].next, '2026-04-11')
})

test('A new category is not compared with the days before its first estimate', () => {
  const rows = Array.from({ length: 60 }, (_, i) => ({
    date: day(today, -i),
    name: 'REWE',
    amount: -100,
  }))
  const daily = (known) => {
    const archive = Array.from({ length: 60 }, (_, i) => ({
      date: day(today, -60 + i),
      ids: '["main"]',
      costs: i >= 60 - known ? { Lebensmittel: 60 } : { 'Essen & Trinken': 60 },
      due: [],
    }))
    return forecast(prepare({ ...s, rows, archive }), today, 1).daily
  }
  assert.equal(daily(10), daily(0))
  assert.ok(daily(30) < daily(0))
})

test('Salary deposits shape the spending profile of the following week', () => {
  const rows = ['2025-12-03', '2026-01-03', '2026-02-03'].flatMap((date) => [
    { name: 'Gehalt', amount: 250000, date },
    ...[1, 2, 4, 6].map((i) => ({
      name: 'Markt ' + date + i,
      cat: 'Lebensmittel',
      amount: -2000,
      date: day(date, i),
    })),
  ])
  const state = prepare({ ...s, rows })
  const f = forecast(state, today, 20)
  assert.equal(f.points[1].events[0].salary, true)
  assert.ok(f.points[2].variable < f.points[9].variable)
  const predicted = forecast(state, today, 20, 'fixed')
  assert.equal(predicted.points[2].variable, 0)
})

import { setContract, available, cycleKey } from '../shared/engine.mjs'
const planState = () =>
  prepare({
    accounts: [
      { id: 'one', balance: 100000 },
      { id: 'two', balance: 2000 },
    ],
    rows: [],
    tags: {},
    cycles: {},
  })
const manualBill = {
  name: 'Dienst',
  account: 'one',
  amount: -1000,
  interval: 1,
  start: '2026-03-31',
  title: 'Mein Abo',
  cat: 'Freizeit',
}
test('Available income until the month start or payday, without the payment on that day', () => {
  const state = planState()
  setContract(state, null, manualBill)
  assert.equal(available(state, today), null)
  state.availableUntil = 'month'
  setContract(state, null, { ...manualBill, name: 'Miete', start: '2026-04-01' })
  assert.equal(available(state, today).free, -1000)
  assert.equal(available(state, '2026-03-31').free, -1000)
  assert.equal(available(state, '2026-12-31').date, '2027-01-01')
  setContract(state, null, {
    ...manualBill,
    name: 'Firma',
    amount: 250000,
    cat: 'Gehalt',
    start: '2026-03-15',
  })
  state.availableUntil = 'salary'
  assert.equal(available(state, today), null)
  state.rows.push({ name: 'Firma', account: 'one', date: '2026-03-15', amount: 250000 })
  const v = available(state, '2026-03-15')
  assert.equal(v.start, '2026-03-15')
  assert.equal(v.date, '2026-04-15')
  assert.equal(v.free, 250000 - 1000 - 1000)
})
test('Manual contracts stay plans, run across month ends and can be edited', () => {
  const state = planState()
  const id = setContract(state, null, manualBill)
  assert.equal(contracts(state, '2026-04-01')[0].next, '2026-04-30')
  assert.equal(contracts(state, '2026-04-30')[0].next, '2026-05-31')
  assert.equal(forecast(projected(state, 'two'), today, 60).points.at(-1).balance, 2000)
  assert.throws(() => setContract(state, null, manualBill))
  assert.throws(() => setContract(state, id, { ...manualBill, start: '2026-02-31' }))
  setContract(state, id, { ...manualBill, account: 'two', amount: -1300, interval: 3 })
  assert.equal(contracts(state, today).length, 1)
  assert.equal(forecast(projected(state, 'two'), today, 60).points.at(-1).balance, 700)
  assert.equal(state.rows.length, 0)
  assert.equal(state.balance, 102000)
})
test('A real debit and a manual plan with the same partner are merged', () => {
  const state = planState()
  setContract(state, null, manualBill)
  state.rows.push({ name: 'DIENST', account: 'one', date: '2026-03-30', amount: -1050 })
  const f = forecast(state, '2026-03-30', 31)
  assert.equal(f.points[0].events.length, 0)
  assert.equal(f.points.at(-1).events[0].name, 'Mein Abo')
  assert.equal(f.points.at(-1).balance, 101000)
  assert.equal(state.rows[0].amount, -1050)
})
test('Display name and contract category leave the original transactions unchanged', () => {
  const state = planState()
  state.rows = ['2026-01-10', '2026-02-10'].map((date) => ({
    date,
    name: 'Firma',
    amount: 200000,
    account: 'one',
  }))
  const id = cycleKey(state.rows[0])
  state.plans[id] = { title: 'Lohn', cat: 'Gehalt', dom: 12, amount: 220000 }
  const [c] = contracts(state, today)
  assert.equal(c.name, 'Lohn')
  assert.equal(c.amount, 220000)
  assert.equal(available(state, today).date, '2026-03-12')
  assert.equal(state.rows[0].name, 'Firma')
  assert.equal(state.rows[0].amount, 200000)
})

import { expectedIncome, monthlyGroups } from '../shared/engine.mjs'
test('Monthly details separate contract spending, income and transfers', () => {
  const rows = [100, -40, -20, -10, 10].map((amount, i) => ({
    date: '2026-03-01',
    amount,
    transfer: i >= 3,
  }))
  const groups = monthlyGroups(
    [...rows, { date: '2026-02-28', amount: -80 }],
    [{ rows: [rows[1]] }],
    '2026-03-01',
    '2026-03-31',
  )
  assert.deepEqual(groups.map(sum), [100, -40, -20, 0])
  assert.equal(groups[3].length, 2)
})

test('A month change without carry-over, an internal transfer and a future payment', () => {
  const state = planState()
  state.availableUntil = 'month'
  state.rows = [
    { name: 'Alt', date: '2025-12-31', amount: 500000 },
    { name: 'Eingang', date: '2026-01-01', amount: 90000 },
    { name: 'Einkauf', date: '2026-01-31', amount: -10000 },
    { name: 'Transfer', date: '2026-01-29', amount: -6000, transfer: true },
    { name: 'Neu', date: '2026-02-01', amount: 200000 },
  ]
  const v = available(state, '2026-01-31')
  assert.equal(v.start, '2026-01-01')
  assert.equal(v.income, 90000)
  assert.equal(v.spent, 10000)
  assert.equal(v.free, 80000)
  state.balance = 9999999
  assert.equal(available(state, '2026-01-31').free, 80000)
  assert.equal(available(state, '2026-02-01').income, 200000)
})
test('The salary period follows the actual deposit, also when it is late', () => {
  const state = planState()
  const pay = (date) => ({ date, name: 'Gehalt', amount: 200000, account: 'one' })
  state.rows = [
    pay('2026-01-25'),
    pay('2026-02-25'),
    { date: '2026-02-24', name: 'Davor', amount: 2000 },
    { date: '2026-02-25', name: 'Miete', amount: -50000 },
    { date: '2026-03-02', name: 'Erstattung', amount: 3000 },
  ]
  const v = available(state, '2026-03-24')
  assert.equal(v.date, '2026-03-25')
  assert.equal(v.free, 153000)
  assert.equal(available(state, '2026-03-25').days, 0)
  state.rows.push(pay('2026-03-26'))
  const next = available(state, '2026-03-26')
  assert.equal(next.start, '2026-03-26')
  assert.equal(next.income, 200000)
  assert.equal(next.spent, 0)
})

test('Switching to month end counts only income of the chosen period', () => {
  const state = planState()
  state.rows = [
    { name: 'Gehalt', amount: 250000, date: '2026-03-26' },
    { name: 'Bonus', amount: 10000, date: '2026-03-02' },
    { name: 'Gehalt', amount: 250000, date: '2026-02-26' },
  ]
  const pay = available(state, '2026-03-31')
  assert.equal(pay.start, '2026-03-26')
  assert.equal(pay.date, '2026-04-26')
  assert.equal(pay.free, 250000)
  state.availableUntil = 'month'
  const calendar = available(state, '2026-03-31')
  assert.equal(calendar.start, '2026-03-01')
  assert.equal(calendar.date, '2026-04-01')
  assert.equal(calendar.free, 260000)
})

test('Everyday categories from partner and purpose, with umlauts and their spellings', () => {
  const state = planState()
  for (const [expected, parent, words] of [
    [
      'Restaurants',
      'Essen & Trinken',
      ['Imbiss', 'Asia-Imbiss am Bahnhof', 'Döner', 'DOENER', 'Gaststaette', 'Pizzeria'],
    ],
    [
      'Lebensmittel',
      'Essen & Trinken',
      ['Baeckerei', 'BÄCKEREI', 'BAECKER', 'Ba\u0308ckerei am Bahnhof', 'Backstube', 'Konditorei'],
    ],
    [
      'Friseur',
      'Lifestyle',
      [
        'Friseure',
        'FRISEURSALON',
        'Frisör',
        'Frisoer',
        'Frisierstube',
        'Barber Shop',
        'Haarstudio',
        'Haarmoden',
        'HAIRLICH',
        'Coiffeur',
      ],
    ],
    ['Drogerie', '', ['Drogerie', 'Friseurbedarf', 'Kosmetikstudio', 'Nagelstudio']],
  ]) {
    assert.equal(parentOf(state, expected), parent)
    for (const word of words) {
      assert.equal(category({ name: word, amount: -1200 }, state), expected, word)
      assert.equal(
        category(
          { name: 'Kartenzahlung', note: 'POS / ' + word + ' / Berlin', amount: -1200 },
          state,
        ),
        expected,
        word,
      )
    }
  }
  assert.equal(
    category({ name: 'Fahrdienst', note: 'Baeckerstrasse 5', amount: -50 }, state),
    'Sonstiges',
  )
  assert.equal(category({ name: 'Hamburger Hochbahn', amount: -50 }, state), 'Bus & Bahn')
})
test('Personal rules and transfers take precedence over the new keywords', () => {
  const state = planState(),
    r = { name: 'Imbiss', note: 'Baeckerei', amount: -500 }
  learn(state, r, 'Freizeit')
  assert.equal(category(r, state), 'Freizeit')
  assert.equal(category({ ...r, cat: 'Shopping' }, state), 'Shopping')
  assert.equal(category({ ...r, transfer: true }, state), 'Umbuchung')
  assert.equal(category({ name: 'Lieferando', note: 'Imbiss', amount: -500 }, state), 'Restaurants')
})

test('A contract end is inclusive, keeps the history and can be removed', () => {
  const state = planState()
  state.availableUntil = 'month'
  const id = setContract(state, null, { ...manualBill, end: '2026-04-30' })
  assert.deepEqual(
    forecast(state, today, 120).points.flatMap((p) => p.events.map((e) => e.date)),
    ['2026-03-31', '2026-04-30'],
  )
  assert.equal(available(state, '2026-04-30').fixed, 1000)
  assert.equal(available(state, '2026-05-01').fixed, 0)
  assert.equal(contracts(state, '2026-05-01').length, 0)
  assert.equal(contracts(state, '2026-05-01', { includeEnded: true })[0].end, '2026-04-30')
  assert.throws(() => setContract(state, id, { ...manualBill, end: '2026-02-31' }))
  setContract(state, id, manualBill)
  assert.equal(contracts(state, '2026-05-01')[0].next, '2026-05-31')
})
test('An ended detected series becomes neither everyday spending nor a new suggestion', () => {
  const state = planState()
  state.rows = ['2025-12-10', '2026-01-10', '2026-02-10'].map((date) => ({
    date,
    name: 'Streaming',
    account: 'one',
    amount: -1000,
  }))
  const id = contracts(state, today)[0].id
  state.plans[id] = { end: '2026-02-28' }
  state.cycles[id] = 1
  assert.equal(forecast(state, today, 90).points.at(-1).balance, state.balance)
  assert.equal(irregular(state, today, []).length, 0)
  assert.equal(contracts(state, today, { includeEnded: true })[0].rows.length, 3)
})
test('Available income counts pending credits and debits exactly once', () => {
  const state = planState()
  state.availableUntil = 'month'
  setContract(state, null, { ...manualBill, start: today })
  setContract(state, null, { ...manualBill, name: 'Mieter', start: '2026-03-20', amount: 45000 })
  setContract(state, null, { ...manualBill, name: 'Alt', end: '2026-03-30' })
  setContract(state, null, {
    ...manualBill,
    name: 'Neuer Monat',
    start: '2026-04-01',
    amount: 25000,
  })
  const v = available(state, today)
  assert.equal(v.incoming, 45000)
  assert.equal(v.fixed, 1000)
  assert.equal(v.free, 44000)
  assert.deepEqual(
    v.expected.map((r) => r.date),
    [today, '2026-03-20'],
  )
  state.rows.push({ name: 'Dienst', date: today, amount: -1000, account: 'one' })
  const posted = available(state, today)
  assert.equal(posted.fixed, 0)
  assert.equal(posted.spent, 1000)
  assert.equal(posted.free, 44000)
})
test('Between salaries only the extra credit before payday counts', () => {
  const state = planState()
  state.rows = ['2026-01-25', '2026-02-25'].map((date) => ({
    date,
    name: 'Gehalt',
    amount: 250000,
    account: 'one',
  }))
  setContract(state, null, { ...manualBill, name: 'Zusatz', amount: 45000, start: '2026-03-24' })
  const v = available(state, today)
  assert.equal(v.date, '2026-03-25')
  assert.equal(v.incoming, 45000)
  assert.equal(v.free, 295000)
})

test('Normalize merchant names and payment references before matching business types', () => {
  const state = planState()
  for (const name of [
    'Getraenkemark',
    'Backerei',
    'GETRAENKEMARKT',
    'Getränkemarkt',
    'Getränke-Markt',
    'Getranke Markt',
    'Getränkemärkte',
    'Getraenkehandel',
    'Getraenke Mark',
    'Stadtbackerei',
    'Backerei am Bahnhof',
    'Baeckerei',
    'Bäckerei',
  ]) {
    for (const r of [{ name }, { name: 'Kartenzahlung', note: 'POS / ' + name + ' 1042' }]) {
      assert.equal(category({ ...r, amount: -1200 }, state), 'Lebensmittel', name)
    }
  }
  assert.equal(categoryInfo({ name: 'Getraenkemark', amount: -100 }, state).term, 'Getränkemarkt')
  assert.equal(categoryInfo({ name: 'Backerei', amount: -100 }, state).term, 'Bäckerei')
})
test('Allow a single deletion, insertion, substitution or transposition in longer words', () => {
  for (const [name, expected] of [
    ['Apothke', 'Apotheke'],
    ['Apottheke', 'Apotheke'],
    ['Apothxke', 'Apotheke'],
    ['Apohtheke', 'Apotheke'],
    ['Restuarant', 'Restaurants'],
    ['Tankstlle', 'Tanken & Laden'],
    ['Bucherei', 'Bücher & Zeitungen'],
  ]) {
    assert.equal(category({ name, amount: -100 }, s), expected, name)
  }
})
test('Skip short, ambiguous and unrelated matches and keep exact rules', () => {
  for (const name of [
    'Becker',
    'Druckerei',
    'Backereiweg 7',
    'Baeckerstrasse 5',
    'Backerei Straße 9',
    'Getraenkemark Apothke',
    'Markt',
    'Bachereiweg',
    'Apohke',
  ]) {
    assert.equal(category({ name, amount: -500 }, s), 'Sonstiges', name)
  }
  assert.equal(category({ name: 'Getraenkemark', amount: 500 }, s), 'Einnahmen')
  assert.equal(category({ name: 'Lieferando', note: 'Backerei', amount: -100 }, s), 'Restaurants')
  assert.equal(category({ name: 'Gehalt', note: 'Backerei', amount: 100 }, s), 'Gehalt')
})
test('Learned and manual categories override cached text matches immediately', () => {
  const state = planState(),
    r = { name: 'Kartenzahlung', note: 'Backerei', amount: -500 }
  assert.equal(category(r, state), 'Lebensmittel')
  r.note = 'Apohtheke'
  assert.equal(category(r, state), 'Apotheke')
  learn(state, r, 'Freizeit')
  assert.equal(category(r, state), 'Freizeit')
  r.cat = 'Haushalt'
  assert.equal(category(r, state), 'Haushalt')
  r.transfer = true
  assert.equal(category(r, state), 'Umbuchung')
})
test('Transactions by day with complete daily totals', () => {
  const list = [
    { date: '2026-03-02', amount: -500 },
    { date: '2026-03-01', amount: -300 },
    { date: '2026-03-01', amount: 1000 },
    { date: '2026-03-01', amount: -9000, transfer: true },
    { date: '2026-02-28', amount: -700, transfer: true },
  ]
  const all = dayGroups(list)
  assert.deepEqual(
    all.groups.map((g) => [g.date, g.rows.length, g.total]),
    [
      ['2026-03-02', 1, -500],
      ['2026-03-01', 3, 700],
      ['2026-02-28', 1, null],
    ],
  )
  assert.equal(all.remaining, 0)
  const part = dayGroups(list, 2)
  assert.equal(part.groups.at(-1).total, 700)
  assert.equal(part.remaining, 1)
  assert.deepEqual(dayGroups([]), { groups: [], remaining: 0 })
})

test('Expected income lists only outstanding income until the end of the month', () => {
  const state = planState()
  const row = (name, amount, date) => ({ name, amount, date, account: 'one' })
  for (const m of ['01', '02', '03'])
    state.rows.push(
      row('Gehalt Muster', 300000, `2026-${m}-28`),
      row('Kindergeld', 25000, `2026-${m}-05`),
      row('Miete', -80000, `2026-${m}-28`),
    )
  state.rows.push(row('Kindergeld', 25000, '2026-04-05'))
  const names = (today, end) =>
    expectedIncome(
      contracts(state, today, { includeEnded: true, includeToday: true }),
      today,
      end,
    ).map((c) => [c.name, c.next])
  assert.deepEqual(names('2026-04-20', '2026-04-30'), [['Gehalt Muster', '2026-04-28']])
  assert.deepEqual(names('2026-04-28', '2026-04-30'), [['Gehalt Muster', '2026-04-28']])
  assert.deepEqual(names('2026-04-20', '2026-03-31'), [])
  state.rows.push(row('Gehalt Muster', 300000, '2026-04-27'))
  assert.deepEqual(names('2026-04-28', '2026-04-30'), [])
})

test('Late debits and credits stay in all views and settle exactly once', () => {
  for (const manual of [true, false]) {
    const state = planState()
    state.availableUntil = 'month'
    const row = (name, date, amount) => ({ name, date, amount, account: 'one' })
    state.rows = [row('Bonus', '2026-03-01', 200000), row('Markt', '2026-03-05', -3000)]
    for (const [name, amount] of [
      ['Strom', -10000],
      ['Mieter', 40000],
    ]) {
      if (manual)
        setContract(state, null, { ...manualBill, name, title: name, start: '2026-01-20', amount })
      else for (const m of ['01', '02']) state.rows.push(row(name, '2026-' + m + '-20', amount))
    }
    for (const date of ['2026-03-19', '2026-03-20', '2026-03-21', '2026-03-29']) {
      const v = available(state, date)
      assert.equal(v.free, 227000)
      assert.equal(v.fixed, 10000)
      assert.equal(v.incoming, 40000)
      assert.equal(v.expected.length, 2)
      assert.equal(
        v.expected.every((e) => e.overdue),
        date > '2026-03-20',
      )
      const calendar = payments(state, date, '2026-03-31')
      assert.deepEqual(v.expected, calendar)
      const points = forecast(state, date, 2, 'fixed').points
      assert.equal(points[0].balance, state.balance + 30000)
      assert.deepEqual(
        points.flatMap((p) => p.events),
        calendar,
      )
    }
    state.rows.push(row('Strom', '2026-03-29', -10000), row('Mieter', '2026-03-30', 40000))
    const settled = available(state, '2026-03-30')
    assert.equal(settled.expected.length, 0)
    assert.equal(settled.free, 227000)
    assert.equal(settled.booked.length, 4)
  }
})
test('Skipping a single payment is reversible and does not change posted rows or later dates', () => {
  const state = planState()
  state.availableUntil = 'month'
  setContract(state, null, { ...manualBill, start: '2026-01-10' })
  const date = '2026-03-20'
  const event = available(state, date).expected[0]
  setPaymentExcluded(state, event, true)
  const after = JSON.parse(JSON.stringify(state))
  assert.equal(available(after, date).free, 0)
  assert.equal(available(after, date).excluded.length, 1)
  assert.deepEqual(
    forecast(after, date, 30, 'fixed').points.flatMap((p) => p.events.map((e) => e.date)),
    ['2026-04-10'],
  )
  assert.equal(available(after, '2026-04-01').free, -1000)
  setPaymentExcluded(after, event, false)
  assert.equal(available(after, date).free, -1000)
  after.rows.push({ name: 'Dienst', date: '2026-03-17', amount: -1000, account: 'one' })
  setPaymentExcluded(after, event, true)
  assert.equal(available(after, date).free, -1000)
  assert.equal(available(after, date).excluded.length, 0)
})
test('Pay periods retain earlier unpaid dates across month boundaries but exclude payday', () => {
  const state = planState()
  state.availableUntil = 'salary'
  state.rows = ['2026-01-25', '2026-02-25'].map((date) => ({
    date,
    name: 'Gehalt',
    amount: 200000,
    account: 'one',
  }))
  setContract(state, null, { ...manualBill, start: '2026-02-28' })
  setContract(state, null, { ...manualBill, start: '2026-03-25', name: 'Next' })
  const v = available(state, '2026-03-15')
  assert.deepEqual(
    v.expected.map((e) => e.date),
    ['2026-02-28'],
  )
  assert.equal(v.free, 199000)
  assert.equal(available(state, '2026-03-25').free, 199000)
  state.rows.push({ date: '2026-03-26', name: 'Gehalt', amount: 200000, account: 'one' })
  // The March deposit moved payday to the 26th. The April 25 debit now fits.
  const next = available(state, '2026-03-26')
  assert.equal(next.date, '2026-04-26')
  assert.deepEqual(
    next.expected.map((e) => e.date),
    ['2026-03-28', '2026-04-25'],
  )
})
test('Posted everyday spending counts once without deducting forecast estimates', () => {
  const state = planState()
  state.availableUntil = 'month'
  state.rows = [{ name: 'Markt', amount: -2500, date: '2026-03-01', account: 'one' }]
  assert.ok(forecast(state, today, 20).daily < 0)
  assert.equal(available(state, today).free, -2500)
  setContract(state, null, { ...manualBill, start: '2026-03-08', end: '2026-03-12' })
  assert.equal(available(state, '2026-03-13').expected.length, 0)
})

test('Every specially treated category is a built-in category', () => {
  const s = prepare({ accounts: [{ id: 'a', balance: 0 }], rows: [], tags: {}, cycles: {} })
  for (const name of Object.values(special)) assert.ok(labelNames(s).includes(name), name)
})

test('The grouping cache lasts one pass and hands out separate lists', async () => {
  const { withGroupCache, contractGroups, contracts } = await import('../shared/engine.mjs')
  const today = '2026-12-20'
  const rows = [0, 1, 2].map((n) => ({
    account: 'a',
    name: 'Netflix',
    amount: -1299,
    date: month(today, -n, 5),
  }))
  const s = prepare({ accounts: [{ id: 'a', balance: 0 }], rows, tags: {}, cycles: {} })
  withGroupCache(() => {
    const first = contractGroups(s, today)
    const second = contractGroups(s, today)
    const [id] = first.keys()
    assert.notEqual(first.get(id), second.get(id))
    first.get(id).length = 0
    assert.equal(second.get(id).length, 3)
    assert.deepEqual(
      contracts(s, today),
      withGroupCache(() => contracts(s, today)),
    )
  })
  s.rows.push({ account: 'a', name: 'Netflix', amount: -1299, date: month(today, -3, 5) })
  prepare(s)
  assert.equal([...contractGroups(s, today).values()][0].length, 4)
})

test('The available bar shows the share of everyday spending money that is left', () => {
  const s = prepare({
    accounts: [{ id: 'a', name: 'Giro', balance: 0 }],
    tags: {},
    cycles: {},
    rows: [
      { account: 'a', date: '2026-12-01', name: 'Arbeitgeber', amount: 300000 },
      { account: 'a', date: '2026-12-02', name: 'Vermieter', amount: -120000 },
      { account: 'a', date: '2026-12-03', name: 'Depot', cat: 'Sparen', amount: -40000 },
      { account: 'a', date: '2026-12-05', name: 'Café', amount: -84000 },
    ],
  })
  const [, rent, saving, coffee] = s.rows
  const v = { free: 56000, booked: s.rows, expected: [], excluded: [] }
  // 560 € are left of the 1,400 € after contracts and savings.
  assert.equal(Math.round(100 * freeShare(s, [{ rows: [rent] }], v)), 40)
  assert.ok(saving && coffee)
  assert.equal(freeShare(s, [], { ...v, free: -5000 }), 0)
})

test('Past statistics periods run from one salary to the next', () => {
  const starts = ['2026-07-31', '2026-08-31', '2026-09-30', '2026-10-30', '2026-11-30']
  assert.deepEqual(pastPeriod(starts, '2026-12-22', -1), { start: '2026-10-30', end: '2026-11-29' })
  assert.deepEqual(pastPeriod(starts, '2026-12-22', -4), { start: '2026-07-31', end: '2026-08-30' })
  // Before the first known salary the periods go back monthly on the same day.
  assert.deepEqual(pastPeriod(starts, '2026-12-22', -5), { start: '2026-06-30', end: '2026-07-30' })
  assert.deepEqual(pastPeriod(starts, '2026-12-22', -6), { start: '2026-05-31', end: '2026-06-29' })
  assert.deepEqual(pastPeriod(null, '2026-12-22', -1), { start: '2026-11-01', end: '2026-11-30' })
})

test('Salary deposits a few days apart start one statistics period', () => {
  const state = prepare({
    accounts: [{ id: 'a', name: 'Giro', balance: 0 }],
    tags: {},
    cycles: {},
    rows: ['2026-08-31', '2026-09-30', '2026-10-02', '2026-10-30', '2026-11-30'].map((date) => ({
      account: 'a',
      date,
      name: 'Arbeitgeber',
      cat: 'Gehalt',
      amount: 300000,
    })),
  })
  assert.deepEqual(salaryStarts(state, '2026-12-22'), [
    '2026-08-31',
    '2026-09-30',
    '2026-10-30',
    '2026-11-30',
  ])
  state.availableUntil = 'month'
  assert.equal(salaryStarts(state, '2026-12-22'), null)
})

test('The counter booking of a transfer is the mirrored amount on another account', () => {
  const state = prepare({
    accounts: [
      { id: 'a', name: 'Giro', balance: 0 },
      { id: 'b', name: 'Tagesgeld', balance: 0 },
    ],
    tags: {},
    cycles: {},
    rows: [
      { account: 'a', date: '2026-05-17', name: 'Ich', amount: 123450 },
      { account: 'b', date: '2026-05-23', name: 'Ich', amount: -123450 },
      { account: 'b', date: '2026-05-14', name: 'Ich', amount: -123450 },
      { account: 'b', date: '2026-05-15', name: 'Ich', amount: -123450 },
      { account: 'a', date: '2026-05-16', name: 'Ich', amount: -123450 },
      { account: 'b', date: '2026-05-17', name: 'Café', amount: -425 },
    ],
  })
  const [income, late, further, match, same, coffee] = state.rows
  assert.equal(counterpart(state, income), match)
  assert.equal(counterpart(state, match), income)
  assert.ok(late && further && same)
  assert.equal(counterpart(state, coffee), undefined)
})

test('The two sides of a transfer know each other', () => {
  const row = (account, day, amount, extra) => ({
    account,
    date: '2026-05-' + day,
    name: 'Umbuchung',
    amount,
    ...extra,
  })
  const state = prepare({
    accounts: ['a', 'b', 'c'].map((id) => ({ id, name: id, balance: 0 })),
    tags: {},
    rows: [
      row('b', '13', 5000),
      row('a', '12', -5000),
      row('b', '11', 5000),
      row('a', '10', -5000),
      row('c', '12', -5000, { name: 'Lena Muster', cat: 'Umbuchung' }),
    ],
  })
  const [in2, out2, in1, out1, elsewhere] = state.rows
  // The same amount twice within four days, so the closest booking would not always be the right one.
  for (const [r, p] of [
    [out1, in1],
    [out2, in2],
  ])
    assert.deepEqual([counterpart(state, r), counterpart(state, p)], [p, r])
  // A transfer to an account outside does not borrow the other side of another one.
  assert.equal(elsewhere.transfer, true)
  assert.equal(counterpart(state, elsewhere), undefined)
  assert.equal(otherSide(state, elsewhere).account, '')
  assert.ok(!JSON.stringify(state).includes('mirrors'))
})

test('A settled transfer stays as it is, whatever fits together', () => {
  const sides = (name, change) => {
    const state = prepare({
      accounts: ['a', 'b'].map((id) => ({ id, name: id, balance: 0 })),
      tags: {},
      rows: [
        { account: 'a', date: '2026-05-12', name, amount: -5000, contractId: 'x' },
        { account: 'b', date: '2026-05-11', name: 'Lena Muster', amount: 5000 },
      ],
    })
    change(...state.rows)
    prepare(state)
    const [r, p] = state.rows
    const found = [counterpart(state, r) === p, counterpart(state, p) === r]
    return { transfer: [r.transfer, p.transfer], found }
  }
  const both = (r, p, on) => [r, p].forEach((t) => setTransfer(t, on))
  // Nothing connects these two, so only the user can do it.
  assert.deepEqual(
    sides('Testladen', () => {}),
    { transfer: [false, false], found: [true, true] },
  )
  assert.deepEqual(
    sides('Testladen', (r, p) => both(r, p, true)),
    { transfer: [true, true], found: [true, true] },
  )
  // The second one was ruled out for the first, but can still be connected from its own side.
  assert.deepEqual(
    sides('Testladen', (r, p) => (setTransfer(r, true), setTransfer(p, false))),
    { transfer: [true, false], found: [false, true] },
  )
  // Piepen connects these two on its own.
  assert.deepEqual(
    sides('Umbuchung', () => {}),
    { transfer: [true, true], found: [true, true] },
  )
  assert.deepEqual(
    sides('Umbuchung', (r, p) => both(r, p, false)),
    { transfer: [false, false], found: [true, true] },
  )
  assert.deepEqual(
    sides('Umbuchung', (r, p) => (setTransfer(r, false), setTransfer(p, true))),
    { transfer: [false, true], found: [true, false] },
  )
  const booking = { cat: 'Umbuchung', contractId: 'x' }
  setTransfer(booking, false)
  assert.deepEqual(booking, { cat: '', contractId: 'x', noTransfer: true })
  setTransfer(booking, true)
  assert.deepEqual(booking, { cat: 'Umbuchung', noTransfer: false })
  const shopping = { cat: 'Lebensmittel' }
  setTransfer(shopping, false)
  assert.equal(shopping.cat, 'Lebensmittel')
})

test('The number of an own account comes from its bank or from a transfer to it', () => {
  const [bank, transfer] = ['DE00123456780000004711', 'DE00123456780000004712']
  const booking = (date, extra) => ({
    account: 'a',
    date,
    name: 'x',
    note: '',
    amount: -1,
    ...extra,
  })
  const state = prepare({
    accounts: [
      { id: 'a', name: 'Giro', balance: 0, own: 'number a', iban: bank },
      { id: 'b', name: 'Tagesgeld', balance: 0, own: 'number b' },
      { id: 'c', name: 'Depot', balance: 0, own: 'number c' },
      { id: 'd', name: 'Karte', balance: 0 },
    ],
    tags: {},
    cycles: {},
    rows: [
      booking('2026-05-18', { iban: 'DE00999988887777666655' }),
      booking('2026-05-17', { peer: 'number b' }),
      booking('2026-05-16', { peer: 'number b', iban: transfer }),
      booking('2026-05-15', { peer: 'number c' }),
    ],
  })
  assert.deepEqual(
    state.accounts.map((a) => accountNumber(state, a)),
    [bank, transfer, '', ''],
  )
})

test('The other side of a booking is an own account or whoever the bank names', () => {
  const booking = (account, amount, name, extra) => ({
    account,
    date: '2026-05-17',
    name,
    note: 'Zweck',
    amount,
    ...extra,
  })
  const jonas = { peer: 'jonas', iban: 'DE00111122223333444455' }
  const state = prepare({
    accounts: [
      { id: 'a', name: 'Giro', balance: 0, own: 'number a' },
      { id: 'b', name: 'Tagesgeld', balance: 0, own: 'number b' },
      { id: 'c', name: 'Karte', balance: 0 },
    ],
    tags: {},
    cycles: {},
    rows: [
      booking('a', -4000, 'Jonas Muster', jonas),
      booking('b', 4000, 'Lena Muster'),
      booking('a', 1500, 'Jonas Muster', { peer: 'jonas', date: '2026-01-10' }),
      booking('a', -25000, 'Alex Beispiel', { peer: 'number b' }),
      booking('b', 25000, 'Alex Beispiel', { peer: 'unknown' }),
      booking('a', -33300, 'Kreditkartenabrechnung'),
      booking('c', 33300, 'Einzug'),
      booking('a', -700, 'Alex Beispiel', { cat: 'Umbuchung' }),
      booking('b', 700, 'Alex Beispiel', { noTransfer: true }),
      booking('a', 500, 'Rückbuchung', { peer: 'number a' }),
      booking('a', 120, 'Zweck'),
      booking('a', -1200, unnamed, { peer: 'jonas' }),
      booking('a', -600, 'Testladen', { iban: 'DE00999988887777666655' }),
    ],
  })
  const none = { account: '', name: '', iban: '' }
  assert.deepEqual(
    state.rows.map((r) => otherSide(state, r)),
    [
      { account: '', name: 'Jonas Muster', iban: jonas.iban },
      { ...none, name: 'Lena Muster' }, // The same amount by chance
      { account: '', name: 'Jonas Muster', iban: jonas.iban }, // Known from the newer booking
      { ...none, account: 'b', name: 'Alex Beispiel' }, // Known by its number
      { ...none, account: 'a', name: 'Alex Beispiel' }, // Known by the mirrored booking
      { ...none, account: 'c', name: 'Kreditkartenabrechnung' },
      { ...none, account: 'a', name: 'Einzug' },
      { ...none, name: 'Alex Beispiel' }, // The mirrored booking is no transfer
      { ...none, name: 'Alex Beispiel' },
      { ...none, name: 'Rückbuchung' }, // The own number does not make the account its own partner
      none, // The purpose stands in place of a missing name
      { ...none, iban: jonas.iban },
      { ...none, name: 'Testladen', iban: 'DE00999988887777666655' }, // Never shown for others
    ],
  )
})
