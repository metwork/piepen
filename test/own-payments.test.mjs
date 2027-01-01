// What counts of the bookings between the user's own accounts, and what is only a transfer. The
// months of the statement tell: they show what was earned, saved and left.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  available,
  category,
  insightBase,
  learn,
  paymentContracts,
  periodStatement,
  prepare,
  setContract,
} from '../shared/engine.mjs'

const today = '2027-01-01'
const months = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']
const me = 'Alex Beispiel'
const current = 'g'
const savings = 't'
const second = 'k'
// An account that was removed from Piepen. Only its number is still known.
const former = 'former'
const row = (account, date, amount, extra) => ({
  account,
  own: 'iban ' + account,
  date,
  amount,
  name: me,
  note: '',
  bankId: [account, date, amount].join(),
  ...extra,
})
// Both bookings of a transfer, as far as Piepen has the accounts.
const move = (from, to, date, amount, extra) =>
  [
    row(from, date, -amount, { peer: 'iban ' + to, ...extra }),
    row(to, date, amount, { peer: 'iban ' + from, ...extra }),
  ].filter((r) => r.account !== former)
const monthly = (from, to, day, amount, list = months) =>
  list.flatMap((month) => move(from, to, month + '-' + day, amount))
const salary = months.map((month) =>
  row(current, month + '-28', 250000, { name: 'Testfirma', note: 'Gehalt', peer: 'iban x' }),
)
// Transfers on any day and with any amount, in both directions.
const loose = (other) => [
  ...move(other, current, '2026-07-06', 70000),
  ...move(current, other, '2026-07-21', 120000),
  ...move(other, current, '2026-08-17', 250000),
  ...move(other, current, '2026-09-04', 31000),
  ...move(current, other, '2026-10-09', 90000),
  ...move(other, current, '2026-11-02', 500000),
  ...move(other, current, '2026-12-08', 70000),
  ...move(current, other, '2026-12-22', 20000),
]
const state = (rows, extra) =>
  prepare({
    accounts: [
      { id: current, kind: 'Girokonto' },
      { id: savings, kind: 'Sparkonto' },
      { id: second, kind: 'Girokonto' },
    ].map((a) => ({ ...a, own: 'iban ' + a.id, name: a.id, balance: 0 })),
    rows: rows.slice().sort((a, b) => b.date.localeCompare(a.date)),
    formerOwn: ['iban ' + former],
    tags: {},
    cycles: {},
    plans: {},
    availableUntil: 'month',
    mlEnabled: false,
    ...structuredClone(extra),
  })
// Income, savings and what was left, for each month.
function statements(s) {
  const base = insightBase(s, today, paymentContracts(s, today))
  return months.map((month, i) => {
    const { start, income, saved, left } = periodStatement(base, i - months.length)
    assert.equal(start.slice(0, 7), month)
    return { income, saved, left }
  })
}
const each = (income, saved, left) => months.map(() => ({ income, saved, left }))
const paid = (day, account = current) => account + ':alex beispiel|' + day
const confirmedSavings = { cycles: { [paid(-1)]: 1 }, plans: { [paid(-1)]: { cat: 'Sparen' } } }
// A transfer in December with the answers of the user for its two bookings.
const answers = (from, to, out, arrival) =>
  move(from, to, '2026-12-22', 20000).map((r) => ({ ...r, ...(r.amount < 0 ? out : arrival) }))
const chosen = (from, to, out, arrival, extra) =>
  state([...salary, ...answers(from, to, out, arrival)], extra)
const december = (s) => statements(s).at(-1)
const planned = (s, amount) =>
  available(s, today)
    .expected.filter((r) => r.amount === amount)
    .map((r) => r.date)

