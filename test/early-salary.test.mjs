// A salary that comes up to two weeks early or late once, for example before Christmas. It counts
// once, and the next one is expected on the usual day.
import test from 'node:test'
import assert from 'node:assert/strict'
import { available, day, month, prepare, setContract } from '../shared/engine.mjs'
import { bankDay } from '../shared/dates.mjs'
import { contracts } from '../shared/contracts.mjs'

const row = (date, name, amount, note = '') => ({ account: 'main', date, name, amount, note })
const salary = (amount, dates, name = 'Testfirma') =>
  dates.map((date) => row(date, name, amount, 'Gehalt'))
const bonus = (date, amount) => ({ ...row(date, 'Testfirma', amount, 'Bonus'), cat: 'Gehalt' })
const paydays = (from, count, dom) =>
  Array.from({ length: count }, (_, i) => bankDay(month(from, i, dom), -1))
const state = (rows, today, more = {}) =>
  prepare({
    accounts: [
      {
        id: 'main',
        name: 'Girokonto',
        kind: 'Girokonto',
        balance: 300000,
        pending: (more.pending || []).map((r) => ({ ...r, pending: true })),
      },
    ],
    cycles: { ...more.cycles },
    plans: { ...more.plans },
    tags: {},
    availableUntil: more.availableUntil || 'month',
    rows: rows
      .filter((r) => r.date <= today)
      .map((r) => ({ ...r }))
      .sort((a, b) => b.date.localeCompare(a.date)),
  })
const days = (from, to) => {
  const all = []
  for (let date = from; date <= to; date = day(date, 1)) all.push(date)
  return all
}
const expected = (s, today) =>
  available(s, today)
    .expected.filter((r) => r.amount > 0)
    .map((r) => r.date + ' ' + r.amount / 100)
// What is expected in the month and when the pay cycle ends. Only changes are listed.
function changes(rows, from, to, more) {
  const list = []
  for (const today of days(from, to)) {
    const due = expected(state(rows, today, more), today).join(', ')
    const { start, date } = available(
      state(rows, today, { ...more, availableUntil: 'salary' }),
      today,
    )
    const now = [due || '-', start + '–' + date].join(' | ')
    if (list.at(-1)?.[1] !== now) list.push([today, now])
  }
  return list
}
// Only what is expected in the month.
const months = (...args) =>
  changes(...args)
    .map(([date, now]) => [date, now.split(' | ')[0]])
    .filter(([, now], i, all) => now !== all[i - 1]?.[1])
// The contract as the user can have it: only recognized, confirmed or entered by hand.
const ways = {
  recognized: () => ({}),
  confirmed: () => ({ cycles: { 'testfirma|1': 1 } }),
  'by hand': (dom) => {
    const s = state([], '2026-01-01')
    setContract(s, null, {
      name: 'Testfirma',
      account: 'main',
      amount: 200000,
      start: month('2026-01-01', 0, dom),
      interval: 1,
      cat: 'Gehalt',
      title: '',
    })
    return { cycles: s.cycles, plans: s.plans }
  },
}

