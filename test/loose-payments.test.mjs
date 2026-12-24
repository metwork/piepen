// Payments outside of all contracts. What the user decides about one says nothing about the others.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  beginContract,
  bookingContracts,
  category,
  dropContract,
  irregular,
  leaveAccount,
  looseId,
  month,
  paymentContracts,
  prepare,
  setContract,
} from '../shared/engine.mjs'
import { decidePair } from '../shared/forecast.mjs'

const today = '2026-12-20'
const row = (date, amount, name = 'Musterwerk', more) => ({
  account: 'main',
  note: '',
  date,
  name,
  amount,
  ...more,
})
const series = (from, count, amount, name, step = 1) =>
  Array.from({ length: count }, (_, i) => row(month(from, -i * step), amount, name))
const state = (rows, { cycles, plans } = {}) =>
  prepare({
    accounts: [
      { id: 'main', name: 'Girokonto', kind: 'Girokonto', balance: 0 },
      { id: 'other', name: 'Visa', kind: 'Girokonto', balance: 0 },
    ],
    cycles: { ...cycles },
    plans: structuredClone(plans || {}),
    tags: {},
    rows: rows.map((r) => ({ ...r })).sort((a, b) => b.date.localeCompare(a.date)),
  })
const active = (s, day = today) => paymentContracts(s, day)
// The contracts as name, amount, interval and number of payments, by amount.
const listed = (s, day, except) =>
  active(s, day)
    .filter((c) => c.id !== except)
    .map((c) => [c.name, c.amount, c.interval, c.rows.length])
    .sort((a, b) => a[1] - b[1])
const contractOf = (s, r, day = today) => active(s, day).find((c) => c.rows.includes(r))
const isLoose = (s, r, day = today) => !bookingContracts(s, day, active(s, day)).has(r)
// The payment on a day. Of two equal ones it is the one outside of all contracts.
function find(s, date, amount) {
  const list = s.rows.filter((r) => r.date === date && r.amount === amount)
  return list.find((r) => isLoose(s, r)) || list[0]
}
// What the window of a booking does. Without an interval the booking is no contract.
function choose(s, r, interval, day = today) {
  const id = looseId(s, r, active(s, day))
  if (interval) beginContract(s, id, r, interval, day)
  else dropContract(s, id, [], day)
  return id
}
const base = 'musterwerk|-1'
// Two contracts with one partner. The settings of the first one have no date.
const two = () => [...series('2026-12-03', 6, -2000), ...series('2026-12-14', 6, -9000)]
const named = {
  cycles: { [base]: 1, [base + '|2026-07-14|-9000']: 1 },
  plans: { [base]: { title: 'Erster' }, [base + '|2026-07-14|-9000']: { title: 'Zweiter' } },
}
const both = [
  ['Zweiter', -9000, 1, 6],
  ['Erster', -2000, 1, 6],
]

