// Payments between two dates of a contract, such as a refund from the employer. They are none of
// its payments and only count on top.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  available,
  day,
  irregular,
  month,
  paymentContracts,
  prepare,
  salaryStarts,
  setContract,
} from '../shared/engine.mjs'
import { incomePeriod } from '../shared/contracts.mjs'
import { missingDebits } from '../shared/forecast.mjs'

const row = (date, name, amount, more) => ({
  account: 'main',
  note: '',
  date,
  name,
  amount,
  ...more,
})
const paid = (name, amount, last, interval = 1, count = 6) =>
  Array.from({ length: count }, (_, i) => row(month(last, -i * interval), name, amount))
const rent = paid('Vermieter Muster', -50000, '2026-08-25')
const wages = paid('Testfirma', 240000, '2026-08-28').map((r) => ({ ...r, cat: 'Gehalt' }))
const ids = { rent: 'vermieter muster|-1', wages: 'testfirma|1' }
const state = (rows, extra) =>
  prepare({
    accounts: [{ id: 'main', name: 'Girokonto', kind: 'Girokonto', balance: 0 }],
    cycles: {},
    tags: {},
    availableUntil: 'month',
    rows: rows.map((r) => ({ ...r })).sort((a, b) => b.date.localeCompare(a.date)),
    ...structuredClone(extra),
  })
// The next payment of each contract. Only a confirmed one has a lasting identifier.
const next = (s, today) =>
  paymentContracts(s, today).map((c) => [c.next, c.amount, c.rows.length, s.cycles[c.id] && c.id])
const days = (from, to) => {
  const all = []
  for (let date = from; date <= to; date = day(date, 1)) all.push(date)
  return all
}
// Everything stays as without the other payment, which only counts on top.
function onTop(rows, other, today, extra) {
  const [without, beside] = [state(rows, extra), state([...rows, other], extra)]
  const label = [other.date, other.amount, today].join(' ')
  assert.deepEqual(next(beside, today), next(without, today), label)
  if (today === other.date) assert.equal(next(beside, today).length, 1, label)
  const { free, start } = available(without, today)
  const more = other.date >= start ? other.amount : 0
  assert.equal(available(beside, today).free, free + more, label)
  const missing = (s) => missingDebits(s, today).map((e) => [e.date, e.amount])
  assert.deepEqual(missing(beside), missing(without), label)
}

