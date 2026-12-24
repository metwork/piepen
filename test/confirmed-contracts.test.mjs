// Contracts the user has confirmed, beside new ones entered by hand for the same partner.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  contractGroups,
  dropContract,
  month,
  paymentContracts,
  prepare,
  setContract,
} from '../shared/engine.mjs'
import { bankDay } from '../shared/dates.mjs'
import { decidePair } from '../shared/forecast.mjs'

const today = '2026-12-24'
// Payments every month or so, each on a banking day. Several amounts take turns.
const paid = (amount, start, count = 8, interval = 1) =>
  Array.from({ length: count }, (_, i) => ({
    account: 'main',
    name: 'Testfirma',
    note: 'Beitrag',
    amount: -[amount].flat()[i % [amount].flat().length],
    date: bankDay(month(start, i * interval), 1),
  }))
const steady = (count = 8) => paid(4500, '2026-05-18', count)
const varying = (count = 8) =>
  paid([4500, 4720, 4310, 4890, 4400, 4650, 4120, 4560], '2026-05-18', count)
// Bookings with every contract confirmed that Piepen finds in them.
function confirmed(...series) {
  const s = prepare({
    accounts: [{ id: 'main', balance: 0 }],
    rows: series.flat(),
    cycles: {},
    tags: {},
  })
  const ids = paymentContracts(s, today).map((c) => {
    s.cycles[c.id] = c.interval
    s.plans[c.id] = { amount: 0, end: '', dom: 0, title: 'Vertrag über ' + c.amount, cat: '' }
    return c.id
  })
  assert.equal(ids.length, series.length)
  return { s, ids }
}
const enter = (s, amount, start, interval = 1, end) =>
  setContract(s, null, {
    name: 'Testfirma',
    account: 'main',
    amount: -amount,
    start,
    interval,
    cat: '',
    title: 'Neu',
    end,
  })
const written = (rows) => rows.map((r) => r.date + ' ' + r.amount).sort()
const payments = (s, id, at = today) => written(contractGroups(s, at).get(id) || [])
const listed = (s, at = today) =>
  paymentContracts(s, at)
    .map((c) => c.id)
    .sort()

