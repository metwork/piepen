import test from 'node:test'
import assert from 'node:assert/strict'
import {
  available,
  bookingContracts,
  category,
  dropContract,
  freeShare,
  insightBase,
  irregular,
  learn,
  month,
  paymentContracts,
  periodStatement,
  prepare,
  review,
  salaryStarts,
  setContract,
} from '../shared/engine.mjs'
import { special } from '../shared/category-names.mjs'
import { needsReview } from '../shared/classifier.mjs'
import { decidePair } from '../shared/forecast.mjs'

const today = '2026-12-23'
const automatic = (amount) => (amount > 0 ? special.income : special.other)
// Bookings as [date, amount, more], all with the same person unless they say otherwise.
function state(list, extra = {}) {
  const rows = list.map(([date, amount, more]) => ({
    name: 'Alex Beispiel',
    note: '',
    account: 'main',
    date,
    amount,
    ...more,
  }))
  rows.sort((a, b) => b.date.localeCompare(a.date))
  const accounts = [{ id: 'main', name: 'Girokonto', kind: 'Girokonto', balance: 100000 }]
  return prepare({ shopSchema: 10, accounts, rows, tags: {}, cycles: {}, plans: {}, ...extra })
}
const monthly = (from, count, amount = 50000, more) =>
  Array.from({ length: count }, (_, i) => [month(from, -i), amount, more])
// The category of each booking as the interface shows it, by date.
function categories(s, day = today) {
  const contractOf = bookingContracts(s, day, paymentContracts(s, day))
  return Object.fromEntries(s.rows.map((r) => [r.date, category(r, s, contractOf.get(r))]))
}
const count = (s, cat, day) => Object.values(categories(s, day)).filter((c) => c === cat).length
// Finds the only contract and gives it a category.
function choose(s, cat, day = today) {
  const active = paymentContracts(s, day)
  assert.equal(active.length, 1)
  s.plans[active[0].id] = { ...s.plans[active[0].id], cat }
  return active[0]
}

test('The category of a contract reaches its bookings and no others of the person', () => {
  const others = [
    ['2026-12-11', 2300],
    ['2026-11-19', 4100],
    ['2026-09-27', 1700],
    ['2026-10-08', -900],
  ]
  const s = state([...monthly('2026-12-03', 12), ...others])
  assert.equal(choose(s, 'Miete').rows.length, 12)
  assert.equal(count(s, 'Miete'), 12)
  for (const [date, amount] of others) assert.equal(categories(s)[date], automatic(amount))

  // Rules for the person fill the rest. What was chosen for a single booking comes first.
  learn(s, s.rows[0], 'Geschenke')
  learn(
    s,
    s.rows.find((r) => r.amount < 0),
    'Sport',
  )
  s.rows.find((r) => r.date === '2026-05-03').cat = 'Urlaub'
  const shown = categories(s)
  assert.deepEqual(
    ['2026-12-03', '2026-05-03', '2026-12-11', '2026-10-08'].map((d) => shown[d]),
    ['Miete', 'Urlaub', 'Geschenke', 'Sport'],
  )

  // The next payment follows as well, a new one beside it does not.
  const later = state([...monthly('2027-01-03', 13), ...others, ['2027-01-09', 5200]], {
    plans: s.plans,
  })
  assert.equal(count(later, 'Miete', '2027-01-10'), 13)
  assert.equal(categories(later, '2027-01-10')['2027-01-09'], special.income)
})

test('A contract that stopped leaves its category to its bookings', () => {
  for (const sign of [1, -1]) {
    const rent = monthly('2026-06-03', 12, 50000 * sign)
    const s = state(rent)
    assert.equal(bookingContracts(s, today, []).size, 0)
    choose(s, 'Miete', '2026-06-05')
    assert.equal(paymentContracts(s, today).length, 0)
    assert.equal(count(s, 'Miete'), 12)

    // What the person pays later does not belong to it, a last late payment does.
    const more = [
      ['2026-07-21', 50000 * sign],
      ['2026-10-15', 3000 * sign],
      ['2026-12-20', 2000 * sign],
    ]
    const later = state([...rent, ...more], { plans: s.plans })
    assert.equal(paymentContracts(later, today).length, 0)
    const shown = categories(later)
    assert.equal(count(later, 'Miete'), 13)
    for (const [date, amount] of more.slice(1)) assert.equal(shown[date], automatic(amount))
    // Unless the user puts it there.
    const id = Object.keys(s.plans)[0]
    later.rows.find((r) => r.date === '2026-10-15').contractId = id
    assert.equal(categories(later)['2026-10-15'], 'Miete')
  }
})