test('A payment between two dates leaves the rent and the salary expected', () => {
  for (const [rows, id, due, amounts] of [
    [rent, ids.rent, '2026-09-25', [-1700, -20000, -70000, -120000]],
    [wages, ids.wages, '2026-09-28', [8000, 110000]],
  ])
    for (const cycles of [{}, { [id]: 1 }])
      for (const amount of amounts)
        for (const date of ['2026-09-01', '2026-09-08', '2026-09-13', '2026-09-19']) {
          const other = row(date, rows[0].name, amount)
          // It is still true while the usual payment is late or missing.
          for (const today of days(date, day(due, 20))) onTop(rows, other, today, { cycles })
          const all = [row(due, rows[0].name, rows[0].amount, { cat: rows[0].cat }), ...rows]
          for (const today of [due, day(due, 10), day(due, 25)])
            onTop(all, other, today, { cycles })
        }
})
test('It does not matter how long a contract pauses between its payments', () => {
  for (const interval of [2, 3, 6, 12]) {
    const rows = paid('Testversicherung', -30000, '2026-06-10', interval, 4)
    const due = month('2026-06-10', interval)
    for (const cycles of [{}, { 'testversicherung|-1': interval }])
      for (let date = '2026-06-20'; date < day(due, -5); date = day(date, 9))
        for (const amount of [-2500, -45000]) {
          const other = row(date, 'Testversicherung', amount)
          for (const today of [date, day(due, -1), day(due, 5), day(due, 20)])
            onTop(rows, other, today, { cycles })
          onTop([row(due, 'Testversicherung', -30000), ...rows], other, day(due, 20), { cycles })
        }
  }
})
test('A regular series can also be short, have gaps or different amounts', () => {
  const bills = [-4100, -4700, -5200].map((n, i) => row(month('2026-06-25', i), 'Testdienst', n))
  const cycles = { 'testdienst|-1': 1 }
  for (const [rows, extra] of [
    [rent.slice(0, 2)],
    [bills],
    [bills.slice(1), { cycles }],
    [bills.filter((r) => r.date !== '2026-07-25'), { cycles }],
    [bills.slice(-1), { cycles }],
    [[...rent.slice(1), row('2026-08-20', 'Vermieter Muster', -50000)]],
  ])
    for (const amount of [-1700, -30000]) {
      const other = row('2026-09-14', rows[0].name, amount)
      for (const today of days('2026-09-14', '2026-09-25')) onTop(rows, other, today, extra)
    }
  // Two payments can lie in the same month, or none in one.
  for (const [date, ...dates] of [
    ['2026-08-21', '2026-05-01', '2026-06-01', '2026-07-01', '2026-07-31'],
    ['2026-09-23', '2026-05-29', '2026-06-29', '2026-07-30', '2026-09-01'],
  ]) {
    const rows = dates.map((d) => row(d, 'Vermieter Muster', -50000))
    onTop(rows, row(date, 'Vermieter Muster', -1700), date)
  }
  // Any amounts on two such dates are no series yet.
  const paidTo = Object.entries({
    '2026-04-24': -5500,
    '2026-05-29': -2000,
    '2026-07-05': -8500,
    '2026-08-02': -4500,
    '2026-09-14': -1500,
  }).map(([date, amount]) => row(date, 'Jonas Muster', amount))
  assert.deepEqual(next(state(paidTo), '2026-09-20'), [])
})
// The next date of the first contract, the amount of its latest payment and how many it has.
const latest = (s, today) => {
  const [c] = paymentContracts(s, today)
  return [c.next, c.rows[0].amount, c.rows.length]
}
// The same with one more payment to a confirmed contract.
const told = (rows, date, amount, today = date) => {
  const { name } = rows[0]
  const cycles = { [name.toLowerCase() + '|' + Math.sign(amount)]: 1 }
  return latest(state([...rows, row(date, name, amount)], { cycles }), today)
}
test('At least half of the amount near its date is the payment of the contract', () => {
  const open = ['2026-09-25', -50000, 6]
  for (const amount of [-25000, -65000, -200000]) {
    assert.deepEqual(told(rent, '2026-09-19', amount), open)
    assert.deepEqual(told(rent, '2026-09-20', amount), ['2026-10-25', amount, 7])
    // After its date it is just late.
    for (const date of ['2026-09-25', '2026-09-30', '2026-10-12'])
      assert.deepEqual(told(rent, date, amount).slice(1), [amount, 7])
  }
  for (const date of ['2026-09-20', '2026-09-25', '2026-09-30']) {
    assert.deepEqual(told(rent, date, -24900), open)
    assert.deepEqual(told(rent, date, -24900, '2026-10-01').slice(1), [-24900, 7])
  }
  // The usual amount belongs to it on any day.
  for (const date of ['2026-09-13', '2026-09-19'])
    assert.deepEqual(told(rent, date, -50000), ['2026-10-25', -50000, 7])
})
test('Without the usual payment a contract follows two payments at its interval', () => {
  const cycles = { [ids.rent]: 1 }
  // The amount of the second one does not matter.
  for (const [first, second, ...dates] of [
    [-65000, -65000, '2026-10-09', '2026-10-14', '2026-10-19'],
    [-1700, -1700, '2026-10-09', '2026-10-14', '2026-10-19'],
    [-30000, -50000, '2026-10-14', '2026-10-19'],
  ]) {
    const other = row('2026-09-14', 'Vermieter Muster', first)
    for (const date of dates) {
      onTop(rent, other, day(date, -1), { cycles })
      assert.deepEqual(told([...rent, other], date, second).slice(1), [second, 8])
    }
  }
  // Six days later is another date.
  const twice = ['2026-09-14', '2026-10-20'].map((d) => row(d, 'Vermieter Muster', -1700))
  onTop([...rent, twice[0]], twice[1], '2026-10-20', { cycles })
  onTop(rent, twice[0], '2026-10-20', { cycles })
})
test('Less than half of the amount near its date only replaces a payment that does not come', () => {
  const small = row('2026-09-20', 'Vermieter Muster', -1700)
  const later = (date, amount) => told([...rent, small], date, amount, '2026-10-12').slice(1)
  // The usual one can come two weeks late, within five days also with another amount.
  for (const date of ['2026-09-21', '2026-09-30', '2026-10-01', '2026-10-10'])
    assert.deepEqual(later(date, -50000), [-50000, 7])
  assert.deepEqual(later('2026-09-30', -65000), [-65000, 7])
  for (const [date, amount] of [
    ['2026-10-11', -50000],
    ['2026-10-01', -65000],
    ['2026-10-03', -1200],
  ])
    assert.deepEqual(later(date, amount), [-1700, 7])
  // If one is missing, the next date counts.
  const next = row('2026-10-22', 'Vermieter Muster', -1700)
  onTop(rent, next, '2026-10-30', { cycles: { [ids.rent]: 1 } })
  assert.deepEqual(told(rent, next.date, -1700, '2026-10-31'), ['2026-11-25', -1700, 7])
})
const debit = (date, amount, more) => row(date, 'Spotify', amount, more)
test('However small, the debit of a subscription near its date is its payment', () => {
  const abo = paid('Spotify', -2000, '2026-08-20')
  const behind = { name: 'PayPal Europe', note: 'Ihr Einkauf bei Spotify' }
  const id = 'spotify|-1'
  for (const [rows, cycles, from, to] of [
    // Four days are the limit for a contract that nobody has confirmed.
    [abo, {}, '2026-09-16', '2026-09-24'],
    [abo, { [id]: 1 }, '2026-09-15', '2026-09-25'],
    [abo.map((r) => ({ ...r, ...behind })), { [id]: 1 }, '2026-09-15', '2026-09-25'],
    // It can have paused for a month.
    [paid('Spotify', -2000, '2026-07-20'), { [id]: 1 }, '2026-09-15', '2026-09-25'],
  ])
    for (const amount of [-10, -900]) {
      const small = (date) => ({ ...rows[0], date, amount })
      for (const date of ['2026-09-14', '2026-09-26']) onTop(rows, small(date), date, { cycles })
      for (const date of days(from, to)) {
        const s = state([...rows, small(date)], { cycles })
        for (const today of [date, '2026-10-01']) {
          const [c, more] = paymentContracts(s, today)
          assert.deepEqual([c.id, more], [id, undefined], date)
          const [next, ...paid] = latest(s, today)
          assert.deepEqual([next.slice(0, 7), ...paid], ['2026-10', amount, 7], date)
        }
        assert.equal(available(s, date).free, amount, date)
        assert.deepEqual(missingDebits(s, '2026-10-01'), [], date)
      }
    }
})
test('Beside something else from the provider or the usual debit a small one is no payment', () => {
  const id = 'spotify|-1'
  const small = debit('2026-09-19', -900)
  for (const [interval, last, before] of [
    [1, '2026-08-20', '2026-07-05'],
    [3, '2026-06-20', '2026-05-05'],
  ])
    for (const cycles of [{}, { [id]: interval }]) {
      const rows = paid('Spotify', -2000, last, interval)
      const other = debit(before, -500)
      const found = (more, today) =>
        latest(state([...rows, { ...other, ...more }, small], { cycles }), today).slice(1)
      for (const today of days(small.date, '2026-09-25'))
        onTop([...rows, other], small, today, { cycles })
      assert.deepEqual(found({}, '2026-09-26'), [-900, 7])
      // What the user has added to the contract is nothing else.
      if (cycles[id]) assert.deepEqual(found({ contractId: id }, small.date), [-900, 8])
      // The usual one can come up to two weeks late.
      for (const date of ['2026-09-16', '2026-09-22', '2026-10-05'])
        for (const today of [date > small.date ? date : small.date, '2026-10-10'])
          onTop([...rows, debit(date, -2000)], small, today, { cycles })
    }
})
test('A payment assigned by hand can be the usual one', () => {
  const other = row('2026-09-22', 'Vermieter Muster', -1700)
  const moved = row('2026-09-25', 'Hausverwaltung Muster', -50000, { contractId: ids.rent })
  const cycles = { [ids.rent]: 1 }
  for (const today of ['2026-09-26', '2026-10-20'])
    onTop([...rent, moved], other, today, { cycles })
})
test('What lies between the payments of a rejected series is not suggested either', () => {
  const rows = paid('Testversicherung', -30000, '2026-08-24', 3)
  const others = ['2026-03-22', '2026-07-04', '2026-07-27'].map((date) =>
    row(date, 'Testversicherung', -2500),
  )
  const s = state([...rows, ...others], {
    cycles: { ['testversicherung|-1|' + rows.at(-1).date + '|-30000']: 0 },
  })
  assert.deepEqual(irregular(s, '2026-09-20', paymentContracts(s, '2026-09-20')), [])
})

