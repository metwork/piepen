import test from 'node:test'
import assert from 'node:assert/strict'
import { contracts, prepare } from '../shared/engine.mjs'
import { bankDay, day, iso, month } from '../shared/dates.mjs'

test('Months move like in the calendar and end with their last day', () => {
  const calendar = (date, n, dom) => {
    const [year, m] = date.split('-').map(Number)
    const last = new Date(Date.UTC(year, m + n, 0)).getUTCDate()
    return iso(new Date(Date.UTC(year, m - 1 + n, Math.min(dom, last))))
  }
  // The years around 2100 have no leap day, those around 2000 have one.
  for (const [from, to] of [
    ['1999-12-01', '2001-03-31'],
    ['2023-12-01', '2028-03-31'],
    ['2099-12-01', '2100-03-31'],
  ])
    for (let date = from; date <= to; date = day(date, 1))
      for (const n of [-25, -12, -11, -2, -1, 0, 1, 2, 3, 6, 12, 25]) {
        assert.equal(month(date, n), calendar(date, n, +date.slice(-2)), date + ' ' + n)
        assert.equal(month(date, n, 31), calendar(date, n, 31), date + ' ' + n)
      }
  assert.equal(month('2026-10-31', 4), '2027-02-28')
  assert.equal(month('2027-02-28', 1, 31), '2027-03-31')
})
test('Good Friday and Easter Monday are no bank days', () => {
  const easter = [
    '2008-03-23',
    '2024-03-31',
    '2025-04-20',
    '2026-04-05',
    '2027-03-28',
    '2028-04-16',
    '2038-04-25',
  ]
  for (const sunday of easter) {
    const [thursday, tuesday] = [day(sunday, -3), day(sunday, 2)]
    for (let d = day(thursday, 1); d < tuesday; d = day(d, 1))
      assert.deepEqual([bankDay(d, -1), bankDay(d, 1)], [thursday, tuesday], d)
    // The other working days of both weeks are ordinary ones.
    for (const n of [-6, -5, -4, -3, 2, 3, 4, 5]) {
      const d = day(sunday, n)
      assert.deepEqual([bankDay(d, -1), bankDay(d, 1)], [d, d], d)
    }
  }
})
test('A payment due on Good Friday is expected after Easter', () => {
  const dates = ['2026-12-28', '2027-01-26', '2027-02-26']
  const s = prepare({
    rows: dates.map((date) => ({ date, name: 'Studio Muster', amount: -6000, account: 'main' })),
    accounts: [{ id: 'main', name: 'Girokonto', kind: 'Girokonto', balance: 0 }],
    cycles: {},
    tags: {},
    plans: {},
  })
  assert.equal(contracts(s, '2027-03-10')[0].next, '2027-03-30')
})