test('Another payment takes nothing away from a contract and does not get its category', () => {
  const s = state([['2026-12-22', -3000], ...monthly('2026-12-03', 6, -50000)])
  s.plans['alex beispiel|-1'] = { cat: 'Miete' }
  assert.equal(paymentContracts(s, today).length, 1)
  assert.equal(count(s, 'Miete'), 6)
  assert.equal(categories(s)['2026-12-22'], special.other)
})

test('After the end of a contract its bookings stand alone', () => {
  const s = state(monthly('2026-12-03', 12))
  const { id } = choose(s, 'Miete')
  s.plans[id].end = '2026-09-30'
  // Confirmed the contract stays in the list, otherwise it drops out after a while.
  for (const cycles of [{ [id]: 1 }, {}]) {
    s.cycles = cycles
    const shown = categories(s, '2027-03-01')
    assert.deepEqual([shown['2026-09-03'], shown['2026-10-03']], ['Miete', special.income])
    assert.equal(count(s, 'Miete', '2027-03-01'), 9)
  }
})

test('Merged contracts share one category', () => {
  const series = [
    ...monthly('2026-12-03', 6, -1099, { name: 'Musterabo' }),
    ...monthly('2026-12-20', 6, -1099, { name: 'Musterabo' }),
  ]
  // The category of the chosen series wins. Without one the other keeps its own.
  for (const [own, other, expected] of [
    ['Wohnen', 'Urlaub', 'Wohnen'],
    ['', 'Urlaub', 'Urlaub'],
    ['Wohnen', '', 'Wohnen'],
    ['', '', special.other],
  ]) {
    const s = state(series)
    const [keep, joined] = paymentContracts(s, today)
    if (own) s.plans[keep.id] = { cat: own }
    if (other) s.plans[joined.id] = { cat: other }
    decidePair(s, keep, joined, true)
    assert.equal(paymentContracts(s, today).length, 1)
    assert.equal(count(s, expected), 12, own + '/' + other)
  }
})

test('Bookings keep the category when the contract is dropped', () => {
  const s = state(monthly('2026-12-03', 5))
  const { id, rows } = choose(s, 'Miete')
  rows[1].cat = 'Urlaub'
  dropContract(s, id, rows, today)
  assert.deepEqual([s.plans, s.cycles], [{}, { [id]: 0 }])
  assert.equal(paymentContracts(s, today).length, 0)
  assert.deepEqual(Object.values(categories(s)), ['Miete', 'Urlaub', 'Miete', 'Miete', 'Miete'])
  // The local model does not learn from it. Without a category nothing is written.
  assert.ok(rows[0].noTraining && !('noTraining' in rows[1]))
  const plain = state(monthly('2026-12-03', 5))
  dropContract(plain, id, plain.rows, today)
  assert.ok(plain.rows.every((r) => !r.cat && !r.noTraining))
})

test('A category that speaks against a contract no longer removes one with its own', () => {
  // Three purchases in a shop are none, five varying ones in a restaurant neither.
  for (const [name, amounts] of [
    ['C&A', [-2500, -2500, -2500]],
    ['Restaurant Beispiel', [-3000, -4200, -2500, -3900, -2700]],
  ]) {
    const s = state(amounts.map((amount, i) => [month('2026-12-03', -i), amount, { name }]))
    assert.equal(paymentContracts(s, today).length + irregular(s, today, []).length, 0, name)
    s.rows[0].cat = 'Geschenke'
    choose(s, 'Urlaub')
    s.rows[0].cat = ''
    assert.equal(paymentContracts(s, today).length, 1, name)
  }
})

test('Irregular purchases are no suggestion in a category outside of its usual group', () => {
  const name = 'Restaurant Beispiel'
  const amounts = [-3000, -4200, -2500, -3900, -2700]
  const s = state(amounts.map((amount, i) => [month('2026-12-03', -i), amount, { name }]))
  s.labels = { Restaurants: { parent: '' } }
  assert.equal(category(s.rows[0], s), 'Restaurants')
  assert.deepEqual(irregular(s, today, []), [])
})

