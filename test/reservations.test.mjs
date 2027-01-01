// Reservations of the bank. Each counts exactly once, like the booking it becomes.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  available,
  choosePending,
  day,
  forecast,
  insightBase,
  paymentContracts,
  pendingRows,
  periodStatement,
  prepare,
  reservedPayments,
  scheduledPayments,
  setContract,
} from '../shared/engine.mjs'
import { missingDebits } from '../shared/forecast.mjs'

const today = '2026-09-14'
const due = '2026-09-16'
const row = (date, amount, name = 'Studio Muster', more) => ({
  account: 'main',
  note: '',
  date,
  name,
  amount,
  ...more,
})
const paid = (...amounts) => amounts.map((amount, i) => row(`2026-0${8 - i}-16`, amount))
const state = (rows, pending = [], extra) =>
  prepare({
    accounts: [
      {
        id: 'main',
        name: 'Girokonto',
        kind: 'Girokonto',
        balance: 100000,
        pending: pending.map((r) => ({ ...r, pending: true })),
      },
      { id: 'card', name: 'Visa', kind: 'Girokonto', balance: 0 },
    ],
    cycles: {},
    tags: {},
    availableUntil: 'month',
    rows: rows.map((r) => ({ ...r })).sort((a, b) => b.date.localeCompare(a.date)),
    ...extra,
  })
const enter = (s, amount, start, name = 'Studio Muster', cat = '') =>
  setContract(s, null, { name, account: 'main', amount, start, interval: 1, cat, title: '' })
// What is expected or reserved: date, amount and whether it belongs to a contract.
const expected = (s, day = today) =>
  available(s, day).expected.map((r) => [r.date, r.amount, !r.pending || !!r.matchedContract])
// What income, contracts, savings and other spending come to.
function totals(s, day) {
  const { groups } = periodStatement(insightBase(s, day, paymentContracts(s, day)))
  return [groups.income, groups.contracts, groups.savings, groups.other].map((g) =>
    [...g.booked, ...g.pending, ...g.expected].reduce((n, r) => n + r.amount, 0),
  )
}
// The reservation counts like the booking.
const likeBooked = (rows, hold, day, extra) => {
  const [held, booked] = [state(rows, [hold], extra), state([...rows, hold], [], extra)]
  assert.equal(available(held, day).free, available(booked, day).free, day)
  assert.deepEqual(totals(held, day), totals(booked, day), day)
  return available(held, day).free
}