const period = (rows, today, extra) => {
  const { start, date } = incomePeriod(state(rows, { availableUntil: 'salary', ...extra }), today)
  return [start, date]
}
test('Less than half of the salary from the employer starts no pay period', () => {
  const salary = { cat: 'Gehalt' }
  for (const cycles of [{}, { [ids.wages]: 1 }]) {
    const on = (date, amount, more, today = date) =>
      period([...wages, row(date, 'Testfirma', amount, more)], today, { cycles })
    for (const more of [{}, salary])
      for (const date of ['2026-08-30', '2026-09-10', '2026-09-18', '2026-09-27'])
        for (const today of days(date, '2026-10-03'))
          assert.deepEqual(on(date, 8000, more, today), ['2026-08-28', '2026-09-28'], date + today)
    // More than that does, and so does a salary from someone else.
    assert.equal(on('2026-09-10', 119900, salary)[0], '2026-08-28')
    assert.equal(on('2026-09-10', 120000, salary)[0], '2026-09-10')
    const second = row('2026-09-10', 'Musterwerk', 8000, salary)
    assert.equal(period([...wages, second], '2026-09-10', { cycles })[0], '2026-09-10')
  }
})
test('A salary that was much lower or gets much lower starts its pay periods', () => {
  const rows = wages.map((r, i) => ({ ...r, amount: i < 3 ? 240000 : 90000 }))
  const extra = { availableUntil: 'salary', cycles: { [ids.wages]: 1 } }
  const dates = rows.map((r) => r.date).sort()
  assert.deepEqual(salaryStarts(state(rows, extra), '2026-09-10'), dates)
  const lower = [...wages, row('2026-09-28', 'Testfirma', 90000, { cat: 'Gehalt' })]
  assert.equal(period(lower, '2026-10-03', extra)[0], '2026-08-28')
  assert.deepEqual(period(lower, '2026-10-04', extra), ['2026-09-28', '2026-10-28'])
})
test('A salary with a bonus can come two weeks early', () => {
  assert.equal(told(wages, '2026-09-16', 400000)[0], '2026-10-28')
  const yearly = paid('Testfirma', 300000, '2025-12-15', 12, 3)
  const count = (date, cat, plan) => {
    const rows = [...yearly, row(date, 'Testfirma', 400000)].map((r) => ({ ...r, cat }))
    const extra = { cycles: { [ids.wages]: 12 }, plans: { [ids.wages]: { cat: plan } } }
    return next(state(rows, extra), date)[0][2]
  }
  // Its bookings or the contract have the category of a salary.
  for (const cats of [
    ['Gehalt', ''],
    ['', 'Gehalt'],
  ])
    assert.deepEqual([count('2026-11-30', ...cats), count('2026-11-29', ...cats)], [4, 3])
  assert.equal(count('2026-11-30', '', ''), 3)
})
test('A new employer can pay something before the first salary', () => {
  const s = state([...wages, row('2026-09-10', 'Musterwerk', 8000, { cat: 'Gehalt' })], {
    availableUntil: 'salary',
  })
  assert.equal(incomePeriod(s, '2026-09-10').start, '2026-09-10')
  setContract(s, null, {
    name: 'Musterwerk',
    account: 'main',
    amount: 260000,
    start: '2026-09-30',
    interval: 1,
    cat: 'Gehalt',
    title: '',
  })
  assert.equal(incomePeriod(s, '2026-09-10').start, '2026-08-28')
})