test('A new contract leaves the confirmed ones with the same partner their bookings', () => {
  const other = paid(9000, '2026-02-03', 11)
  const quarterly = paid(3000, '2025-10-10', 5, 3)
  for (const series of [
    [steady()],
    [varying()],
    [steady(), other],
    [varying(), other, quarterly],
  ]) {
    const { s, ids } = confirmed(...series)
    const before = ids.map((id) => payments(s, id))
    for (const amount of [2000, 4500, 4600, 4900, 5700, 9000])
      for (const date of ['2026-12-28', '2027-01-03', '2027-01-14', '2027-01-18', '2027-01-20'])
        for (const interval of [1, 3, 12]) {
          const copy = structuredClone(s)
          const id = enter(copy, amount, date, interval)
          const message = [series.length, amount, date, interval].join(' ')
          const after = ids.map((id) => payments(copy, id))
          assert.deepEqual(after, before, message)
          assert.deepEqual(payments(copy, id), [], message)
          assert.deepEqual(listed(copy), [...ids, id].sort(), message)
        }
  }
})
test('Later payments go to the contract they belong to', () => {
  for (const [old, amount, start, interval] of [
    [steady, 4600, '2027-01-18', 1],
    [steady, 5700, '2027-01-18', 1],
    [steady, 9000, '2027-01-20', 1],
    [steady, 4500, '2027-01-03', 1],
    [varying, 4500, '2027-01-18', 3],
    [(n) => paid(4500, '2025-10-18', n - 3, 3), 4500, '2027-01-18', 12],
  ]) {
    const message = [amount, start, interval].join(' ')
    const before = old(8)
    const { s, ids } = confirmed(before)
    const id = enter(s, amount, start, interval)
    const all = old(14).filter((r) => r.date < '2027-06-24')
    const more = paid(amount, start, 6, interval).filter((r) => r.date < '2027-06-24')
    s.rows.push(...all.slice(before.length), ...more)
    assert.deepEqual(payments(s, ids[0], '2027-06-24'), written(all), message)
    assert.deepEqual(payments(s, id, '2027-06-24'), written(more), message)
  }
})
test('Of two equal payments on one day each contract gets one', () => {
  const { s, ids } = confirmed(steady())
  const id = enter(s, 4500, '2027-01-18')
  s.rows.push(...steady(11).slice(8), ...steady(11).slice(8))
  assert.deepEqual(payments(s, ids[0], '2027-03-24'), written(steady(11)))
  assert.deepEqual(payments(s, id, '2027-03-24'), written(steady(11).slice(8)))
})
test('Without payments of its own a new contract gets none of the confirmed one', () => {
  for (const [amount, start] of [
    [4500, '2027-01-18'],
    [4600, '2027-01-20'],
    [4600, '2025-06-18'],
    [4900, '2026-05-18'],
    [4600, '2026-09-20'],
  ]) {
    const { s, ids } = confirmed(steady())
    const id = enter(s, amount, start)
    s.rows.push(...steady(12).slice(8))
    assert.deepEqual(payments(s, ids[0], '2027-04-24'), written(steady(12)), amount + ' ' + start)
    assert.deepEqual(payments(s, id, '2027-04-24'), [], amount + ' ' + start)
  }
})
test('Once only the new contract is still paid, it gets all of it', () => {
  for (const [amount, start, interval] of [
    [6500, '2027-01-20', 1],
    [6500, '2027-01-20', 3],
    [4500, '2027-01-28', 1],
  ]) {
    const { s, ids } = confirmed(steady())
    const id = enter(s, amount, start, interval)
    const more = paid(amount, start, 5, interval).filter((r) => r.date < '2027-05-24')
    s.rows.push(...more)
    assert.deepEqual(payments(s, ids[0], '2027-05-24'), written(steady()), amount + ' ' + start)
    assert.deepEqual(payments(s, id, '2027-05-24'), written(more), amount + ' ' + start)
  }
})
test('A first date long ago does not mix up later payments', () => {
  for (const [amount, start] of [
    [4600, '2026-10-18'],
    [4600, '2025-05-18'],
    [5300, '2025-05-18'],
  ]) {
    const { s, ids } = confirmed(steady())
    const id = enter(s, amount, start)
    const more = paid(amount, '2027-01-18', 4)
    s.rows.push(...steady(12).slice(8), ...more)
    assert.deepEqual(payments(s, ids[0], '2027-04-24'), written(steady(12)), amount + ' ' + start)
    assert.deepEqual(payments(s, id, '2027-04-24'), written(more), amount + ' ' + start)
  }
  // Beside a second one, a contract is known by its first payment, so this one stays as well.
  const { s, ids } = confirmed(steady(), paid(9000, '2026-02-03', 11))
  const id = enter(s, 4500, '2025-05-18')
  const old = ids.find((id) => id.endsWith('|-4500'))
  s.rows.push(...steady(12).slice(8), ...steady(12).slice(8))
  assert.deepEqual(payments(s, old, '2027-04-24'), written(steady(12)))
  assert.deepEqual(payments(s, id, '2027-04-24'), written(steady(12).slice(8)))
})
test('A salary keeps its bookings beside another income from the same partner', () => {
  const salary = paid(-250000, '2026-05-28', 11)
  const { s, ids } = confirmed(salary.slice(0, 7))
  const id = enter(s, -240000, '2027-01-28')
  const more = paid(-240000, '2027-01-28', 3)
  s.rows.push(...salary.slice(7), ...more)
  assert.deepEqual(payments(s, ids[0], '2027-03-30'), written(salary))
  assert.deepEqual(payments(s, id, '2027-03-30'), written(more))
})
test('What a confirmed contract had besides its rhythm moves to the new one it fits', () => {
  for (const [first, start, interval] of [
    // Twice in one month, whether the user enters the date of that payment or the next one.
    [paid(4600, '2026-12-03', 1), '2026-12-03', 1],
    [paid(4600, '2026-12-03', 1), '2027-01-03', 1],
    // The same day, but moved by a weekend.
    [paid(4600, '2026-10-18', 1), '2027-01-18', 3],
    // Long before all others.
    [paid(4600, '2026-01-18', 1), '2027-01-18', 12],
    [paid(4600, '2025-01-18', 2, 12), '2027-01-18', 12],
  ]) {
    const { s, ids } = confirmed(steady())
    s.rows.push(...first)
    const message = first[0].date + ' ' + start
    assert.deepEqual(payments(s, ids[0]), written([...steady(), ...first]), message)
    const id = enter(s, 4600, start, interval)
    assert.deepEqual(payments(s, ids[0]), written(steady()), message)
    assert.deepEqual(payments(s, id), written(first), message)
  }
})
test('A booking without a contract goes to the new one with its amount', () => {
  // It is in a gap of the confirmed contract, but too late and too high to be counted to it.
  const rows = steady().filter((r) => !r.date.startsWith('2026-07'))
  const other = paid(5300, '2026-07-24', 1)
  const { s, ids } = confirmed([...rows, ...other, ...paid(1200, '2026-09-28', 1)])
  assert.deepEqual(payments(s, ids[0]), written(rows))
  const id = enter(s, 5300, '2027-01-09')
  assert.deepEqual(payments(s, ids[0]), written(rows))
  assert.deepEqual(payments(s, id), written(other))
})
test('After its end a contract has no claim to payments', () => {
  const ended = confirmed(steady())
  ended.s.plans[ended.ids[0]].end = '2026-12-31'
  const next = enter(ended.s, 4500, '2027-01-18')
  ended.s.rows.push(...steady(12).slice(8))
  assert.deepEqual(payments(ended.s, ended.ids[0], '2027-04-24'), written(steady()))
  assert.deepEqual(payments(ended.s, next, '2027-04-24'), written(steady(12).slice(8)))

  // The new contract ends, and the price of the confirmed one rises to the same amount.
  const { s, ids } = confirmed(steady())
  const id = enter(s, 4600, '2027-01-18', 1, '2027-02-28')
  const raised = paid(4600, '2027-03-18', 2)
  s.rows.push(...steady(10).slice(8), ...paid(4600, '2027-01-18', 2), ...raised)
  assert.deepEqual(payments(s, ids[0], '2027-04-24'), written([...steady(10), ...raised]))
  assert.deepEqual(payments(s, id, '2027-04-24'), written(paid(4600, '2027-01-18', 2)))
})
test('A new contract still takes over what nobody has confirmed', () => {
  for (const cycle of [undefined, 0]) {
    const { s, ids } = confirmed(steady())
    delete s.plans[ids[0]]
    if (cycle === 0) s.cycles[ids[0]] = 0
    else delete s.cycles[ids[0]]
    const id = enter(s, 4500, '2027-01-18')
    assert.deepEqual(payments(s, id), written(steady()))
    assert.deepEqual(listed(s), [id])
  }
})
test('Joined contracts share their payments, whichever was chosen', () => {
  for (const chosen of [0, 1]) {
    const { s, ids } = confirmed(steady())
    // The new contract has the date on which the bank books from now on.
    const id = enter(s, 4500, '2027-01-25')
    const pair = [ids[0], id].map((id) => paymentContracts(s, today).find((c) => c.id === id))
    decidePair(s, pair[chosen], pair[1 - chosen], true)
    const later = paid(4500, '2027-01-25', 4)
    s.rows.push(...later)
    const list = paymentContracts(s, '2027-04-28')
    assert.deepEqual(
      list.map((c) => c.id),
      [pair[chosen].id],
    )
    assert.deepEqual(written(list[0].rows), written([...steady(), ...later]))
    // The next date follows from the payments the chosen one has itself.
    const own = payments(s, pair[chosen].id, '2027-04-28')
    assert.deepEqual(own.slice(-4), written(later))
  }
})
test('Deleting a contract leaves the other confirmed ones', () => {
  const { s, ids } = confirmed(steady(), paid(9000, '2026-02-03', 11))
  const before = ids.map((id) => payments(s, id))
  const id = enter(s, 2000, '2026-10-10')
  const own = paid(2000, '2026-10-10', 3)
  s.rows.push(...own)
  assert.deepEqual(payments(s, id), written(own))
  dropContract(s, id, own, today)
  // Its payments do not come back as another contract.
  assert.deepEqual(listed(s), [...ids].sort())
  const after = ids.map((id) => payments(s, id))
  assert.deepEqual(after, before)
  // Those that nobody has confirmed stay as well.
  for (const id of ids) delete s.cycles[id]
  assert.deepEqual(listed(s), [...ids].sort())
})
test('A contract with an unreadable date does not get in the way of the others', () => {
  const { s, ids } = confirmed(steady())
  const id = enter(s, 9000, '2027-01-03')
  for (const start of ['', '2027-02-31']) {
    s.plans[id].start = start
    assert.deepEqual(payments(s, ids[0]), written(steady()))
    assert.ok(listed(s).includes(ids[0]))
  }
})
