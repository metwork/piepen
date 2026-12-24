import test from 'node:test'
import assert from 'node:assert/strict'
import { contracts, prepare } from '../shared/engine.mjs'
import { bankDay, day } from '../shared/dates.mjs'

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
