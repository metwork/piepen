import test from 'node:test'
import assert from 'node:assert/strict'
import {
  available,
  category,
  categoryTrend,
  confirmContract,
  insightBase,
  learn,
  paymentContracts,
  periodStatement,
  prepare,
  removeAccount,
  setTransfer,
  yearReview,
  applyBank,
} from '../shared/engine.mjs'

const today = '2026-09-30'
const row = (amount, extra = {}) => ({
  account: 'a',
  date: today,
  name: 'Alex Beispiel',
  note: '',
  amount,
  ...extra,
})
const state = (rows, extra = {}) =>
  prepare({
    accounts: ['a', 'b', 'c'].map((id) => ({ id, own: 'iban ' + id, balance: 0, name: id })),
    rows,
    tags: {},
    cycles: {},
    availableUntil: 'month',
    ...extra,
  })
test('A transfer to a third own account never borrows a matching amount from the second', () => {
  const r = row(-5000, { peer: 'iban c' }),
    p = row(5000, { account: 'b', name: 'Bankbuchung' })
  const s = state([r, p])
  assert.equal(r.transfer, true)
  assert.equal(p.transfer, false)
  assert.equal(s.mirrors.size, 0)
  assert.equal(s.possible.length, 0)
  assert.equal(available(s, today).free, 5000)
  setTransfer(r, false)
  assert.equal(available(prepare(s), today).free, 0)
})
test('A closed or removed bank account is known by its hash, including after reload', () => {
  const s = state([row(1300, { peer: 'iban b' })])
  s.accounts[1].closed = true
  assert.equal(prepare(s).rows[0].transfer, true)
  removeAccount(s, 'b', today)
  const copy = prepare(JSON.parse(JSON.stringify(s)))
  assert.equal(copy.rows[0].transfer, true)
  assert.equal(copy.accounts.length, 2)
  assert.equal(available(copy, today).income, 0)
})
test('Own deposits, personal choices, savings plans and unrelated parties stay distinct', () => {
  const s = state(
    [
      { peer: 'iban a' },
      { peer: 'iban b', noTransfer: true },
      { peer: 'iban b', cat: 'Geschenke' },
      { peer: 'iban b', note: 'ETF Sparplan' },
      { peer: 'iban b', contractId: 'plan' },
      { peer: 'iban b' },
      { peer: 'unknown' },
    ].map((x, i) => row(-1000 - i, x)),
    { ownerNames: ['Alex Beispiel'] },
  )
  assert.deepEqual(
    s.rows.map((r) => r.transfer),
    [false, false, false, false, false, true, false],
  )
  assert.ok(s.possible.some((x) => x.r === s.rows.at(-1) && !x.p))
  setTransfer(s.rows.at(-1), false)
  assert.ok(!prepare(s).possible.some((x) => x.r === s.rows.at(-1)))
})
test('What the user decided about a contract or a payee beats the number of an own account', () => {
  const dates = ['2026-05-04', '2026-06-01', '2026-07-01', '2026-08-03', '2026-09-01']
  const day = (date, days) => date.slice(0, 8) + String(days).padStart(2, '0')
  // The rent goes to a shared account that is closed here, and savings go there as well.
  const rows = (name) => [
    ...dates.map((date) => row(-90000, { date, name, note: 'Miete', peer: 'iban b' })),
    ...dates.map((date) => row(-15000, { date: day(date, 17), name, peer: 'iban b' })),
  ]
  const saved = (name, decide) => {
    const closed = ['a', 'b'].map((id) => ({ id, own: 'iban ' + id, balance: 0, name: id }))
    closed[1].closed = true
    // The decision is older than the recognition by the number.
    const before = state(
      rows(name).map(({ peer, ...r }) => r),
      { accounts: closed },
    )
    const contract = paymentContracts(before, today).find((c) => c.amount === -90000)
    decide(before, contract)
    const { tags, cycles, plans } = before
    return state(rows(name), { accounts: closed, tags, cycles, plans })
  }
  const result = (s) => {
    const kept = s.rows.filter((r) => !r.transfer)
    return [kept.length, kept.every((r) => r.amount === -90000), available(s, today).spent]
  }
  const confirm = (s, c) => confirmContract(s, c, 1, today)
  const choose = (s, c) => (s.plans[c.id] = { cat: 'Miete' })
  for (const name of ['Alex Beispiel', 'Hausverwaltung Muster GmbH']) {
    for (const decide of [confirm, choose]) {
      const s = saved(name, decide)
      assert.deepEqual(result(s), [5, true, 90000], name)
      assert.equal(s.possible.length, 0)
      // It stays that way, and the next month is planned as well.
      assert.deepEqual(result(prepare(JSON.parse(JSON.stringify(s)))), [5, true, 90000])
      assert.equal(available(s, '2026-10-01').fixed, 90000)
    }
    // Without a decision, and for what the user rejected or ended, the number counts.
    const none = (s, c) => (s.cycles[c.id] = 0)
    const ended = (s, c) => {
      s.plans[c.id] = { end: '2026-08-31' }
      s.cycles[c.id] = 1
    }
    assert.deepEqual(result(saved(name, () => {})), [0, true, 0])
    assert.deepEqual(result(saved(name, none)), [0, true, 0])
    assert.deepEqual(result(saved(name, ended)), [4, true, 0])
  }
  const taught = saved('Alex Beispiel', (s) => learn(s, s.rows[0], 'Miete'))
  assert.equal(available(taught, today).spent, 105000)
  assert.equal(available(taught, '2026-10-01').fixed, 105000)
  assert.equal(category(taught.rows[0], taught), 'Miete')
})
test('Rent to an account holder stays planned once its category was chosen', () => {
  const dates = ['2026-07-01', '2026-08-03', '2026-09-01', '2026-10-01']
  const on = (day, amount, decide) => {
    const list = dates
      .filter((date) => date <= day)
      .map((date) => row(amount, { date, name: 'Kim Muster', note: 'Miete', peer: 'iban x' }))
    // The window of a booking keeps the answer for this one, and the others follow it.
    if (decide) Object.assign(list[1], { cat: 'Miete', noTransfer: true })
    const s = state(list, { ownerNames: ['Kim Muster'] })
    decide?.(s, list[1])
    const planned = paymentContracts(prepare(s), day).map((c) => c.next)
    return [planned, s.possible.length]
  }
  const learned = (s, r) => learn(s, r, 'Miete')
  assert.deepEqual(on('2026-09-15', -90000), [[], 3])
  // The next booking brings no answer of its own.
  assert.deepEqual(on('2026-09-15', -90000, learned), [['2026-10-01'], 0])
  assert.deepEqual(on('2026-10-15', -90000, learned), [['2026-11-02'], 0])
  // That says nothing about money from the same person.
  assert.deepEqual(on('2026-09-15', 90000, learned)[0], [])
})
test('A bank refresh pairs a later counterpart without counting either side twice', () => {
  const s = state([row(-4200, { peer: 'iban b' })])
  applyBank(s, [
    {
      id: 'b',
      own: 'iban b',
      updated: 1,
      balance: 0,
      rows: [row(4200, { peer: 'iban a', bankId: '1' })],
    },
  ])
  assert.equal(s.mirrors.size, 2)
  assert.equal(available(s, today).free, 0)
})
const purchase = (extra = {}) =>
  row(-5000, { name: 'Decathlon', date: '2026-08-20', cat: 'Sport', ...extra })