test('A reservation settles its contract with another amount as well', () => {
  const rows = paid(-10000, -10000, -10000)
  assert.deepEqual(expected(state(rows)), [[due, -10000, true]])
  for (const amount of [-10000, -10800, -15000, -5000, -40000]) {
    const s = state(rows, [row(due, amount)])
    assert.deepEqual(expected(s), [[due, amount, true]])
    // The forecast only has the reservation until the next month.
    assert.equal(forecast(s, today, 10, 'fixed').points.at(-1).balance, 100000 + amount)
    const { groups } = periodStatement(insightBase(s, today, paymentContracts(s, today)))
    assert.deepEqual([groups.contracts.pending.length, groups.contracts.expected.length], [1, 0])
  }
  for (const amount of [-10000, -10800, -40000])
    assert.equal(likeBooked(rows, row(due, amount), today), amount)
  // Less than half is something else, as long as the usual payment can still come.
  for (const amount of [-4900, -1700])
    assert.deepEqual(expected(state(rows, [row(due, amount)])), [
      [due, -10000, true],
      [due, amount, false],
    ])
})
test('Beside other payments to the partner a very different amount is something else', () => {
  const beside = (other) => [
    ...paid(-10000, -10000, -10000),
    { ...row('2026-08-03', -700), ...other },
  ]
  const rows = beside()
  assert.deepEqual(expected(state(rows)), [[due, -10000, true]])
  for (const amount of [-15000, -5000])
    assert.deepEqual(expected(state(rows, [row(due, amount)])), [[due, amount, true]])
  for (const amount of [-15100, -4900])
    assert.deepEqual(expected(state(rows, [row(due, amount)])), [
      [due, -10000, true],
      [due, amount, false],
    ])
  // Money back, transfers and payments from another account or to others do not count as such.
  for (const other of [
    { amount: 700 },
    { cat: 'Umbuchung' },
    { account: 'card' },
    { name: 'Musterwerk' },
  ])
    assert.equal(expected(state(beside(other), [row(due, -40000)])).length, 1)
})
test('After a single lower payment the same amount settles the contract again', () => {
  const rows = paid(-4000, -10000, -10000, -10000)
  // Until then the usual amount is planned.
  assert.deepEqual(expected(state(rows)), [[due, -10000, true]])
  const other = row('2026-08-03', -700)
  const second = [8, 7, 6, 5].map((m) => row(`2026-0${m}-24`, -8000))
  for (const more of [[], [other], second]) {
    const open = more === second ? [['2026-09-24', -8000, true]] : []
    for (const amount of [-4000, -5500, -10000]) {
      const all = [...rows, ...more]
      assert.deepEqual(expected(state(all, [row(due, amount)])), [[due, amount, true], ...open])
      likeBooked(all, row(due, amount), due)
    }
  }
})
test('Only the partner, account, direction and purpose of a contract lead to it', () => {
  const rows = paid(-10000, -10000, -10000).map((r) => ({ ...r, note: 'Strom' }))
  const settled = (more) => expected(state(rows, [{ ...row(due, -10000), ...more }])).length === 1
  assert.ok(settled())
  assert.ok(settled({ note: 'Strom' }))
  assert.ok(!settled({ note: 'Gas' }))
  assert.ok(!settled({ name: 'Musterwerk' }))
  assert.ok(!settled({ account: 'card' }))
  assert.ok(!settled({ amount: 10000 }))
  // A schedule entered by hand gets every purpose.
  const planned = state(rows, [row(due, -10000, 'Studio Muster', { note: 'Gas' })])
  enter(planned, -10000, due)
  assert.equal(expected(planned).length, 1)
  // Two bookings that name nobody have nothing in common.
  const s = state([], [row(due, -10000, 'Bankbuchung')])
  enter(s, -10000, due, 'Bankbuchung')
  assert.equal(expected(s).length, 2)
})
// The due dates until the end of October that a reservation leaves.
const left = (s, amount, date) => {
  s.accounts[0].pending = [{ ...row(date, amount), pending: true }]
  const all = scheduledPayments(s, date, '2026-10-31')
  return all.filter((r) => !r.pending).map((r) => r.date)
}
test('The day of a reservation can differ like that of a booking', () => {
  const rows = ['2026-06-03', '2026-07-03', '2026-08-03'].map((date) => row(date, -10000))
  const [september, october] = ['2026-09-03', '2026-10-05']
  const days = (rows, amount, dates, rest) => {
    for (const date of dates) assert.deepEqual(left(state(rows), amount, date), rest, date)
  }
  // Without other payments to the partner it settles what is due, with any amount if it is near.
  days(rows, -10000, ['2026-08-18'], [september, october])
  days(rows, -10000, ['2026-08-19', '2026-08-28'], [october])
  days(rows, -40000, ['2026-08-18', '2026-08-28'], [september, october])
  for (const amount of [-10000, -40000]) {
    days(rows, amount, ['2026-08-29', '2026-09-03', '2026-09-29'], [october])
    // The next payment is only meant a few days before.
    days(rows, amount, ['2026-09-30'], [september])
  }
  // Beside others only a few days are possible.
  const beside = [...rows, row('2026-07-20', -700)]
  days(beside, -10000, ['2026-08-29', '2026-09-08'], [october])
  days(beside, -10000, ['2026-08-28', '2026-09-09', '2026-09-29'], [september, october])
  days(beside, -10000, ['2026-09-30'], [september])
})
test('Between two dates a reservation counts on top, just like the booking', () => {
  const rows = paid(-10000, -10000, -10000)
  const cycles = { 'studio muster|-1': 1 }
  for (let date = '2026-08-25'; date <= '2026-09-21'; date = day(date, 1))
    for (const amount of [-1700, -15000, -40000]) {
      const near = date >= '2026-09-11' && amount < -5000
      const free = near ? amount : amount - 10000
      assert.equal(likeBooked(rows, row(date, amount), date, { cycles }), free, date + ' ' + amount)
      if (!near) assert.equal(likeBooked(rows, row(date, amount), date), free, date + ' ' + amount)
    }
  // One that is still open counts today.
  assert.deepEqual(expected(state(rows, [row('2026-09-08', -15000)])), [[today, -15000, true]])
})
test('A small reservation near its date pays a subscription, just like the booking', () => {
  const debit = (date, amount) => row(date, amount, 'Spotify')
  const abo = ['2026-06-16', '2026-07-16', '2026-08-16'].map((date) => debit(date, -2000))
  const cycles = { 'spotify|-1': 1 }
  const plans = { 'spotify|-1': { amount: 1000 } }
  for (let date = '2026-09-05'; date <= '2026-09-21'; date = day(date, 1)) {
    const small = debit(date, -900)
    assert.equal(likeBooked(abo, small, date, { cycles }), date < '2026-09-11' ? -2900 : -900, date)
    // Not if the provider has debited something else before, whatever the user has planned.
    const all = [...abo, debit('2026-07-03', -400)]
    assert.equal(likeBooked(all, small, date, { cycles }), -2900, date)
    assert.equal(likeBooked(all, small, date, { cycles, plans }), -1900, date)
  }
  assert.equal(likeBooked(abo, debit(due, -900), due), -900)
  // The usual one finds its contract first.
  assert.deepEqual(expected(state(abo, [debit(due, -900), debit(due, -2000)])), [
    [due, -900, false],
    [due, -2000, true],
  ])
  assert.deepEqual(missingDebits(state(abo, [debit('2026-09-17', -900)]), '2026-09-30'), [])
})
test('A schedule entered by hand can be settled late with about its amount', () => {
  const [september, october] = ['2026-09-02', '2026-10-02']
  const days = (amounts, dates, rest) => {
    for (const amount of amounts)
      for (const date of dates) {
        const s = state([])
        enter(s, -10000, september)
        assert.deepEqual(left(s, amount, date), rest, date + ' ' + amount)
      }
  }
  days([-10000, -15000, -5000], ['2026-08-28'], [september, october])
  days([-10000, -15000, -5000], ['2026-08-29', '2026-09-06'], [october])
  days([-15100, -4900], ['2026-09-02'], [september, october])
  days([-10000, -11500, -8500], ['2026-09-07', '2026-09-27'], [october])
  days([-11600, -8400], ['2026-09-07', '2026-09-27'], [september, october])
  // From four days before it the next one is meant.
  days([-10000, -15000, -5000], ['2026-09-28'], [september])
  // A reservation that is still open counts today.
  const s = state([], [row('2026-09-07', -15000)])
  enter(s, -10000, due)
  assert.deepEqual(expected(s), [[today, -15000, true]])
})
test('With several contracts the closest amounts find each other', () => {
  const contracts = (pending) => {
    const s = state([], pending)
    const names = { [enter(s, -4500, due)]: 'A', [enter(s, -6000, due)]: 'B' }
    return available(s, today)
      .expected.map((r) => [r.amount, names[r.pending ? r.matchedContract : r.id]])
      .sort((a, b) => b[0] - a[0])
  }
  const orders = (a, b) => [
    [row(due, a), row(due, b)],
    [row(due, b), row(due, a)],
  ]
  for (const [a, b] of [
    [-4700, -6600],
    [-5000, -6000],
    [-4500, -5000],
  ])
    for (const pending of orders(a, b))
      assert.deepEqual(contracts(pending), [
        [a, 'A'],
        [b, 'B'],
      ])
  // A third one finds nothing left, and a single one settles only one of them.
  assert.deepEqual(contracts([...orders(-4700, -6600)[0], row(due, -4800)]), [
    [-4700, 'A'],
    [-4800, undefined],
    [-6600, 'B'],
  ])
  assert.deepEqual(contracts([row(due, -4800)]), [
    [-4800, 'A'],
    [-6000, 'B'],
  ])
  const goesTo = (hold, ...plans) => {
    const s = state([], [hold])
    const ids = plans.map(([amount, start]) => enter(s, amount, start))
    const { matchedContract } = available(s, today).expected.find((r) => r.pending)
    return ids.indexOf(matchedContract)
  }
  // The amount says more than the day, which only decides between equal ones.
  assert.equal(goesTo(row(due, -5900), [-4500, due], [-6000, '2026-09-18']), 1)
  assert.equal(goesTo(row('2026-09-18', -4500), [-4500, '2026-09-15'], [-4500, '2026-09-20']), 1)
})
test('A reservation on the other side of the end counts in one period only', () => {
  const plan = (start) => {
    const s = state([])
    enter(s, -6000, start)
    return { plans: s.plans, cycles: s.cycles }
  }
  const september = '2026-09-28'
  const late = row('2026-10-02', -6300)
  const dueBefore = plan('2026-09-29')
  assert.deepEqual(expected(state([], [], dueBefore), september), [['2026-09-29', -6000, true]])
  assert.deepEqual(expected(state([], [late], dueBefore), september), [])
  assert.equal(likeBooked([], late, september, dueBefore), 0)
  assert.deepEqual(expected(state([], [late], dueBefore), '2026-10-01'), [
    ['2026-10-02', -6300, false],
    ['2026-10-29', -6000, true],
  ])
  // The bank can be early as well.
  const early = row('2026-09-30', -6300)
  const dueAfter = plan('2026-10-01')
  assert.deepEqual(expected(state([], [], dueAfter), september), [])
  assert.deepEqual(expected(state([], [early], dueAfter), september), [['2026-09-30', -6300, true]])
  assert.equal(likeBooked([], early, september, dueAfter), -6300)
  const { points } = forecast(state([], [early], dueAfter), september, 5, 'fixed')
  assert.equal(points.at(-1).balance, 93700)
  const rows = ['2026-07-07', '2026-08-07', '2026-09-07'].map((date) => row(date, -6000))
  assert.deepEqual(expected(state(rows), september), [])
  assert.deepEqual(expected(state(rows, [early]), september), [['2026-09-30', -6300, true]])
  assert.equal(likeBooked(rows, early, september), -12300)
})
test('While the salary is late, reserved debits count and credits wait for their booking', () => {
  const extra = { availableUntil: 'salary' }
  const salary = ['2026-07-10', '2026-08-10'].map((date) =>
    row(date, 200000, 'Testfirma', { note: 'Gehalt' }),
  )
  const rows = [...salary, ...paid(-10000, -10000)]
  assert.equal(available(state(rows, [], extra), today).date, '2026-09-10')
  assert.equal(likeBooked(rows, row(today, -4000, 'Buchladen Muster'), today, extra), 186000)
  assert.equal(likeBooked(rows, row(due, -10800), today, extra), 179200)
  assert.equal(available(state(rows, [row(today, 200000, 'Testfirma')], extra), today).free, 190000)
})
test('A salary that is only reserved ends the period and counts with its booking', () => {
  const salary = (date, amount = 200000, more) =>
    row(date, amount, 'Testfirma', { note: 'Gehalt', ...more })
  const paid = ['2026-07-28', '2026-08-28'].map((date) => salary(date))
  const at = (rows, pending, more, day = '2026-09-24') => {
    const s = state(rows, pending, { availableUntil: 'salary', ...more })
    const { start, date, days, free } = available(s, day)
    return [start.slice(5), date.slice(5), days, free]
  }
  const usual = ['08-28', '09-28', 4, 200000]
  assert.deepEqual(at(paid), usual)
  for (const [date, days] of [
    ['2026-09-24', 0],
    ['2026-09-27', 3],
    ['2026-09-28', 4],
  ])
    assert.deepEqual(at(paid, [salary(date)]), ['08-28', date.slice(5), days, 200000], date)
  // It never makes the period longer, and the booking starts the next one.
  assert.deepEqual(at(paid, [salary('2026-09-30')]), usual)
  assert.equal(at([...paid, salary('2026-09-24')])[0], '09-24')
  // Its partner tells what it is, with a bonus as well. The usual purpose can be missing.
  const plain = (amount, more) => [salary('2026-09-25', amount, { note: '', ...more })]
  assert.deepEqual(at(paid, plain(260000)), ['08-28', '09-25', 1, 200000])
  assert.deepEqual(at(paid, plain(1200, { name: 'Lena Muster' })), ['08-28', '09-28', 4, 201200])
  // Less than half of it is something else, and so is what goes to the employer.
  assert.deepEqual(at(paid, plain(90000)), ['08-28', '09-28', 4, 290000])
  assert.deepEqual(at(paid, plain(-200000)), ['08-28', '09-28', 4, 0])
  // The employer is known beside a second series as well.
  const travel = ['2026-06-10', '2026-07-10', '2026-08-10', '2026-09-10'].map((date) =>
    salary(date, 5000, { note: 'Reisekosten' }),
  )
  assert.deepEqual(at([...paid, ...travel], plain(210000)), ['08-28', '09-25', 1, 205000])
  // One can be booked for a later day already, and another one reserved before.
  const monday = [...paid, salary('2026-09-28')]
  assert.deepEqual(at(monday), usual)
  assert.deepEqual(at(monday, plain(150000)), ['08-28', '09-25', 1, 200000])
  // Without a contract the category has to do, unless the user rejected the partner.
  const first = [salary('2026-08-28')]
  assert.deepEqual(at(first, [salary('2026-09-25')]), ['08-28', '09-25', 1, 200000])
  const rejected = { cycles: { 'musterwerk|1': 0 } }
  const other = [salary('2026-09-25', 50000, { name: 'Musterwerk' })]
  assert.deepEqual(at(first, other), ['08-28', '09-25', 1, 200000])
  assert.deepEqual(at(first, other, rejected), ['08-28', '09-28', 4, 250000])
  // Where nothing tells, the user can.
  const [unclear] = plain(200000, { name: 'Musterwerk' })
  assert.deepEqual(at(first, [unclear]), ['08-28', '09-28', 4, 400000])
  const chosen = { pendingChoices: [{ ...unclear, cat: 'Gehalt' }] }
  assert.deepEqual(at(first, [unclear], chosen), ['08-28', '09-25', 1, 200000])
  // One from a second employer a few days later belongs to the same payday.
  const second = salary('2026-09-07', 50000, { name: 'Musterwerk' })
  assert.deepEqual(at(paid, [second], {}, '2026-09-04'), ['08-28', '09-28', 24, 250000])
  // The calendar month does not depend on the salary.
  assert.deepEqual(at(paid, [salary('2026-09-25')], { availableUntil: 'month' }), [
    '09-01',
    '10-01',
    7,
    200000,
  ])
})
test('A late debit that is reserved with another amount is not missing', () => {
  const rows = ['2026-06-03', '2026-07-03', '2026-08-03'].map((date) => row(date, -10000))
  rows.push(row('2026-07-20', -700))
  assert.deepEqual(
    missingDebits(state(rows), today).map((c) => c.date),
    ['2026-09-03'],
  )
  assert.deepEqual(missingDebits(state(rows, [row('2026-09-07', -10800)]), today), [])
})
test('A reservation names the payment of a contract that it stands for', () => {
  const rows = ['2026-06-03', '2026-07-03', '2026-08-03'].map((date) => row(date, -10000))
  const reserved = (...holds) => {
    const s = state(rows, holds)
    const active = paymentContracts(s, today)
    assert.deepEqual(
      active.map((c) => c.next),
      ['2026-09-03'],
    )
    return [...reservedPayments(s, today, active)].map(([key, r]) => {
      const [id, due] = JSON.parse(key)
      assert.equal(id, active[0].id)
      return [due, r.date, r.amount]
    })
  }
  assert.deepEqual(reserved(), [])
  assert.deepEqual(reserved(row('2026-09-07', -10800)), [['2026-09-03', '2026-09-07', -10800]])
  // What comes shortly before the next date belongs to that one. The earlier payment stays open.
  assert.deepEqual(reserved(row('2026-10-02', -10000)), [['2026-10-05', '2026-10-02', -10000]])
  assert.deepEqual(reserved(row('2026-10-02', -10000), row('2026-09-14', -10000)), [
    ['2026-09-03', '2026-09-14', -10000],
    ['2026-10-05', '2026-10-02', -10000],
  ])
  assert.deepEqual(reserved(row('2026-09-14', -10000, 'Musterwerk')), [])
})
test('What a contract brings takes its category along, whatever it amounts to', () => {
  const s = state([], [row(due, -10800)])
  enter(s, -10000, due, 'Studio Muster', 'Sport')
  const [hold] = scheduledPayments(s, today, due)
  assert.deepEqual([hold.pending, hold.cat, hold.originalDate], [true, 'Sport', due])
  // Only what the user chose for this payment comes first.
  choosePending(s, pendingRows(s, today)[0], 'Geschenke', true)
  assert.equal(scheduledPayments(s, today, due)[0].cat, 'Geschenke')
})
