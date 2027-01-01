// The amount a contract plans as long as nobody has chosen one: the last one or the middle one of
// the last three, whichever leaves less money.
import test from 'node:test'
import assert from 'node:assert/strict'
import { available, month, paymentContracts, prepare } from '../shared/engine.mjs'

const last = '2026-08-16'
const today = '2026-09-14'
// A contract with these amounts, oldest first, as it is planned on that day.
function plan(amounts, { interval = 1, confirmed = true, day = today, ...extra } = {}) {
  const cycles = confirmed ? { ['studio muster|' + Math.sign(amounts[0])]: interval } : {}
  const rows = amounts.map((amount, i) => ({
    account: 'main',
    note: '',
    date: month(last, (i - amounts.length + 1) * interval),
    name: 'Studio Muster',
    amount,
  }))
  const s = prepare({
    accounts: [{ id: 'main', name: 'Girokonto', kind: 'Girokonto', balance: 0 }],
    cycles,
    tags: {},
    availableUntil: 'month',
    rows: rows.reverse(),
    ...extra,
  })
  const contracts = paymentContracts(s, day)
  assert.deepEqual([contracts.length, contracts[0].rows.length], [1, amounts.length])
  return { amount: contracts[0].amount, free: available(s, day).free }
}
// What follows after each list of amounts.
function follows(cases, options) {
  for (const [amounts, next] of cases)
    assert.equal(plan(amounts, options).amount, next, amounts.join(' ') + JSON.stringify(options))
}

test('A single lower debit changes nothing, a second one does', () => {
  for (const interval of [1, 3, 12])
    for (const confirmed of [true, false])
      follows(
        [
          [[-1499, -1499, -1499, -1049], -1499],
          [[-1499, -1499, -1049, -1499], -1499],
          [[-1499, -1499, -1049, -1049], -1049],
          [[-1499, -1499, -1499, -10], -1499],
        ],
        { interval, confirmed },
      )
  // The money is still there only once the lower price is certain.
  assert.equal(plan([-1499, -1499, -1499, -1049]).free, -1499)
  assert.equal(plan([-1499, -1499, -1049, -1049]).free, -1049)
})
test('A higher price counts at once', () => {
  follows([
    [[-1499, -1499, -1499, -1799], -1799],
    [[-1499, -1499, -1799, -1799], -1799],
    // If it was only once, it is over with the next debit.
    [[-1499, -1499, -1799, -1499], -1499],
    [[-7000, -7600, -8200], -8200],
  ])
})
test('Of regular income the lower amount counts', () => {
  follows([
    [[25000, 25000, 25000, 25900], 25000],
    [[25000, 25000, 25900, 25900], 25900],
    [[25000, 25000, 25000, 20000], 20000],
  ])
})
test('Before the third payment the last amount counts', () => {
  follows([
    [[-1499], -1499],
    [[-1499, -1049], -1049],
    [[-1049, -1499], -1499],
  ])
})
test('An amount that somebody has chosen stays', () => {
  const plans = { 'studio muster|-1': { amount: 1200 } }
  for (const amounts of [
    [-1499, -1499, -1499, -1049],
    [-1049, -1049, -1049, -1499],
  ])
    assert.equal(plan(amounts, { plans }).amount, -1200)
})
