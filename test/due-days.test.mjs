// The day a debit is due beside the day the bank books it, and what that means for the available
// income. January 30 and 31, 2027 are a weekend.
import test from 'node:test'
import assert from 'node:assert/strict'
import { available, confirmContract, forecast, prepare } from '../shared/engine.mjs'
import { missingDebits, paymentContracts } from '../shared/forecast.mjs'

const today = '2027-01-01'
const row = (date, name, amount, more) => ({
  account: 'main',
  note: '',
  date,
  name,
  amount,
  bankId: name + date,
  ...more,
})
const rent = (...dates) =>
  dates.map((date) => row(date, 'Hausverwaltung Muster', -90000, { note: 'Miete' }))
const salary = (...dates) => dates.map((date) => row(date, 'Testfirma', 200000, { note: 'Gehalt' }))
const state = (rows, { pending = [], ...extra } = {}) =>
  prepare({
    accounts: [{ id: 'main', name: 'Girokonto', kind: 'Girokonto', balance: 300000, pending }],
    cycles: {},
    tags: {},
    availableUntil: 'month',
    rows: rows.sort((a, b) => b.date.localeCompare(a.date)),
    ...extra,
  })
const expected = (s, day = today) => available(s, day).expected.map((r) => r.date)

test('A rent is due on the day that explains its bookings', () => {
  for (const [due, dates, next] of [
    ['the 28th', ['08-28', '09-28', '10-28', '11-30'], ['2026-12-28', '2027-01-28']],
    ['the 29th', ['08-31', '09-29', '10-29', '11-30', '12-29'], ['2027-01-29']],
    ['the 1st', ['08-03', '09-01', '10-01', '11-02', '12-01'], ['2027-01-04']],
    ['the 3rd', ['08-03', '09-03', '10-05', '11-03', '12-03'], ['2027-01-04']],
    // Banks also book before a weekend, and many are closed on New Year's Eve.
    ['the last day', ['07-31', '08-31', '09-30', '10-30', '11-30', '12-30'], ['2027-01-29']],
    ['the 30th, before', ['07-30', '08-28', '09-30', '10-30', '11-30', '12-30'], ['2027-01-29']],
    // The bank only books this one on February 1, so it counts there.
    ['the 30th, after', ['07-30', '08-31', '09-30', '10-30', '11-30', '12-30'], []],
  ])
    assert.deepEqual(expected(state(rent(...dates.map((d) => '2026-' + d)))), next, due)
  const after = ['07-30', '08-31', '09-30', '10-30', '11-30', '12-30'].map((d) => '2026-' + d)
  assert.deepEqual(expected(state(rent(...after)), '2027-02-01'), ['2027-02-01'])
})
test('A debit from the last days before the period counts until the bank books it', () => {
  const paid = ['2026-08-31', '2026-09-30', '2026-10-30', '2026-11-30']
  const s = state(rent(...paid))
  for (const day of ['2026-12-31', today, '2027-01-04']) {
    assert.deepEqual(expected(s, day), ['2026-12-30'], day)
    assert.equal(available(s, day).free, -90000, day)
    assert.equal(available(s, day).expected[0].overdue, true, day)
  }
  // The balance falls by it as well, and it is only reported as missing after a week.
  assert.equal(forecast(s, today, 3, 'fixed').points.at(-1).balance, 210000)
  assert.deepEqual(missingDebits(s, today), [])
  assert.deepEqual(
    missingDebits(s, '2027-01-06').map((c) => c.date),
    ['2026-12-30'],
  )
  // It counts once, reserved as well as booked.
  const [pending] = rent('2027-01-04')
  const held = available(state(rent(...paid), { pending: [{ ...pending, pending: true }] }), today)
  assert.deepEqual([held.free, held.expected.length], [-90000, 1])
  const booked = available(state(rent(...paid, '2027-01-04')), '2027-01-04')
  assert.deepEqual([booked.free, booked.spent, booked.expected.length], [-90000, 90000, 0])
})
test('Only the payment after the latest booking is carried over, and no income', () => {
  // The bank would have booked this one by now. A confirmed contract goes on with its next date.
  const early = rent('2026-08-20', '2026-09-21', '2026-10-20', '2026-11-20')
  assert.deepEqual(expected(state(structuredClone(early))), [])
  const s = state(early)
  confirmContract(s, paymentContracts(s, '2026-12-01')[0], 1, '2026-12-01')
  assert.deepEqual(expected(s), ['2027-01-20'])
  // The same goes for one that has been missing for months, even if it was due a few days ago.
  const old = state(rent('2026-06-30', '2026-07-30', '2026-08-31', '2026-09-30'))
  confirmContract(old, paymentContracts(old, '2026-10-01')[0], 1, '2026-10-01')
  assert.deepEqual(expected(old), [])
  // A salary that did not come yet must not look like money that is there.
  const late = state(salary('2026-08-31', '2026-09-30', '2026-10-30', '2026-11-30'))
  assert.deepEqual(expected(late), ['2027-01-29'])
})
test('A pay cycle keeps the rent that the bank books after the salary', () => {
  const rows = [
    ...salary('2026-08-31', '2026-09-30', '2026-10-30', '2026-11-30', '2026-12-30'),
    ...rent('2026-08-31', '2026-09-29', '2026-10-29', '2026-11-30'),
  ]
  const s = state(rows, { availableUntil: 'salary' })
  for (const day of ['2026-12-29', '2026-12-30', '2027-01-02'])
    assert.equal(expected(s, day)[0], '2026-12-29', day)
  assert.equal(available(s, '2026-12-30').start, '2026-12-30')
})
test('A chosen day of the month holds if the booking falls into another month', () => {
  const next = (dates, dom, day) => {
    const s = state(rent(...dates))
    const [{ id }] = paymentContracts(s, day)
    s.plans[id] = { dom }
    s.cycles[id] = 1
    return paymentContracts(s, day)[0].next
  }
  assert.equal(next(['2026-11-30', '2026-12-30', '2027-02-01'], 30, '2027-02-02'), '2027-02-28')
  assert.equal(next(['2026-11-02', '2026-12-01', '2026-12-30'], 1, today), '2027-02-01')
})