test('A salary at another time counts once and leaves the next one on its usual day', () => {
  for (const [way, choices] of Object.entries(ways))
    for (const dom of [5, 15, 20, 25, 28])
      for (const from of ['2026-03-01', '2026-07-01'])
        for (const by of [-10, -8, -7, 7, 9, 11])
          for (const extra of [false, true]) {
            const due = paydays(from, 9, dom)
            const paid = due.map((d, i) => (i === 5 ? bankDay(day(d, by), by < 0 ? -1 : 1) : d))
            const rows = salary(200000, paid)
            if (extra) rows.push(bonus(bankDay(day(due[3], 11), 1), 150000))
            const more = choices(dom)
            // The days on which something can change.
            const near = (d) => [month(d, 0, 1), day(d, -1), d]
            const turns = [day(paid[5], 6), ...near(due[6]), ...near(due[7])]
            for (const today of [paid[5], ...turns.filter((d) => d > paid[5])]) {
              const where = [way, due[5], paid[5], extra ? 'bonus' : '', today].join(' ')
              // In each month the salaries that came then, and those due then that have not come.
              const inMonth = (d) => d.slice(0, 7) === today.slice(0, 7)
              const open = due.filter((d, i) => paid[i] > today && inMonth(d))
              const came = paid.filter((d) => d <= today && inMonth(d))
              const s = state(rows, today, more)
              const list = open.map((d) => (way === 'by hand' ? month(d, 0, dom) : d) + ' 2000')
              assert.deepEqual(expected(s, today), list, where)
              const sum = (open.length + came.length) * 200000
              assert.equal(available(s, today).free, sum, where)
              // The pay cycle goes on until the next one is due.
              const cycle = available({ ...s, availableUntil: 'salary' }, today)
              const next = due.find((d, i) => paid[i] > today)
              const end = way === 'by hand' ? month(next, 0, dom) : next
              const start = paid.filter((d) => d <= today).at(-1)
              assert.deepEqual([cycle.start, cycle.date, cycle.free], [start, end, 200000], where)
            }
          }
})
test('What else the employer pays around it is neither the salary nor in its way', () => {
  const rows = (...others) => [
    ...salary(200000, [...paydays('2026-06-01', 6, 28), '2026-12-18', '2027-01-28', '2027-02-26']),
    ...others,
  ]
  const calm = [
    ['2026-12-01', '2026-12-28 2000'],
    ['2026-12-18', '-'],
    ['2027-01-01', '2027-01-28 2000'],
    ['2027-01-28', '-'],
    ['2027-02-01', '2027-02-26 2000'],
    ['2027-02-26', '-'],
  ]
  const seen = (list) => months(list, '2026-12-01', '2027-02-27')
  assert.deepEqual(seen(rows()), calm)
  for (const [date, amount] of [
    ['2026-07-10', 150000],
    ['2026-11-13', 50000],
    ['2026-11-13', 150000],
    ['2026-11-13', 400000],
    ['2026-11-27', 150000],
    ['2026-12-10', 120000],
    ['2026-12-21', 150000],
    ['2026-12-28', 90000],
    ['2026-12-28', 4200],
    ['2027-01-07', 31000],
  ])
    assert.deepEqual(seen(rows(bonus(date, amount))), calm, date + ' ' + amount)
})
test('A bonus alone leaves the salary expected', () => {
  const rows = (date, amount) => [
    ...salary(200000, [...paydays('2026-06-01', 7, 28), '2027-01-28']),
    bonus('2026-08-14', 120000),
    bonus(date, amount),
  ]
  for (const date of ['2026-12-10', '2026-12-16', '2026-12-21'])
    for (const amount of [90000, 150000, 260000, 400000]) {
      const list = rows(date, amount)
      for (const today of ['2026-12-23', '2026-12-27'])
        assert.deepEqual(expected(state(list, today), today), ['2026-12-28 2000'], date)
      assert.deepEqual(expected(state(list, '2027-01-02'), '2027-01-02'), ['2027-01-28 2000'], date)
    }
})
test('Another category tells a bonus of about the same amount from the salary', () => {
  const due = paydays('2026-06-01', 6, 28)
  const extra = { ...row('', 'Testfirma', 210000, 'Weihnachtsgeld'), cat: 'Einnahmen' }
  const seen = (date, ...rows) => {
    const span = [[...rows, { ...extra, date }], '2026-12-16', '2027-01-29']
    // The one of the booking counts more than the one of the contract.
    const more = { cycles: { 'testfirma|1': 1 }, plans: { 'testfirma|1': { cat: 'Gehalt' } } }
    assert.deepEqual(months(...span, more), months(...span), date)
    return changes(...span)
  }
  assert.deepEqual(seen('2026-12-14', ...salary(200000, [...due, '2026-12-28', '2027-01-28'])), [
    ['2026-12-16', '2026-12-28 2000 | 2026-11-27–2026-12-28'],
    ['2026-12-28', '- | 2026-12-28–2027-01-28'],
    ['2027-01-01', '2027-01-28 2000 | 2026-12-28–2027-01-28'],
    ['2027-01-28', '- | 2027-01-28–2027-02-26'],
  ])
  // Whether it comes before or after an early salary or on the usual day makes no difference.
  for (const date of ['2026-12-14', '2026-12-22', '2026-12-28'])
    assert.deepEqual(
      seen(date, ...salary(200000, [...due, '2026-12-18', '2027-01-28'])),
      [
        ['2026-12-16', '2026-12-28 2000 | 2026-11-27–2026-12-28'],
        ['2026-12-18', '- | 2026-12-18–2027-01-28'],
        ['2027-01-01', '2027-01-28 2000 | 2026-12-18–2027-01-28'],
        ['2027-01-28', '- | 2027-01-28–2027-02-26'],
      ],
      date,
    )
})
test('Two salaries stay apart if one of them comes early', () => {
  const early = [...paydays('2026-06-01', 6, 28), '2026-12-18', '2027-01-28']
  const other = paydays('2026-06-01', 9, 15)
  for (const [name, amount] of [
    ['Testfirma', 120000],
    ['Testfirma', 190000],
    ['Musterwerk', 200000],
  ]) {
    const rows = [...salary(200000, early), ...salary(amount, other, name)]
    const sum = amount / 100
    assert.deepEqual(
      changes(rows, '2026-12-01', '2027-02-01'),
      [
        ['2026-12-01', `2026-12-15 ${sum}, 2026-12-28 2000 | 2026-11-27–2026-12-15`],
        ['2026-12-15', '2026-12-28 2000 | 2026-12-15–2026-12-28'],
        ['2026-12-18', '- | 2026-12-18–2027-01-15'],
        ['2027-01-01', `2027-01-15 ${sum}, 2027-01-28 2000 | 2026-12-18–2027-01-15`],
        ['2027-01-15', '2027-01-28 2000 | 2027-01-15–2027-01-28'],
        ['2027-01-28', '- | 2027-01-28–2027-02-15'],
        ['2027-02-01', `2027-02-15 ${sum}, 2027-02-26 2000 | 2027-01-28–2027-02-15`],
      ],
      name + ' ' + sum,
    )
  }
})
test('One of two salaries can be a contract entered by hand', () => {
  const early = [...paydays('2026-06-01', 6, 28), '2026-12-18', '2027-01-28']
  for (const amount of [120000, 190000, 200000]) {
    const rows = [...salary(200000, early), ...salary(amount, paydays('2026-06-01', 9, 15))]
    for (const [today, due] of [
      ['2026-12-16', ['2026-12-28 2000']],
      ['2026-12-18', []],
      ['2027-01-04', ['2027-01-28 2000']],
      ['2027-01-16', ['2027-01-28 2000']],
      ['2027-01-28', []],
    ]) {
      const list = expected(state(rows, today, ways['by hand'](28)), today)
      // One of about the same amount belongs to the contract as well.
      const second = amount === 120000 && today === '2027-01-04' ? ['2027-01-15 1200'] : []
      assert.deepEqual(list, [...second, ...due], today + ' ' + amount)
    }
  }
})
test('An early salary can include a bonus', () => {
  const rows = [
    ...salary(200000, [...paydays('2026-06-01', 6, 28), '2027-01-28']),
    ...salary(350000, ['2026-12-18']),
  ]
  assert.deepEqual(changes(rows, '2026-12-17', '2027-01-29'), [
    ['2026-12-17', '2026-12-28 2000 | 2026-11-27–2026-12-28'],
    ['2026-12-18', '- | 2026-12-18–2027-01-28'],
    ['2027-01-01', '2027-01-28 2000 | 2026-12-18–2027-01-28'],
    ['2027-01-28', '- | 2027-01-28–2027-02-26'],
  ])
  // With a bonus before, it can be another one until the salary is late.
  const both = [...rows, bonus('2026-11-13', 150000)]
  for (const today of ['2027-01-02', '2027-01-27'])
    assert.deepEqual(expected(state(both, today), today), ['2027-01-28 2000'], today)
})
test('A salary that ends after an early one is expected once more', () => {
  for (const extra of [[], [bonus('2026-11-05', 150000)]]) {
    const rows = [...salary(200000, [...paydays('2026-06-01', 6, 20), '2026-12-10']), ...extra]
    assert.deepEqual(changes(rows, '2026-12-10', '2027-02-28'), [
      ['2026-12-10', '- | 2026-12-10–2027-01-20'],
      ['2027-01-01', '2027-01-20 2000 | 2026-12-10–2027-01-20'],
      ['2027-02-01', '- | 2026-12-10–2027-01-20'],
    ])
  }
})
test('A payday that changes for good is the new one from the second payment on', () => {
  const old = paydays('2026-04-01', 6, 14)
  const rows = [...salary(200000, [...old, '2026-10-22', '2026-11-20', '2026-12-22'])]
  const until = '2026-09-20'
  for (const extra of [[], [bonus('2026-08-21', 150000)]])
    for (const confirmed of [false, true]) {
      const all = [...rows, ...extra]
      const more = {}
      if (confirmed) {
        const [c] = contracts(state(all, until), until)
        more.cycles = { [c.id]: 1 }
      }
      assert.deepEqual(changes(all, '2026-11-20', '2027-01-02', more), [
        ['2026-11-20', '- | 2026-11-20–2026-12-22'],
        ['2026-12-01', '2026-12-22 2000 | 2026-11-20–2026-12-22'],
        ['2026-12-22', '- | 2026-12-22–2027-01-22'],
        ['2027-01-01', '2027-01-22 2000 | 2026-12-22–2027-01-22'],
      ])
    }
})
test('After the end that the user has chosen, a payment begins something new', () => {
  const rows = salary(200000, [...paydays('2026-06-01', 6, 28), '2026-12-14', '2027-01-14'])
  const plans = { 'testfirma|1': { end: '2026-11-30' } }
  for (const today of ['2026-12-15', '2027-01-15']) {
    const list = contracts(state(rows, today, { plans }), today, { includeEnded: true })
    const ended = list.find((c) => c.id === 'testfirma|1')
    assert.ok(!ended?.rows.some((r) => r.date > '2026-11-30'), today)
  }
})
test('An early salary that is only reserved counts once as well', () => {
  const pending = salary(200000, ['2026-12-18'])
  const today = '2026-12-16'
  for (const [way, choices] of Object.entries(ways))
    for (const extra of [[], [bonus('2026-11-13', 150000)], [bonus('2026-11-27', 150000)]]) {
      const rows = [...salary(200000, paydays('2026-06-01', 6, 28)), ...extra]
      const s = state(rows, today, { ...choices(28), pending })
      assert.deepEqual(expected(s, today), ['2026-12-18 2000'], way)
      assert.equal(available(s, today).free, 200000, way)
    }
  // With a bonus of another amount it stays expected.
  const rows = [
    ...salary(200000, paydays('2026-06-01', 6, 28)),
    ...[bonus('2026-09-14', 120000), bonus('2026-11-13', 120000)],
  ]
  const s = state(rows, today, { pending: [{ ...pending[0], note: 'Bonus', amount: 120000 }] })
  assert.deepEqual(expected(s, today), ['2026-12-18 1200', '2026-12-28 2000'])
})
test('A bonus some days after an early salary belongs to its payday', () => {
  const rows = [
    ...salary(200000, [...paydays('2026-06-01', 6, 28), '2026-12-18', '2027-01-28']),
    bonus('2026-12-22', 150000),
  ]
  const cycle = (today) => {
    const { start, date } = available(state(rows, today, { availableUntil: 'salary' }), today)
    return [start, date]
  }
  assert.deepEqual(cycle('2026-12-18'), ['2026-12-18', '2027-01-28'])
  assert.deepEqual(cycle('2026-12-23'), ['2026-12-22', '2027-01-28'])
  assert.deepEqual(cycle('2027-01-15'), ['2026-12-22', '2027-01-28'])
})
test('A few days of delay do not change the usual day either', () => {
  const late = paydays('2026-03-01', 5, 29)
  late[3] = '2026-07-03'
  const end = (rows) =>
    available(state(rows, rows.at(-1).date, { availableUntil: 'salary' }), rows.at(-1).date).date
  assert.equal(end(salary(200000, late)), '2026-08-28')
  const start = ['2026-11-02', '2026-12-02', '2026-12-31', '2027-02-02', '2027-03-02']
  assert.equal(end(salary(200000, [...start, '2027-04-05', '2027-04-30'])), '2027-06-02')
})
test('The last working day of the month is a steady payday, also after February', () => {
  const rows = salary(200000, ['2026-12-31', '2027-01-29', '2027-02-26', '2027-03-31'])
  assert.deepEqual(changes(rows, '2027-03-01', '2027-04-29'), [
    ['2027-03-01', '2027-03-31 2000 | 2027-02-26–2027-03-31'],
    ['2027-03-31', '- | 2027-03-31–2027-04-30'],
    ['2027-04-01', '2027-04-30 2000 | 2027-03-31–2027-04-30'],
  ])
})
