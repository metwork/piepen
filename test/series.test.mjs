import { review } from '../shared/engine.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  prepare,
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
