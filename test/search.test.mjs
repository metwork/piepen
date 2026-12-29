import test from 'node:test'
import assert from 'node:assert/strict'
import { matchesAmount, matchesSearch } from '../shared/search.mjs'

const row = { date: '2026-05-17', amount: 123450, name: 'Alex', note: 'Anteil Ferienhaus' }
const find = (query, r = row) => matchesSearch(r, r.name + ' ' + r.note, query)

test('The search finds bookings by payee and purpose, word by word', () => {
  assert.ok(find('alex'))
  assert.ok(find('ferienhaus alex'))
  assert.ok(!find('ferienhaus mobilfunk'))
  assert.ok(find(''))
})

test('The search finds bookings by amount in German, English and plain notation', () => {
  for (const query of [
    '1.234,50',
    '1,234.50',
    '1234,50',
    '1234.50',
    '1234,5',
    '+1234,50',
    '1234',
    '1.234€',
    '€1,234',
  ])
    assert.ok(find(query), query)
  assert.ok(!find('-1234,50'))
  assert.ok(!find('1234,51'))
  const phone = { date: '2026-05-04', amount: -2950, name: 'Mobilfunk', note: '' }
  assert.ok(find('29,50', phone))
  assert.ok(find('-29,50', phone))
  assert.ok(find('-€29.50', phone))
  assert.ok(find('mobilfunk 29', phone))
  assert.ok(!find('30', phone))
})

test('The search finds bookings by date', () => {
  for (const query of [
    '17.05.',
    '17.05',
    '17.5.',
    '17.05.2026',
    '17.5.26',
    '17/05',
    '17/05/2026',
    '05/2026',
    '05.2026',
    '2026-05',
    '2026-05-17',
  ])
    assert.ok(find(query), query)
  for (const query of ['18.05.', '17.06.2026', '17.05.2025', '06.2026', '05/17'])
    assert.ok(!find(query), query)
  // A card payment is also found by the day of the purchase.
  assert.ok(find('15.05.', { ...row, purchaseDate: '2026-05-15' }))
})

test('The filter by amount looks at the direction and at the amount without its sign', () => {
  const amounts = [-10000, -5001, -5000, -1, 0, 1, 5000, 10000]
  for (const [direction, kind, from, to, ...expected] of [
    ['', '', , , ...amounts],
    ['out', '', , , -10000, -5001, -5000, -1],
    ['in', '', , , 1, 5000, 10000],
    ['', 'exact', 5000, , -5000, 5000],
    ['in', 'exact', 5000, , 5000],
    // Both ends belong to the range. The other limits leave out the amount itself.
    ['', 'between', 1, 5000, -5000, -1, 1, 5000],
    ['out', 'between', 0, 5000, -5000, -1],
    ['', 'above', 5000, , -10000, -5001, 10000],
    ['', 'below', 5000, , -1, 0, 1],
    ['in', 'below', 5000, , 1],
  ])
    assert.deepEqual(
      amounts.filter((amount) => matchesAmount(amount, { direction, kind, from, to })),
      expected,
      direction + ' ' + kind,
    )
})
