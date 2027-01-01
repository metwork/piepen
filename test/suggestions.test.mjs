// Suggestions: payments that may be a contract. What the user answers is about the ones it shows.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  confirmContract,
  dropContract,
  irregular,
  month,
  paymentContracts,
  prepare,
} from '../shared/engine.mjs'

const today = '2026-12-20'
const row = (date, amount, name = 'Musterwerk') => ({
  account: 'main',
  note: '',
  date,
  name,
  amount,
})
const paid = (amount, dates, name) => dates.map((date) => row(date, amount, name))
const monthly = (from, count, amount, name) =>
  Array.from({ length: count }, (_, i) => row(month(from, -i), amount, name))
const state = (rows, { cycles, plans } = {}) =>
  prepare({
    accounts: [{ id: 'main', name: 'Girokonto', kind: 'Girokonto', balance: 0 }],
    cycles: { ...cycles },
    plans: structuredClone(plans || {}),
    tags: {},
    rows: rows.map((r) => ({ ...r })).sort((a, b) => b.date.localeCompare(a.date)),
  })
const active = (s, day = today) => paymentContracts(s, day)
const suggested = (s, day = today) => irregular(s, day, active(s, day))
// The contracts as name, amount, interval, confirmed or not and number of payments.
const listed = (s, day, except) =>
  active(s, day)
    .filter((c) => c.id !== except)
    .map((c) => [c.name, c.amount, c.interval, c.manual, c.rows.length])
    .sort((a, b) => a[1] - b[1])
const days = (c) => c.rows.map((r) => r.date)
// What the two buttons do.
const confirm = (s, c, day = today) => confirmContract(s, c, c.interval, day)
const reject = (s, c, day = today) => dropContract(s, c.id, [], day)

const base = 'musterwerk|-1'
// A contract with a partner and three payments to it beside that, the newest at an odd distance.
const regular = monthly('2026-12-03', 6, -10500)
const odd = [row('2026-12-15', -15900), row('2026-10-25', -15500), row('2026-09-25', -15500)]
// These keep their day of the month, but one is missing.
const gap = paid(-4000, ['2026-12-09', '2026-11-10', '2026-09-11'])
const dated = base + '|2026-07-03|-10500'
const settings = {
  recognized: {},
  confirmed: { cycles: { [dated]: 1 }, plans: { [dated]: { title: 'Erster' } } },
  rejected: { cycles: { [dated]: 0 } },
}