const refund = (amount, extra = {}) =>
  row(amount, { name: 'Decathlon', note: 'Erstattung', ...extra })
test('A cross-month partial refund offsets spending on the posting date, never income', () => {
  const debit = purchase(),
    credit = refund(1600)
  const s = state([credit, debit])
  assert.equal(s.refunds.get(credit), debit)
  assert.equal(category(credit, s), 'Sport')
  const base = insightBase(s, today, [])
  assert.equal(periodStatement(base, -1).spent, 5000)
  assert.equal(periodStatement(base).spent, -1600)
  assert.equal(periodStatement(base).income, 0)
  assert.equal(available(s, today).free, 1600)
  assert.equal(available(s, today).income, 0)
  assert.equal(categoryTrend(base, 'Sport').at(-1).total, -1600)
  assert.equal(yearReview(base, 2026).spent, 3400)
  assert.equal(yearReview(base, 2026).income, 0)
  assert.ok(!JSON.stringify(s).includes('refunds'))
  credit.cat = 'Gehalt'
  assert.equal(prepare(s).refunds.size, 0)
})
test('Exact merchant refunds net to zero and never use a purchase twice', () => {
  const debit = purchase({ date: today }),
    credit = refund(5000, { note: '' })
  const s = state([credit, debit, refund(5000)])
  assert.equal(s.refunds.size, 1)
  assert.equal(s.refunds.get(credit), debit)
  assert.equal(available(s, today).spent, 0)
  assert.equal(available(s, today).income, 5000)
})
test('Several partial refunds need sufficient remaining value and a unique purchase', () => {
  const a = purchase({ note: 'Order A12345' }),
    b = purchase({ note: 'Order B12345' })
  const credits = [3000, 2000, 100].map((v, i) =>
    refund(v, { date: '2026-09-0' + (i + 1), note: 'Order B12345' }),
  )
  const s = state([a, b, ...credits.reverse()])
  assert.deepEqual([...s.refunds.values()], [b, b])
  assert.equal(state([refund(900), a, b]).refunds.size, 0)
  for (const extra of [
    { account: 'b' },
    { name: 'IKEA' },
    { note: 'Refund order C12345' },
    { date: '2027-01-01' },
    { date: '2026-07-01' },
    { cat: 'Geschenke' },
  ])
    assert.equal(state([refund(1000, extra), a]).refunds.size, 0)
})
test('A matching private payment alone is no proof of a purchase', () => {
  const s = state([row(-1000), row(1000, { note: 'Erstattung' })])
  assert.equal(s.refunds.size, 0)
})
test('Own pending transfers are visible but do not reduce the monthly amount', () => {
  const s = state([row(9000)])
  s.accounts[0].pending = [row(-1700, { peer: 'iban b', pending: true })]
  const statement = periodStatement(insightBase(s, today, []))
  assert.equal(statement.left, 9000)
  assert.equal(statement.groups.ignored.pending.length, 1)
  assert.equal(available(s, today).free, 9000)
})
test('A previously refunded order cannot spill over to an unrelated purchase', () => {
  const first = purchase({ note: 'Order A12345' })
  const credit = refund(5000, { note: 'Refund order A12345', date: '2026-09-01' })
  const extra = refund(100, { note: 'Refund order A12345' })
  const s = state([purchase(), first, credit, extra])
  assert.equal(s.refunds.get(credit), first)
  assert.equal(s.refunds.has(extra), false)
})
test('Import without peer hash still recognizes a known own IBAN after removal', () => {
  const s = state([row(-500, { iban: 'DE00000000000000000000' })])
  s.accounts[1].iban = s.rows[0].iban
  assert.equal(prepare(s).rows[0].transfer, true)
  removeAccount(s, 'b', today)
  assert.equal(prepare(s).rows[0].transfer, true)
})
