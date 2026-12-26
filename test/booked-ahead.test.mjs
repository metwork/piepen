// Bookings for a later day. Before weekends and holidays banks already book for the next working day.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  available,
  budgetStatus,
  categoryComparison,
  forecast,
  insightBase,
  irregular,
  paymentContracts,
  periodStatement,
  prepare,
  review,
  salaryStarts,
  setContract,
  unusual,
  yearReview,
} from '../shared/engine.mjs'
import { missingDebits } from '../shared/forecast.mjs'

// A Friday and the Monday after it.
const today = '2026-09-04'
const later = '2026-09-07'
const row = (date, name, amount, more) => ({
  account: 'main',
  note: '',
  date,
  name,
  amount,
  ...more,
})
const salary = (date, amount = 200000, note = 'Gehalt') => row(date, 'Testfirma', amount, { note })
const studio = (amount, ...dates) => dates.map((date) => row(date, 'Studio Muster', amount))
const state = (rows, extra) =>
  prepare({
    accounts: [
      { id: 'main', name: 'Girokonto', kind: 'Girokonto', balance: 500000 },
      { id: 'save', name: 'Tagesgeld', kind: 'Tagesgeld', balance: 0 },
    ],
    cycles: {},
    tags: {},
    availableUntil: 'month',
    rows,
    ...extra,
  })
const base = (s, day) => insightBase(s, day, paymentContracts(s, day))
const statement = (s, day) => periodStatement(base(s, day))
const enter = (s, amount, start) =>
  setContract(s, null, {
    name: 'Studio Muster',
    account: 'main',
    amount: -amount,
    start,
    interval: 1,
    cat: '',
    title: '',
  })
const contract = (s, id) => paymentContracts(s, today).find((c) => c.id === id)
const expected = (s) => available(s, today).expected.map((r) => [r.date, r.amount])