test('Confirming takes the payments of the suggestion and leaves the other contracts', () => {
  for (const [name, saved] of Object.entries(settings)) {
    const s = state([...regular, ...odd], saved)
    const before = listed(s)
    assert.equal(before.length, name === 'rejected' ? 0 : 1, name)
    const [c, ...more] = suggested(s)
    assert.deepEqual([days(c), more], [odd.map((r) => r.date), []], name)
    const id = confirm(s, c)
    const mine = active(s).find((x) => x.id === id)
    assert.deepEqual([mine.manual, mine.amount, days(mine)], [true, -15900, days(c)], name)
    assert.deepEqual(listed(s, today, id), before, name)
    assert.deepEqual(suggested(s), [], name)
    // Saved and loaded again it is the same.
    assert.deepEqual(listed(prepare(JSON.parse(JSON.stringify(s)))), listed(s), name)
  }
})
test('A suggestion shows the amount that confirming it plans', () => {
  const cat = 'Mieteinnahmen'
  for (const [amounts, planned, more] of [
    [[-10900, -15500, -15500], -15500],
    [[-15900, -15500, -15500], -15900],
    [[10900, 15500, 15500], 10900, { cat }],
    [[15900, 15500, 15500], 15500, { cat }],
  ]) {
    const s = state(odd.map((r, i) => ({ ...r, ...more, amount: amounts[i] })))
    const [c] = suggested(s)
    const id = confirm(s, c)
    const mine = active(s).find((x) => x.id === id)
    assert.deepEqual([c.amount, mine.amount], [planned, planned], amounts.join(' '))
  }
})
test('Not a contract is only about the payments beside the other contracts', () => {
  for (const [name, saved] of Object.entries(settings)) {
    const s = state([...regular, ...odd], saved)
    const before = listed(s)
    reject(s, suggested(s)[0])
    assert.deepEqual([listed(s), suggested(s)], [before, []], name)
    // Another one like them does not bring it back, and the contract goes on.
    const rows = [...monthly('2027-03-03', 3, -10500), row('2027-02-17', -16500), ...s.rows]
    const after = '2027-03-20'
    assert.equal(suggested(state(rows, saved), after).length, 1, name)
    const next = state(rows, s)
    assert.deepEqual(suggested(next, after), [], name)
    assert.equal(active(next, after)[0]?.rows.length, name === 'rejected' ? undefined : 9, name)
  }
})
test('A confirmed suggestion goes on from its newest payment', () => {
  const s = state([...regular, ...odd])
  const [c] = suggested(s)
  const id = confirm(s, c)
  const later = [
    ...monthly('2027-02-03', 2, -10500),
    // Two months after the last one and dearer than that.
    row('2027-02-16', -18000),
    row('2027-02-10', -500),
  ]
  const next = state([...later, ...s.rows], s)
  const mine = active(next, '2027-02-20').find((x) => x.id === id)
  assert.deepEqual([mine.amount, days(mine)], [-18000, ['2027-02-16', ...days(c)]])
  assert.deepEqual(listed(next, '2027-02-20', id), [['Musterwerk', -10500, 1, false, 8]])
  // Once it is removed, its payments are no suggestion again.
  dropContract(next, id, mine.rows, '2027-02-20')
  assert.deepEqual(listed(next, '2027-02-20'), [['Musterwerk', -10500, 1, false, 8]])
  assert.deepEqual(suggested(next, '2027-02-20'), [])

  // Also beside another suggestion with nearly the same amount.
  const rows = [
    ...paid(-20000, ['2026-12-06', '2026-10-06', '2026-09-06']),
    ...paid(-23000, ['2026-12-15', '2026-10-26', '2026-09-20']),
  ]
  const both = state(rows)
  const second = suggested(both).find((x) => x.amount === -23000)
  const kept = confirm(both, second)
  const after = state([row('2027-02-16', -23000), ...both.rows], both)
  const [found] = active(after, '2027-02-20').filter((x) => x.id === kept)
  assert.deepEqual(days(found), ['2027-02-16', ...days(second)])
})
test('Nothing of another contract comes along', () => {
  const s = state([
    ...paid(-9000, ['2026-12-16', '2026-10-16', '2026-09-16', '2026-08-16', '2026-07-16']),
    ...paid(-12000, ['2026-12-20', '2026-11-19', '2026-09-05', '2026-08-04']),
  ])
  const c = suggested(s).find((x) => x.date === '2026-12-16')
  assert.deepEqual(days(c), ['2026-12-16', '2026-09-05', '2026-08-04'])
  const id = confirm(s, c)
  assert.deepEqual(days(active(s).find((x) => x.id === id)), days(c))
})
test('The newest payment belongs to it, even if it looks like something else', () => {
  // Ten days before the usual date and with less than half of the amount.
  const rows = [row('2026-12-10', -3000), row('2026-11-20', -10500), row('2026-09-25', -10500)]
  const plan = { title: 'Mein Vertrag', cat: 'Fitness' }
  for (const plans of [{}, { [base]: plan }]) {
    const s = state(rows, { plans })
    const [c] = suggested(s)
    assert.equal(c.id, base)
    const id = confirm(s, c)
    const [mine, ...others] = active(s)
    assert.deepEqual([mine.id, days(mine), others], [id, days(c), []])
    // Its name and its category come along.
    assert.deepEqual(s.plans, plans[base] ? { [id]: plan } : {})
  }
})
test('Without other contracts the answer is about all payments to the partner', () => {
  for (const rows of [odd, gap]) {
    const s = state(rows)
    const [c] = suggested(s)
    assert.equal(c.id, base)
    assert.equal(confirm(s, c), base)
    assert.deepEqual(days(active(s)[0]), days(c))
    // One for somebody else does not matter.
    const none = state([...rows, ...odd.map((r) => ({ ...r, name: 'Studio Muster' }))])
    const [mine, ...others] = suggested(none).sort((a, b) => a.name.localeCompare(b.name))
    reject(none, mine)
    assert.deepEqual([none.cycles, suggested(none).map(days)], [{ [base]: 0 }, others.map(days)])
    const later = [...monthly('2027-04-02', 4, -10500), ...none.rows]
    const next = state(later, none)
    assert.deepEqual([listed(next, '2027-04-10'), suggested(next, '2027-04-10')], [[], []])
  }
  // Those under another spelling of the name are not shown, so a later one is not the newest.
  const spelled = state([
    ...paid(-20000, ['2026-11-01', '2026-10-09', '2026-09-04', '2026-07-31'], 'Musterwerk GmbH'),
    ...paid(-30000, ['2026-12-12', '2026-10-02']),
  ])
  const [shown] = suggested(spelled)
  confirm(spelled, shown)
  assert.deepEqual([listed(spelled)], [[['Musterwerk GmbH', -20000, 1, true, 4]]])
  // A no given for another spelling counts as well.
  const gmbh = monthly('2026-12-03', 6, -10500, 'Musterwerk GmbH')
  assert.equal(listed(state(gmbh)).length, 1)
  assert.deepEqual(listed(state(gmbh, { cycles: { 'musterwerk gmbh|-1': 0 } })), [])
})
test('A confirmed contract keeps its identifier with another interval', () => {
  // With another interval these would be divided in another way.
  const rows = [
    ...paid(-30000, ['2026-10-10', '2026-08-16', '2026-07-14']),
    ...paid(-22000, ['2026-05-12', '2026-02-13', '2025-11-13', '2025-08-14', '2025-05-12']),
  ]
  for (const interval of [1, 2, 3, 6, 12]) {
    const s = state(rows, { cycles: { [base]: 2 } })
    const [c] = active(s)
    assert.equal(confirmContract(s, c, interval, today), base)
    assert.deepEqual([s.cycles, s.rows.filter((r) => r.contractId)], [{ [base]: interval }, []])
  }
})
test('A no works beside a contract of its own at an everyday shop', () => {
  // Payments there are not divided into series, so no date stands for only these.
  const shop = 'Tankstelle Muster'
  const own = 'tankstelle muster|-1|2026-08-24|-6500|own'
  const rows = monthly('2026-12-17', 3, -17000, shop)
  rows.push(row('2026-10-05', -6000, shop), row('2026-08-24', -6500, shop))
  for (const more of [[], [row('2026-09-17', -17000, shop)]]) {
    const s = state([...rows, ...more], { cycles: { [own]: 1 } })
    const found = [...active(s), ...suggested(s)].filter((c) => c.id !== own)
    assert.deepEqual([found.length, suggested(s).length], [1, more.length])
    reject(s, found[0])
    assert.deepEqual([active(s).map((c) => c.id), suggested(s)], [[own], []])
  }
})
test('A payment service stands for more than one shop', () => {
  const pay = (shop, r) => ({ ...r, name: 'PayPal Europe', note: 'Ihr Einkauf bei ' + shop })
  const rows = odd.map((r) => pay('Studio Muster', r))
  const s = state(rows)
  const [c] = suggested(s)
  reject(s, c)
  assert.deepEqual(suggested(s), [])
  // Contracts at other shops are still recognized.
  const spotify = monthly('2027-03-05', 4, -1500).map((r) => pay('Spotify', r))
  const next = state([...spotify, ...s.rows], s)
  assert.deepEqual(
    active(next, '2027-03-10').map((x) => [x.amount, x.rows.length]),
    [[-1500, 4]],
  )
  // The answer used to stand for everything behind the service.
  const earlier = state([...spotify, ...rows], { cycles: { 'paypal europe|-1': 0 } })
  assert.deepEqual(
    [active(earlier, '2027-03-10').map((x) => x.amount), suggested(earlier, '2027-03-10')],
    [[-1500], []],
  )
  // What names no shop is a contract with the service itself.
  const unnamed = monthly('2026-12-03', 6, -10500, 'Adyen')
  assert.equal(listed(state(unnamed)).length, 1)
  assert.deepEqual(listed(state(unnamed, { cycles: { 'adyen|-1': 0 } })), [])

  const confirmed = state(rows)
  const id = confirm(confirmed, suggested(confirmed)[0])
  const both = state([...spotify, ...confirmed.rows], confirmed)
  const [mine] = active(both, '2027-03-10').filter((x) => x.id === id)
  assert.deepEqual(days(mine), days(c))
  assert.equal(active(both, '2027-03-10').length, 2)
})
test('Two suggestions for one partner are answered one by one', () => {
  // The bank writes the name of the partner in two ways.
  const gmbh = (amount, dates) => paid(amount, dates, 'Musterwerk GmbH')
  const plans = { [base]: { title: 'Mein Vertrag' } }
  for (const rows of [
    [...odd, ...gmbh(-15500, ['2026-12-02', '2026-10-02', '2026-09-02'])],
    [...gap, ...gmbh(-12000, ['2026-12-01', '2026-09-08', '2026-07-01'])],
    // Two payments on one day, of which only one belongs to the series.
    [
      ...paid(-12000, ['2026-12-15', '2026-10-19', '2026-07-29']),
      row('2026-07-29', -5000),
      ...gmbh(-7000, ['2026-09-28', '2026-08-05', '2026-05-21']),
    ],
  ]) {
    const open = suggested(state(rows))
    assert.deepEqual([active(state(rows)), open.length], [[], 2])
    for (const [i, c] of open.entries()) {
      const [other] = open.filter((x) => x !== c)
      const s = state(rows)
      const id = confirm(s, suggested(s)[i])
      assert.deepEqual(days(active(s).find((x) => x.id === id)), days(c))
      assert.deepEqual(suggested(s).map(days), [days(other)])
      const none = state(rows)
      reject(none, suggested(none)[i])
      assert.deepEqual([active(none), suggested(none).map(days)], [[], [days(other)]])
    }
    // Settings stay with the payments they were made for.
    const [rest, ...more] = suggested(state(rows, { plans })).filter((c) => c.id !== base)
    assert.deepEqual(more, [])
    const s = state(rows, { plans })
    confirm(s, rest)
    assert.deepEqual(s.plans, plans)
  }
  // Together they have been one contract with settings.
  const both = [
    ...paid(-15500, ['2026-12-10', '2026-10-01', '2026-07-20']),
    ...gmbh(-15500, ['2026-11-05', '2026-08-25', '2026-06-15']),
  ]
  const ids = suggested(state(both, { plans })).map((c) => c.id)
  assert.deepEqual([ids.length, new Set(ids).size], [2, 2])
})
