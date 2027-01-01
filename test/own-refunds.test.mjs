import test from 'node:test'
import assert from 'node:assert/strict'
import {
  available,
  category,
  categoryTrend,
  insightBase,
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