test('The category of a contract decides what counts as salary', () => {
  const pay = monthly('2026-12-01', 6, 250000, { name: 'Studio Nord', note: 'Lohn' })
  const rent = monthly('2026-12-12', 6)
  const s = state([...pay, ...rent])
  const starts = () => salaryStarts(s, today)
  assert.deepEqual([starts().at(-1), available(s, today).start], ['2026-12-01', '2026-12-01'])
  const [first, second] = paymentContracts(s, today).sort((a, b) => b.amount - a.amount)
  s.plans[first.id] = { cat: 'Sonstige Einnahmen' }
  assert.equal(starts(), null)
  s.plans[second.id] = { cat: special.salary }
  assert.equal(starts().at(-1), '2026-12-12')
  // Also for the months before the contract stopped.
  s.rows = s.rows.filter((r) => r.name !== 'Alex Beispiel' || r.date < '2026-10-01')
  s.plans[first.id] = { cat: special.salary }
  assert.equal(starts().at(-1), '2026-12-01')
  s.plans[first.id] = { cat: 'Sonstige Einnahmen' }
  assert.equal(starts().at(-1), '2026-09-12')
})

test('Evaluations and hints use the category of the contract', () => {
  const s = state([...monthly('2026-12-03', 12, -20000), ['2026-12-11', -2300]], {
    availableUntil: 'month',
  })
  const base = (day) => insightBase(s, day, paymentContracts(s, day))
  const saved = (day, offset = 0) => periodStatement(base(day), offset).saved
  const names = (day) => [...new Set(base(day).entries.map((e) => e.cat))].sort()
  s.plans['alex beispiel|-1'] = { cat: special.savings }
  learn(s, s.rows[0], 'Geschenke')
  assert.deepEqual(names(today), ['Geschenke', special.savings])
  assert.equal(saved(today), 20000)
  // Half a year later the contract is gone. The December before still counts as saved.
  assert.deepEqual(names('2027-06-15'), ['Geschenke', special.savings])
  assert.equal(saved('2027-06-15', -6), 20000)
  // While another payment hides the contract, its savings are no everyday spending.
  const share = (map) =>
    freeShare(s, [], { booked: s.rows, expected: [], excluded: [], free: 2300 }, map)
  assert.equal(share(base('2027-06-15').contractOf), 0.5)
  // The other way round the rule does not reach the contract.
  s.plans['alex beispiel|-1'] = { cat: 'Miete' }
  learn(s, s.rows[0], special.savings)
  assert.equal(saved(today), 2300)

  // Nothing is left to check for bookings of a contract with a category.
  s.tags = {}
  const contractOf = base(today).contractOf
  const open = (map) => review(s, today, map).open.length
  assert.deepEqual([open(), open(contractOf)], [2, 1])
  const [other, rent] = s.rows
  assert.deepEqual(
    [other, rent].map((r) => needsReview(r, s, contractOf.get(r))),
    [true, false],
  )
})

test('Payments that are due or still pending count with their contract', () => {
  const id = 'alex beispiel|-1'
  const plans = { [id]: { cat: 'Miete' } }
  const s = state(monthly('2026-11-27', 6, -20000), { availableUntil: 'month', plans })
  const base = () => insightBase(s, today, paymentContracts(s, today))
  const facts = (list) => list.map((e) => [e.cat, e.contract?.id, e.pending])
  assert.deepEqual(facts(base().due), [['Miete', id, false]])
  s.accounts[0].pending = [
    { name: 'Alex Beispiel', account: 'main', date: '2026-12-24', amount: -20000, pending: true },
  ]
  assert.deepEqual(facts(base().due), [])
  assert.deepEqual(facts(base().during(0)), [['Miete', id, true]])
})

test('A contract entered by hand gives its category to the payments it takes', () => {
  const s = state([...monthly('2026-12-03', 4), ['2026-12-11', 2300]])
  const plan = { name: 'Alex Beispiel', account: 'main', amount: 50000, start: '2026-09-03' }
  setContract(s, null, { ...plan, interval: 1, cat: 'Miete', title: '' })
  assert.equal(count(s, 'Miete'), 4)
  assert.equal(categories(s)['2026-12-11'], special.income)
})
