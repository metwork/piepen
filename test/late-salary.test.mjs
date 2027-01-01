// A salary that comes late or not at all. In the pay cycle it belongs to the next period, so the
// running one goes on without it.
import test from 'node:test'
import assert from 'node:assert/strict'
import { available, day, month, prepare, salaryStarts } from '../shared/engine.mjs'
import { bankDay } from '../shared/dates.mjs'

const row = (date, name, amount, note = '') => ({ account: 'main', date, name, amount, note })
const salary = (name, amount, ...dates) => dates.map((date) => row(date, name, amount, 'Gehalt'))
const state = (rows, availableUntil = 'salary') =>
  prepare({
    accounts: [{ id: 'main', name: 'Girokonto', kind: 'Girokonto', balance: 300000 }],
    cycles: {},
    tags: {},
    availableUntil,
    rows: rows.map((r) => ({ ...r })).sort((a, b) => b.date.localeCompare(a.date)),
  })
const days = (from, to) => {
  const all = []
  for (let date = from; date <= to; date = day(date, 1)) all.push(date)
  return all
}
// The period and the amount on each day, with what is booked until then. Only changes are listed.
function changes(rows, from, to) {
  const list = []
  for (const today of days(from, to)) {
    const s = state(rows.filter((r) => r.date <= today))
    const { start, date, free } = available(s, today)
    const now = [start, date, free].join(' ')
    if (list.at(-1)?.[1] !== now) list.push([today, now])
  }
  return list
}

test('A late salary does not count before it is booked, whatever day it is due', () => {
  for (let dom = 1; dom <= 31; dom++)
    for (let n = 0; n < 12; n++)
      for (const direction of [-1, 0, 1]) {
        const paid = Array.from({ length: 4 }, (_, i) =>
          bankDay(month('2026-01-01', n + i, dom), direction),
        )
        const s = state(salary('Testfirma', 200000, ...paid))
        const { start, date } = available(s, paid[3])
        assert.equal(start, paid[3])
        for (const late of [0, 5, 6, 40]) {
          const now = available(s, day(date, late))
          const found = [now.start, now.date, now.days, now.free, now.expected]
          assert.deepEqual(found, [start, date, 0, 200000, []], paid[3] + ' + ' + late)
        }
      }
})
test('While the salary is late, debits and other income that are due still count', () => {
  const on = (dom, last) => Array.from({ length: 4 }, (_, i) => month(last, -i, dom))
  const rows = [
    ...salary('Testfirma', 200000, ...on(28, '2026-08-28')),
    ...on(10, '2026-08-10').map((date) => row(date, 'Familienkasse', 25000, 'Kindergeld')),
    ...on(15, '2026-08-15').map((date) => row(date, 'Stadtwerke Muster', -9000, 'Strom')),
  ]
  const expected = (s, today) => available(s, today).expected.map((r) => [r.date, r.amount])
  const open = [
    ['2026-09-10', 25000],
    ['2026-09-15', -9000],
  ]
  for (const today of days('2026-09-16', '2026-10-09')) {
    assert.deepEqual(expected(state(rows), today), open, today)
    assert.equal(available(state(rows), today).free, 216000, today)
  }
  // In the calendar month it belongs to the month it is due in.
  const calendar = state(rows, 'month')
  const due = [...open, ['2026-09-28', 200000]]
  for (const today of ['2026-09-16', '2026-09-28', '2026-09-30'])
    assert.deepEqual(expected(calendar, today), due, today)
})
test('A salary from a former employer is awaited for five days', () => {
  const rows = [
    ...salary('Testfirma', 200000, '2026-02-27', '2026-03-27', '2026-04-28'),
    ...salary('Musterwerk', 260000, '2026-05-15', '2026-06-15'),
  ]
  assert.deepEqual(changes(rows, '2026-05-10', '2026-06-20'), [
    ['2026-05-10', '2026-04-28 2026-05-28 200000'],
    ['2026-05-15', '2026-05-15 2026-05-28 260000'],
    ['2026-06-03', '2026-05-15 2026-06-15 260000'],
    ['2026-06-15', '2026-06-15 2026-07-15 260000'],
  ])
})
test('One of two salaries can be late', () => {
  const rows = [
    ...salary('Testfirma', 200000, '2026-06-26', '2026-07-28', '2026-08-28', '2026-10-09'),
    ...salary('Musterwerk', 90000, '2026-06-15', '2026-07-15', '2026-08-14', '2026-09-15'),
  ]
  assert.deepEqual(changes(rows, '2026-09-10', '2026-10-12'), [
    ['2026-09-10', '2026-08-28 2026-09-15 200000'],
    ['2026-09-15', '2026-09-15 2026-09-28 90000'],
    ['2026-10-04', '2026-09-15 2026-10-15 90000'],
    ['2026-10-09', '2026-10-09 2026-10-15 200000'],
  ])
})
test('A bonus before a late salary starts a period without the salary', () => {
  const rows = salary('Testfirma', 200000, '2026-09-28', '2026-10-28', '2026-11-27')
  rows.push(row('2026-12-10', 'Testfirma', 150000, 'Gehalt Bonus'))
  assert.deepEqual(changes(rows, '2026-12-09', '2027-01-20'), [
    ['2026-12-09', '2026-11-27 2026-12-28 200000'],
    ['2026-12-10', '2026-12-10 2026-12-28 150000'],
    ['2027-01-03', '2026-12-10 2027-01-10 150000'],
  ])
})
test('A refund from the employer starts no period while the salary is late', () => {
  const paid = salary('Testfirma', 200000, '2026-06-26', '2026-07-28', '2026-08-28')
  const rows = [...paid, row('2026-09-10', 'Testfirma', 8000, 'Gehalt Erstattung')]
  assert.deepEqual(changes(rows, '2026-09-09', '2026-10-20'), [
    ['2026-09-09', '2026-08-28 2026-09-28 200000'],
    ['2026-09-10', '2026-08-28 2026-09-28 208000'],
  ])
  assert.deepEqual(
    salaryStarts(state(rows), '2026-10-20'),
    paid.map((r) => r.date),
  )
})