test('A booking for a later day of the month counts at once', () => {
  const book = () => row(later, 'Buchladen Muster', -4000, { cat: 'Bücher & Zeitungen' })
  const [first, second] = [book(), book()]
  const own = row(later, 'Tagesgeld', -10000, { cat: 'Umbuchung' })
  const s = state([salary('2026-09-01'), first, second, own], { budgets: { Freizeit: 10000 } })
  for (const day of [today, later]) {
    const { income, spent, free, booked } = available(s, day)
    assert.deepEqual([income, spent, free, booked.length], [200000, 8000, 192000, 3], day)
    const { groups, left } = statement(s, day)
    assert.equal(left, 192000, day)
    assert.deepEqual([groups.other.booked, groups.ignored.booked], [[first, second], [own]], day)
    const b = base(s, day)
    assert.equal(categoryComparison(b).total.amount, 8000, day)
    assert.equal(budgetStatus(b)[0].spent, 8000, day)
    assert.equal(yearReview(b, 2026).spent, 8000, day)
    // The same amount twice is worth a look right away.
    assert.equal(unusual(b).doubled.length, 1, day)
  }
})
test('A booking for the next month counts there', () => {
  const rows = [row('2026-10-20', 'Buchladen Muster', -3000)]
  const s = state([...rows, row('2026-11-02', 'Buchladen Muster', -4000)])
  assert.equal(available(s, '2026-10-30').spent, 3000)
  assert.equal(statement(s, '2026-10-30').spent, 3000)
  assert.equal(available(s, '2026-11-01').spent, 4000)
  // The year has both, each in its month.
  const year = (s, day) => yearReview(base(s, day), 2026)
  const months = (s) => year(s, '2026-10-30').months.map((m) => m.total)
  assert.equal(year(s, '2026-10-30').spent, 7000)
  assert.deepEqual(months(s).slice(8), [0, 3000, 4000])
  assert.deepEqual(months(state(rows)).slice(8), [0, 3000])
  assert.equal(year(state([row('2027-01-04', 'Buchladen Muster', -4000)]), '2026-12-31').spent, 0)
})
test('A contract payment for a later day is not expected again', () => {
  const paid = studio(-4500, '2026-06-08', '2026-07-07', '2026-08-07')
  const [{ id }] = paymentContracts(state(paid), today)
  assert.deepEqual(expected(state(paid)), [[later, -4500]])
  for (const amount of [-4500, -4900]) {
    const [payment] = studio(amount, later)
    const s = state([...paid, payment])
    assert.deepEqual(expected(s), [])
    assert.equal(available(s, today).spent, -amount)
    assert.deepEqual(statement(s, today).groups.contracts.booked, [payment])
    const { rows, next, increase } = contract(s, id)
    assert.deepEqual([rows[0], next, increase], [payment, '2026-10-07', -4500 - amount])
    // The balance of the bank contains it, so the forecast only has the payment after it.
    const { points } = forecast(s, today, 40, 'fixed')
    const events = points.flatMap((p) => p.events.map((e) => [p.date, e.amount]))
    assert.deepEqual(events, [['2026-10-07', amount]])
    assert.equal(points.at(-1).balance, s.balance + amount)
  }
})
test('A contract by hand finds its payment on any later day', () => {
  for (const day of ['07', '08', '11', '15']) {
    const due = '2026-09-' + day
    const s = state(studio(-6000, due))
    const id = enter(s, 6000, due)
    assert.deepEqual([contract(s, id).next, expected(s)], ['2026-10-' + day, []], due)
    // Beside a confirmed contract with the same partner it does not go there.
    const paid = studio(-4500, '2026-06-18', '2026-07-20', '2026-08-18')
    const [known] = paymentContracts(state(paid), today)
    const both = state([...paid, ...studio(-6000, due)], { cycles: { [known.id]: 1 } })
    const added = enter(both, 6000, due)
    const amounts = (id) => contract(both, id).rows.map((r) => r.amount)
    assert.deepEqual([amounts(known.id), amounts(added)], [[-4500, -4500, -4500], [-6000]], due)
  }
})
test('A late debit that is booked for a later day is not missing', () => {
  const missing = (...dates) => {
    const s = state(studio(-6000, '2026-06-22', '2026-07-22', ...dates))
    enter(s, 6000, '2026-06-22')
    return missingDebits(s, today).map((c) => c.date)
  }
  assert.deepEqual(missing(), ['2026-08-22'])
  assert.deepEqual(missing(later), [])
})
test('A salary for a later day ends the period the day before', () => {
  const until = (rows, day = today) => {
    const { start, date, days, income } = available(state(rows, { availableUntil: 'salary' }), day)
    return [start, date, days, income]
  }
  const paid = [salary('2026-07-03'), salary('2026-08-03')]
  // Without the booking it is one day late.
  assert.deepEqual(until(paid), ['2026-08-03', '2026-09-03', 0, 200000])
  const rows = [...paid, salary(later)]
  assert.deepEqual(until(rows, '2026-09-02'), ['2026-08-03', later, 5, 200000])
  assert.deepEqual(until(rows), ['2026-08-03', later, 3, 200000])
  assert.deepEqual(until(rows, later), [later, '2026-10-07', 30, 200000])
  const { end, groups, left } = statement(state(rows, { availableUntil: 'salary' }), today)
  assert.deepEqual([end, left, groups.income.booked], ['2026-09-06', 200000, [paid[1]]])
  // After a first salary with another amount there is no series yet.
  const started = [salary('2026-08-03', 90000), salary(later)]
  for (const day of ['2026-09-01', today]) assert.equal(until(started, day)[1], later, day)
  // Another salary can come after it or before it.
  const other = (date) => row(date, 'Musterwerk', 50000, { note: 'Gehalt' })
  assert.equal(until([other('2026-09-08'), ...rows])[1], later)
  const second = ['2026-06-04', '2026-07-06', '2026-08-04'].map(other)
  const both = until([...rows, ...second], '2026-09-02')
  assert.deepEqual(both, ['2026-08-04', '2026-09-04', 2, 50000])
})
test('While the salary is late or unknown, bookings for a later day count as well', () => {
  const extra = { availableUntil: 'salary' }
  const friday = '2026-09-11'
  const purchase = row('2026-09-14', 'Buchladen Muster', -4000)
  const late = state([salary('2026-07-03'), salary('2026-08-03'), purchase], extra)
  const { days, end, spent, free } = available(late, friday)
  assert.deepEqual([days, end, spent, free], [0, purchase.date, 4000, 196000])
  assert.equal(statement(late, friday).left, 196000)
  const unknown = state([purchase], extra)
  assert.equal(available(unknown, friday), null)
  const known = ({ start, end, spent }) => [start, end, spent]
  assert.deepEqual(known(statement(unknown, friday)), ['2026-09-01', purchase.date, 4000])
  assert.deepEqual(known(statement(unknown, '2026-09-20')), ['2026-09-01', '2026-09-20', 4000])
  // A booking for the next month waits for it.
  const next = state([row('2026-11-02', 'Buchladen Muster', -4000)], extra)
  assert.deepEqual(known(statement(next, '2026-10-30')), ['2026-10-01', '2026-10-31', 0])
})
test('Earlier pay periods stay the same with a salary for a later day', () => {
  // Only the latest one says what it is. The others count because they belong to its series.
  const unnamed = ['2026-05-04', '2026-06-04', '2026-07-03'].map((d) => salary(d, 200000, ''))
  const paid = [...unnamed, salary('2026-08-04')]
  const starts = (rows) => salaryStarts(state(rows, { availableUntil: 'salary' }), today)
  assert.deepEqual(
    starts(paid),
    paid.map((r) => r.date),
  )
  assert.deepEqual(starts([...paid, salary('2026-09-14')]), starts(paid))
  // Regular payments from an own account are no series. A transfer gave the name away.
  const own = (r) => ({ ...r, name: 'Alex Beispiel' })
  const transfer = [row('2026-06-10', '', -100), row('2026-06-10', '', 100, { account: 'save' })]
  assert.deepEqual(starts([...transfer, ...paid].map(own)), ['2026-08-04'])
})
test('The checks look at bookings for a later day as well', () => {
  const visits = state(studio(-2000, '2026-06-15', '2026-07-28', later))
  const [suggestion] = irregular(visits, today, paymentContracts(visits, today))
  assert.equal(suggestion.rows.length, 3)
  const paid = ['2026-06-12', '2026-07-13', '2026-08-12'].map((d) => row(d, 'Spotify', -1200))
  const purchase = row(later, 'Beispiel', -900)
  const before = review(state(paid), today)
  const { count, open, comparison } = review(state([...paid, purchase]), today)
  assert.deepEqual([count, open], [2, [purchase]])
  // The balance is the same in both, so with the purchase it was higher a month ago.
  assert.equal(comparison.estimate - before.comparison.estimate, 900)
})