test('Money from an own account is no income, whatever was chosen for its name', () => {
  const received = (cat) =>
    Object.fromEntries([current, savings, second].map((a) => [paid(1, a), { cat }]))
  const choices = {
    nothing: {},
    savings: { tags: { 'alex beispiel': 'Sparen' } },
    'savings, for money received': { tags: { 'alex beispiel|+': 'Sparen' } },
    'a part of the savings': {
      tags: { 'alex beispiel': 'Notgroschen' },
      labels: { Notgroschen: { parent: 'Sparen' } },
    },
    'another category': { tags: { 'alex beispiel': 'Sonstiges' } },
    income: { tags: { 'alex beispiel|+': 'Einnahmen' } },
    'a contract with savings': { plans: received('Sparen') },
    'a contract with income': { plans: received('Einnahmen') },
  }
  for (const other of [savings, second, former])
    for (const [name, choice] of Object.entries(choices)) {
      const s = state([...salary, ...loose(other)], choice)
      const label = name + ', ' + other
      assert.deepEqual(statements(s), each(250000, 0, 250000), label)
      assert.ok(
        s.rows.every((r) => r.transfer === (r.name === me)),
        label,
      )
      // It stays that way, and nothing is left to ask.
      assert.deepEqual(statements(prepare(JSON.parse(JSON.stringify(s)))), statements(s), label)
      assert.equal(s.possible.length, 0, label)
    }
})
test('Regular savings count once, and single transfers beside them do not', () => {
  const rule = { tags: { 'alex beispiel': 'Sparen' } }
  for (const target of [savings, former])
    for (const choice of [rule, confirmedSavings, { ...rule, ...confirmedSavings }]) {
      const rows = [...salary, ...monthly(current, target, '02', 50000), ...loose(target)]
      const s = state(rows, choice)
      assert.deepEqual(statements(s), each(250000, 50000, 200000), target)
      assert.deepEqual(planned(s, -50000), ['2027-01-02'], target)
      const counted = s.rows.filter((r) => r.name === me && !r.transfer)
      assert.ok(counted.length === 6 && counted.every((r) => r.amount === -50000))
      assert.equal(
        category(
          s.rows.find((r) => r.date === '2026-12-22'),
          s,
        ),
        'Umbuchung',
      )
    }
  // Without a category the same payments are only transfers.
  const s = state([...salary, ...monthly(current, savings, '02', 50000)])
  assert.deepEqual(statements(s), each(250000, 0, 250000))
  // A savings plan needs none, and the one of a file is as good.
  for (const extra of [{ note: 'Sparplan' }, { fileCat: 'Sparen' }]) {
    const own = months.flatMap((month) => move(current, savings, month + '-02', 50000, extra))
    const plan = state([...salary, ...own, ...loose(savings)])
    assert.deepEqual(statements(plan), each(250000, 50000, 200000))
    assert.deepEqual(planned(plan, -50000), ['2027-01-02'])
  }
})
test('What leaves a savings account or goes to another current account is not saved', () => {
  const rule = { tags: { 'alex beispiel': 'Sparen' } }
  const save = monthly(current, savings, '02', 50000)
  for (const choice of [rule, confirmedSavings])
    for (const other of [
      monthly(savings, current, '12', 20000),
      monthly(current, second, '12', 30000),
      monthly(second, current, '12', 30000),
    ]) {
      const s = state([...salary, ...save, ...other], choice)
      assert.deepEqual(statements(s), each(250000, 50000, 200000))
    }
  // The bank may not say that an account is one for savings. Then the choice of the user tells.
  const s = state([...salary, ...monthly(current, second, '12', 30000)], rule)
  assert.deepEqual(statements(s), each(250000, 30000, 220000))
})
test('Regular payments to an unseen own account count with a category, seen ones do not', () => {
  const rule = { tags: { 'alex beispiel': 'Miete' } }
  const rent = (to) => state([...salary, ...monthly(current, to, '02', 90000), ...loose(to)], rule)
  // From a shared account that Piepen sees, the landlord is paid with a booking of its own.
  assert.deepEqual(statements(rent(second)), each(250000, 0, 250000))
  const s = rent(former)
  assert.deepEqual(statements(s), each(250000, 0, 160000))
  assert.deepEqual(planned(s, -90000), ['2027-01-02'])
  const confirmed = { ...rule, cycles: { [paid(-1)]: 1 } }
  const seen = state([...salary, ...monthly(current, second, '02', 90000)], confirmed)
  assert.deepEqual(statements(seen), each(250000, 0, 160000))
})
test('A series may have just begun, change its day or amount and leave out a month', () => {
  const rule = { tags: { 'alex beispiel': 'Sparen' } }
  const counted = (...payments) =>
    state(
      [
        ...salary,
        ...payments.flatMap(([day, amount]) => move(current, savings, '2026-' + day, amount)),
      ],
      rule,
    )
      .rows.filter((r) => r.name === me && !r.transfer)
      .map((r) => r.date.slice(5))
      .reverse()
  const all = (...payments) =>
    assert.deepEqual(
      counted(...payments),
      payments.map(([day]) => day),
    )
  const none = (...payments) => assert.deepEqual(counted(...payments), [])
  all(['11-05', 50000], ['12-04', 50000])
  // The third one did not come, or the two have little in common.
  none(['10-05', 50000], ['11-05', 50000])
  none(['11-05', 50000], ['12-04', 52000])
  none(['11-05', 50000], ['12-15', 50000])
  const begin = [
    ['07-02', 50000],
    ['08-03', 50000],
    ['09-02', 50000],
  ]
  all(...begin)
  all(...begin, ['10-14', 50000], ['11-13', 50000])
  all(...begin, ['10-02', 80000], ['11-02', 80000])
  all(...begin, ['10-02', 50000], ['12-02', 50000])
  // Another payment with this amount in the same month is none of them.
  assert.deepEqual(counted(...begin, ['09-07', 50000], ['09-20', 50000], ['10-02', 50000]), [
    '07-02',
    '08-03',
    '09-02',
    '10-02',
  ])
})
test('Money from an own account counts once the user confirmed its contract', () => {
  const choice = { cycles: { [paid(1)]: 1 } }
  const saved = { ...choice, plans: { [paid(1)]: { cat: 'Sparen' } } }
  const from = (other) => [...salary, ...monthly(other, current, '12', 30000), ...loose(other)]
  const s = state(from(former), choice)
  assert.deepEqual(statements(s), each(280000, 0, 280000))
  assert.deepEqual(planned(s, 30000), ['2027-01-12'])
  // If Piepen sees the other account as well, there is no more money than before.
  const both = state(from(second), choice)
  assert.deepEqual(statements(both), each(280000, 0, 250000))
  for (const amount of [30000, -30000]) assert.deepEqual(planned(both, amount), ['2027-01-12'])
  assert.equal(both.possible.length, 0)
  // Money that comes back from savings is no income, even as a contract.
  for (const other of [former, second])
    assert.deepEqual(statements(state(from(other), saved)), each(250000, 0, 250000))
})
test('The choice for one payment stays, and its money still arrives', () => {
  const s = chosen(current, savings, { cat: 'Miete' })
  const [r, p] = [-20000, 20000].map((amount) => s.rows.find((x) => x.amount === amount))
  assert.deepEqual([r.transfer, p.transfer, s.mirrors.get(r)], [false, true, p])
  assert.deepEqual(december(s), { income: 250000, saved: 0, left: 230000 })
  // The same goes for a payment that the user added to a contract.
  const added = chosen(current, savings, { contractId: 'plan' })
  assert.deepEqual(december(added), { income: 250000, saved: 0, left: 230000 })
  // One choice by hand also makes a second payment regular if it has the same amount.
  const rule = { tags: { 'alex beispiel': 'Sparen' } }
  const own = answers(current, savings, { cat: 'Sparen', noTransfer: true })
  const saved = (rows) => statements(state([...salary, ...rows], rule)).map((m) => m.saved)
  const november = (amount) => move(current, savings, '2026-11-20', amount)
  assert.deepEqual(saved([...own, ...november(20000)]), [0, 0, 0, 0, 20000, 20000])
  assert.deepEqual(saved([...own, ...november(21000)]), [0, 0, 0, 0, 0, 20000])
  // One that is a transfer all the same does not interrupt the others.
  const except = monthly(current, savings, '02', 50000).map((r) =>
    r.date === '2026-09-02' ? { ...r, cat: 'Umbuchung' } : r,
  )
  assert.deepEqual(saved(except), [50000, 50000, 0, 50000, 50000, 50000])
})
test('Whoever calls money from an own account income has the last word', () => {
  const gift = { cat: 'Geschenke', noTransfer: true }
  for (const arrival of [{ noTransfer: true }, gift, { cat: 'Geschenke' }])
    for (const out of [{ noTransfer: true }, {}]) {
      // The sum of both accounts stays the same.
      const s = chosen(second, current, out, arrival)
      assert.deepEqual(december(s), { income: 270000, saved: 0, left: 250000 })
      assert.equal(s.mirrors.size, 0)
    }
  // The user can also leave the other side as it is, or Piepen does not see it.
  for (const s of [
    chosen(second, current, { cat: 'Umbuchung' }, gift),
    chosen(former, current, {}, gift),
  ])
    assert.deepEqual(december(s), { income: 270000, saved: 0, left: 270000 })
})
test('Savings that the user chose by hand count once, whichever booking it was', () => {
  const once = { income: 250000, saved: 20000, left: 230000 }
  const never = { income: 250000, saved: 0, left: 250000 }
  const own = { cat: 'Sparen', noTransfer: true }
  const part = { cat: 'Notgroschen', noTransfer: true }
  const labels = { Notgroschen: { parent: 'Sparen' } }
  // The window of a booking can have changed the other one along.
  for (const other of [{}, { noTransfer: true }, { cat: 'Umbuchung' }]) {
    for (const to of [savings, second])
      assert.deepEqual(december(chosen(current, to, own, other)), once)
    assert.deepEqual(december(chosen(current, savings, part, other, { labels })), once)
    // Money that arrives is none, and what leaves a savings account was saved before.
    for (const [from, to] of [
      [savings, current],
      [current, savings],
      [second, current],
    ])
      assert.deepEqual(december(chosen(from, to, other, own)), never)
    assert.deepEqual(december(chosen(savings, current, own, other)), never)
  }
  assert.deepEqual(december(chosen(current, former, own)), once)
  assert.deepEqual(december(chosen(former, current, {}, own)), never)
  // Without the numbers of the accounts, the names tell.
  const named = (...pair) =>
    state([...salary, ...answers(...pair).map((r) => ({ ...r, peer: undefined }))], {
      ownerNames: [me],
    })
  assert.deepEqual(december(named(current, savings, own, { cat: 'Umbuchung' })), once)
  for (const pair of [
    [{}, { cat: 'Sparen' }],
    [{ cat: 'Umbuchung' }, own],
    [{ cat: 'Sparen' }, {}],
  ])
    assert.deepEqual(december(named(savings, current, ...pair)), never)
})
test('No transfer is an answer even if the payee stands for savings', () => {
  const rule = { tags: { 'alex beispiel': 'Sparen' } }
  const no = { noTransfer: true }
  // The money from the savings account shall count, and with it the payment.
  for (const out of [no, {}])
    assert.deepEqual(december(chosen(savings, current, out, no, rule)), {
      income: 270000,
      saved: 20000,
      left: 250000,
    })
  // A payment that counts as savings is no income on the other account.
  for (const arrival of [no, { cat: 'Umbuchung' }, {}])
    assert.deepEqual(december(chosen(current, savings, no, arrival, rule)), {
      income: 250000,
      saved: 20000,
      left: 230000,
    })
})
test('A contract begun with one payment keeps it beside a regular one', () => {
  const rows = [...salary, ...monthly(current, former, '02', 50000)]
  const single = move(current, former, '2026-12-15', 20000)
  const id = paid(-1) + '|2026-12-15|-20000|own'
  const choice = { cycles: { [id]: 1 }, plans: { [id]: { cat: 'Miete' } } }
  const s = state([...rows, ...single], choice)
  assert.deepEqual(
    s.rows.filter((r) => r.name === me && !r.transfer).map((r) => r.amount),
    [-20000],
  )
  assert.deepEqual(planned(s, -20000), ['2027-01-15'])
})
test('What was entered by hand or rejected only goes for its own payments', () => {
  const quarterly = ['2026-09-15', '2026-12-15'].flatMap((date) =>
    move(current, savings, date, 30000),
  )
  const rows = [...salary, ...monthly(current, savings, '02', 50000), ...quarterly]
  const s = state(rows)
  const plan = { name: me, account: current, amount: -30000, start: '2026-09-15', interval: 3 }
  setContract(s, null, { ...plan, cat: 'Sparen' })
  const saved = (data) => statements(prepare(data)).map((m) => m.saved)
  assert.deepEqual(saved(s), [0, 0, 30000, 0, 0, 30000])
  s.tags['alex beispiel'] = 'Sparen'
  assert.deepEqual(saved(s), [50000, 50000, 80000, 50000, 50000, 80000])
  // The user confirmed the savings, but the other monthly payment is no contract.
  const second = paid(-1) + '|2026-07-20|-12000'
  const rejected = { ...confirmedSavings, cycles: { [paid(-1)]: 1, [second]: 0 } }
  const pocket = monthly(current, former, '20', 12000)
  const both = [...salary, ...monthly(current, former, '02', 50000), ...pocket]
  const left = (choice) => statements(state(both, choice)).map((m) => m.left)
  assert.deepEqual(left(confirmedSavings), Array(6).fill(188000))
  assert.deepEqual(left(rejected), Array(6).fill(200000))
})
test('Money from the own name is offered as a transfer even if a category was learned', () => {
  const unknown = { peer: 'iban unknown' }
  const rows = [
    ...salary,
    row(current, '2026-12-08', 70000, unknown),
    row(current, '2026-12-09', -40000, unknown),
  ]
  const offered = (s) => s.possible.map(({ r, p }) => [r.amount, p])
  const choose = (choice) => offered(state(rows, { ownerNames: [me], ...choice }))
  assert.deepEqual(choose({}), [
    [-40000, undefined],
    [70000, undefined],
  ])
  // The category says what the payments are for, but not where the money comes from.
  for (const cat of ['Sparen', 'Miete'])
    assert.deepEqual(choose({ tags: { 'alex beispiel': cat } }), [[70000, undefined]], cat)
  const s = state(rows, { ownerNames: [me] })
  learn(
    s,
    s.rows.find((r) => r.amount === 70000),
    'Sparen',
  )
  assert.deepEqual(offered(prepare(s)), [
    [-40000, undefined],
    [70000, undefined],
  ])
})