test('A payment beside contracts begins one of its own and leaves them as they are', () => {
  for (const [settings, before] of [
    [named, both],
    [{}, both.map(([, ...rest]) => ['Musterwerk', ...rest])],
  ])
    for (const [date, amount, interval] of [
      ['2026-12-19', -4500, 1],
      // Before the first payment of both, or with the amount and nearly the day of one.
      ['2026-05-28', -4500, 12],
      ['2026-12-01', -2100, 1],
      ['2026-10-22', -9000, 6],
      // Paid twice on one day.
      ['2026-12-03', -2000, 1],
      ['2026-07-03', -2000, 12],
    ]) {
      const s = state([...two(), row(date, amount)], settings)
      const known = JSON.stringify([s.cycles, s.plans])
      const r = find(s, date, amount)
      assert.ok(isLoose(s, r))
      assert.deepEqual(listed(s), before)
      // First the user says that it is none, which changes nothing.
      const id = choose(s, r, 0)
      assert.deepEqual([s.cycles[id], listed(s)], [0, before])
      assert.equal(choose(s, r, interval), id)
      assert.deepEqual(contractOf(s, r).rows, [r])
      assert.deepEqual(listed(s, today, id), before)
      delete s.cycles[id]
      assert.equal(JSON.stringify([s.cycles, s.plans]), known)
    }
})
test('An unconfirmed contract keeps what fits the new one as well', () => {
  const quarterly = ['2026-03-17', '2026-06-16', '2026-09-15', '2026-12-17']
  const others = [row('2026-07-21', -700), row('2026-09-20', -700), row('2026-12-16', -2200)]
  const s = state([...quarterly.map((date) => row(date, -1500)), ...others])
  const before = listed(s)
  assert.equal(before.length, 2)
  const id = choose(s, find(s, '2026-07-21', -700), 3)
  assert.deepEqual(listed(s, today, id), before)
})
test('Of two equal payments on one day a confirmed contract keeps its own', () => {
  // The quarterly contract has fewer payments than what the other one could belong to.
  const paid = ['2026-12-11', '2026-10-13', '2026-09-11', '2026-09-11', '2026-06-10']
  const s = state(paid.map((date) => row(date, -2000)))
  const [c] = active(s)
  s.cycles[c.id] = c.interval
  const before = [['Musterwerk', -2000, 3, 2]]
  assert.deepEqual(listed(s), before)
  const r = find(s, '2026-09-11', -2000)
  for (const interval of [0, 1]) assert.deepEqual(listed(s, today, choose(s, r, interval)), before)
})
test('Without other contracts the decision is about all payments to the partner', () => {
  const rows = [row('2026-12-08', -2000), row('2026-06-08', -2000), row('2026-01-20', -7000)]
  const s = state(rows)
  const [r] = s.rows
  assert.deepEqual(listed(s), [])
  assert.equal(choose(s, r, 6), base)
  assert.deepEqual([s.cycles, contractOf(s, r).rows.length], [{ [base]: 6 }, 3])
  // That it is none also keeps later payments from becoming one, until the user says so.
  const none = state([row('2026-10-08', -2000)])
  choose(none, none.rows[0], 0, '2026-10-20')
  assert.deepEqual(none.cycles, { [base]: 0 })
  const later = state(series('2026-12-08', 3, -2000), none)
  assert.deepEqual(listed(later), [])
  assert.equal(choose(later, later.rows[0], 1), base)
  assert.deepEqual(listed(later), [['Musterwerk', -2000, 1, 3]])
  // Payments shortly after each other are no series, so the chosen one stands alone.
  for (const others of [
    [row('2026-12-03', -7000)],
    [row('2026-12-03', -2000)],
    [row('2026-11-27', -2700), row('2026-11-12', -1200), row('2026-10-30', -3100)],
  ]) {
    const uneven = state([row('2026-12-08', -2000), ...others])
    const chosen = find(uneven, '2026-12-08', -2000)
    assert.equal(choose(uneven, chosen, 1), base)
    assert.deepEqual(uneven.cycles, { [base + '|2026-12-08|-2000|own']: 1 })
    assert.deepEqual(contractOf(uneven, chosen).rows, [chosen])
  }
})
test('A decision stays with its payment once the contracts beside it are gone', () => {
  const s = state([...two(), row('2026-11-24', -4500)])
  const r = find(s, '2026-11-24', -4500)
  const id = choose(s, r, 0)
  s.rows = [r]
  assert.equal(looseId(s, r, active(s)), id)
  // The settings of a contract that is over stay as well.
  const ended = { cycles: { [base]: 1 }, plans: { [base]: { title: 'Erster', end: '2026-05-31' } } }
  const over = state([...series('2026-05-03', 6, -2000), row('2026-12-08', -4500)], ended)
  choose(over, over.rows[0], 0)
  assert.deepEqual(over.plans, ended.plans)
  assert.equal(over.cycles[base], 1)
  // So does the name of one that is not recognized at the moment.
  const { plans } = named
  const paused = state([row('2026-12-08', -4500), row('2026-06-25', -2000)], { plans })
  assert.deepEqual(listed(paused), [])
  choose(paused, paused.rows[0], 0)
  assert.deepEqual(paused.plans, plans)
})
test('A contract begun with one payment takes what continues it', () => {
  const at = '2027-01-10'
  for (const [date, amount, joins, interval = 1] of [
    // An earlier one needs about the same amount, a later one half or double of it.
    ['2026-10-24', -4400, true],
    ['2026-10-24', -3000, false],
    ['2026-12-24', -3000, true],
    ['2026-12-24', -8000, true],
    ['2026-12-24', -1000, false],
    ['2026-12-24', -45000, false],
    // What comes too early is something else, unless it is about the same amount.
    ['2026-12-24', -3000, false, 3],
    ['2026-12-24', -4500, true, 3],
  ]) {
    const s = state([...two(), row('2026-11-24', -4500), row(date, amount)], named)
    const r = find(s, '2026-11-24', -4500)
    choose(s, r, interval, at)
    const { rows } = contractOf(s, r, at)
    assert.deepEqual([rows.length, rows.includes(find(s, date, amount))], [1 + joins, joins], date)
  }
})
test('It goes on beside the others and keeps its name', () => {
  const s = state([...two(), row('2026-11-24', -4500), row('2026-11-27', -350)], named)
  const r = find(s, '2026-11-24', -4500)
  s.plans[choose(s, r, 1)] = { title: 'Dritter' }
  const later = [
    row('2026-11-24', -4500, 'Studio Muster'),
    row('2026-12-24', -4500),
    row('2026-12-29', -300),
    row('2027-01-03', -2000),
    row('2027-01-14', -9000),
    row('2027-01-25', -4700),
  ]
  const next = state([...later, ...s.rows], s)
  const expected = [
    ['Zweiter', -9000, 1, 7],
    ['Dritter', -4700, 1, 3],
    ['Erster', -2000, 1, 7],
  ]
  assert.deepEqual(listed(next, '2027-01-28'), expected)
  // It goes on when the user takes out the payment it began with, and so do the others.
  const own = next.rows.filter((x) => x.name === r.name)
  for (const date of [r.date, '2027-01-03']) own.find((x) => x.date === date).contractId = 'none'
  expected[1][3] = 2
  expected[2][3] = 6
  assert.deepEqual(listed(next, '2027-01-28'), expected)
})
test('The settings without a date stay with their contract', () => {
  // The payments of the new contract come first here, with one of somebody else in front.
  const monthly = ['2026-10-05', '2026-11-06', '2026-12-07', '2027-01-06', '2027-02-06']
  const rows = [row('2026-09-13', -3000), row('2026-12-08', -1500)]
  const paid = monthly.map((date) => row(date, -12000))
  const s = state([...paid.slice(0, 3), ...rows], {
    cycles: { [base]: 1 },
    plans: { [base]: { title: 'Erster' } },
  })
  choose(s, find(s, '2026-12-08', -1500), 1)
  const later = [row('2027-01-08', -1500), row('2027-02-08', -1500)]
  assert.deepEqual(listed(state([...paid, ...rows, ...later], s), '2027-02-22'), [
    ['Erster', -12000, 1, 5],
    ['Musterwerk', -1500, 1, 3],
  ])
})
test('A payment that is no contract does not become one with those like it', () => {
  const rejected = state([...two(), row('2026-10-24', -4500)], named)
  const r = find(rejected, '2026-10-24', -4500)
  choose(rejected, r, 0)
  const later = [...two(), r, row('2026-11-24', -4500), row('2026-12-24', -4500)]
  for (const [settings, count] of [
    [named, 3],
    [rejected, 2],
  ])
    assert.equal(listed(state(later, settings), '2026-12-28').length, count)
})
test('A confirmed contract keeps its payments when the new one fills a gap in it', () => {
  const s = state([...two(), row('2026-12-01', -2100)], named)
  const id = choose(s, find(s, '2026-12-01', -2100), 1)
  find(s, '2026-12-03', -2000).contractId = 'none'
  assert.deepEqual(listed(s, today, id), [both[0], ['Erster', -2000, 1, 5]])
  assert.equal(active(s).find((c) => c.id === id).rows.length, 1)
})
test('A contract begun with one payment keeps it whatever the user adds', () => {
  const rows = [...two(), row('2026-10-24', -4400), row('2026-11-24', -4500)]
  const s = state([...rows, row('2026-12-18', -4600)], named)
  const r = find(s, '2026-11-24', -4500)
  const id = choose(s, r, 1)
  // Another contract entered by hand from the same day on.
  const plan = { name: 'Musterwerk', account: 'main', interval: 1, cat: '', title: 'Von Hand' }
  setContract(s, null, { ...plan, amount: -4500, start: r.date })
  assert.equal(contractOf(s, r).id, id)
  assert.deepEqual(
    listed(s).map(([name]) => name),
    ['Zweiter', 'Von Hand', 'Musterwerk', 'Erster'],
  )
  // A payment of another amount that is assigned to it.
  const other = state([...two(), r, row('2026-11-12', -9500, 'Studio Muster')], named)
  other.rows.find((x) => x.name === 'Studio Muster').contractId = id
  other.cycles[id] = 1
  assert.equal(contractOf(other, find(other, r.date, r.amount))?.rows.length, 2)
})
const paypal = 'PayPal Europe S.a.r.l. et Cie S.C.A'
const pay = (shop, r) => ({
  ...r,
  name: paypal,
  note: `1234567890123/PP.1234.PP/. ${shop}, Ihr Einkauf bei ${shop}`,
})
const card = (shop, r, name = 'Adyen N.V.') => ({
  ...r,
  name,
  note: shop && shop + '/Musterweg 1/Musterstadt/DE 15.03.2026 um 12:30:45 Uhr',
})
test('Behind a payment service a decision is about one shop', () => {
  const rows = [
    ...series('2026-12-05', 5, -1500).map((r) => pay('Spotify', r)),
    ...series('2026-12-17', 5, -800).map((r) => pay('Apple Services', r)),
    pay('Testladen', row('2026-12-11', -3000)),
    pay('', row('2026-12-09', -3100)),
  ]
  for (const date of ['2026-12-11', '2026-12-09'])
    for (const interval of [0, 1]) {
      const s = state(rows)
      const before = listed(s)
      assert.equal(before.length, 2)
      const r = s.rows.find((x) => x.date === date)
      const id = choose(s, r, interval)
      assert.match(id, /\|own$/)
      assert.deepEqual(listed(s, today, id), before)
      assert.deepEqual(contractOf(s, r)?.rows, interval ? [r] : undefined)
    }
  // What the same shop collects later belongs to it, among other purchases as well.
  const s = state([card('Studio Muster', row('2026-11-11', -3000))])
  choose(s, s.rows[0], 1, '2026-11-20')
  const later = [
    card('Studio Muster', row('2027-01-11', -3000)),
    card('Testladen', row('2026-12-11', -3000)),
    card('Studio Muster', row('2026-12-12', -3000)),
    card('Buchladen Muster', row('2027-01-12', -3000)),
  ]
  const next = state([...later, ...s.rows], s)
  const [c, ...others] = active(next, '2027-01-15')
  assert.deepEqual(
    [others.length, c.rows.map((r) => r.date)],
    [0, ['2027-01-11', '2026-12-12', '2026-11-11']],
  )
})
test('Dropping one of several contracts leaves the others', () => {
  for (const settings of [{}, named])
    for (const [dropped, kept] of [
      [-2000, -9000],
      [-9000, -2000],
    ]) {
      const s = state([...two(), row('2026-12-10', -700)], settings)
      const c = active(s).find((x) => x.amount === dropped)
      dropContract(s, c.id, c.rows, today)
      const left = (s, day) => listed(s, day).map((x) => [x[1], x[3]])
      assert.deepEqual(left(s), [[kept, 6]])
      // Its next payments do not bring it back.
      const later = [row('2027-01-03', -2000), row('2027-01-14', -9000)]
      assert.deepEqual(left(state([...later, ...s.rows], s), '2027-01-20'), [[kept, 7]])
      // Without the last one there is none left.
      const [last] = active(s)
      dropContract(s, last.id, last.rows, today)
      assert.deepEqual(listed(s), [])
    }
  // A payment of somebody else that the user assigned to it says nothing about that partner.
  const s = state([...two(), ...series('2026-12-08', 4, -800, 'Studio Muster')], named)
  const [assigned] = s.rows.filter((r) => r.name === 'Studio Muster')
  assigned.contractId = base
  dropContract(s, base, active(s).find((c) => c.id === base).rows, today)
  delete assigned.contractId
  assert.deepEqual(listed(s), [both[0], ['Studio Muster', -800, 1, 4]])
  // The same behind a payment service that nothing is known about.
  const unknown = state([
    ...series('2026-12-05', 6, -1500).map((r) => pay('Zeitung Digital', r)),
    ...series('2026-12-17', 6, -800).map((r) => pay('Cloudspeicher Plus', r)),
  ])
  unknown.cycles[looseId(unknown, unknown.rows[0], []).split('|2026')[0]] = 1
  const [first, second] = active(unknown)
  unknown.cycles[second.id] = 1
  dropContract(unknown, first.id, first.rows, today)
  assert.deepEqual(
    active(unknown).map((c) => c.amount),
    [second.amount],
  )
})
test('Dropping a joined contract drops all of its parts', () => {
  for (const settings of [{}, named]) {
    const s = state([...two(), ...series('2026-12-18', 6, -2000)], settings)
    const [a, b] = active(s).filter((c) => c.amount === -2000)
    decidePair(s, a, b, true)
    const joined = active(s).find((c) => c.id === a.id)
    assert.equal(joined.rows.length, 12)
    dropContract(s, joined.id, joined.rows, today)
    assert.deepEqual(
      listed(s).map(([, amount]) => amount),
      [-9000],
    )
  }
})
test('A contract keeps its name and settings when it goes on with another account', () => {
  const moved = (rows, at) => rows.map((r) => (r.date < at ? r : { ...r, account: 'other' }))
  const paid = moved(series('2026-12-03', 8, -2000), '2026-10-01')
  const plan = { title: 'Mein Name', cat: 'Sport' }
  const [first, second] = ['main', 'other'].map((account) =>
    looseId(state([]), { ...paid[0], account }, []),
  )
  assert.deepEqual(
    active(state(paid)).map((c) => c.id),
    [second],
  )
  const check = (s, id, count) => {
    const [c, ...more] = active(s)
    assert.deepEqual([c.id, c.name, c.rows.length, c.account], [id, plan.title, count, 'other'])
    assert.deepEqual([more.length, category(c.rows[0], s, c.id)], [0, 'Sport'])
  }
  const withoutFirst = (s) => {
    leaveAccount(s, 'main', today)
    s.accounts.shift()
    s.rows = s.rows.filter((r) => r.account !== 'main')
    return [s.cycles, s.plans]
  }
  // The settings can come from before or after the change.
  for (const id of [first, second]) {
    const s = state(paid, { cycles: { [id]: 1 }, plans: { [id]: plan } })
    check(s, id, 8)
    // Without the first account they stay with the payments that remain.
    assert.deepEqual(withoutFirst(s), [{ [second]: 1 }, { [second]: plan }])
    check(s, second, 3)
  }
  const confirmed = state(paid, { cycles: { [first]: 1 } })
  assert.deepEqual(withoutFirst(confirmed), [{ [second]: 1 }, {}])
  // The one the user dropped does not come back with either account.
  const s = state(paid, { cycles: { [first]: 1 }, plans: { [first]: plan } })
  dropContract(s, first, active(s)[0].rows, today)
  assert.deepEqual([active(s), s.cycles], [[], { [first]: 0, [second]: 0 }])
  // Two that both have settings stay apart.
  const apart = state(paid, { cycles: { [first]: 1, [second]: 1 } })
  assert.deepEqual(new Set(active(apart, '2026-10-20').map((c) => c.id)), new Set([first, second]))
  // An account that no contract goes on from takes nothing along.
  const other = state([...paid, ...series('2026-12-14', 6, -900, 'Studio Muster')], {
    cycles: { [first]: 1, 'studio muster|-1': 1 },
  })
  leaveAccount(other, 'other', today)
  assert.deepEqual(other.cycles, { [first]: 1, 'studio muster|-1': 1 })
})
test('Card payments in different shops are no contract', () => {
  const [a, b, c] = ['Studio Muster', 'Testladen', 'Buchladen Muster']
  for (const service of ['Adyen N.V.', 'SG VR Payment GmbH'])
    for (const [shops, count] of [
      [[a, b, c, 'Musterwerk'], 0],
      [[a, b, a], 0],
      [[a, a, b, a, b], 0],
      // One shop can be one, also if a purpose does not name it. Beside three payments a single one
      // elsewhere does not matter, nor does what was long ago.
      [[a, a, a], 1],
      [['', a, a], 1],
      [[a, a, b, a], 1],
      [[a, a, a, a, a, a, b, b], 1],
    ]) {
      const s = state(
        shops.map((shop, i) => card(shop, row(month('2026-12-10', -i), -2000 - 30 * i), service)),
      )
      const found = [active(s).length, count ? 0 : irregular(s, today, []).length]
      assert.deepEqual(found, [count, 0], service + ' ' + shops)
    }
})
