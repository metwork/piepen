import test from 'node:test'
import assert from 'node:assert/strict'
import { download } from '../server/bank.mjs'
import {
  prepare,
  contracts,
  irregular,
  applyBank,
  available,
  forecast,
  statementGroups,
  scheduledPayments,
  projected,
} from '../shared/engine.mjs'
const today = '2026-04-15'
const state = (rows = [], extra = {}) =>
  prepare({
    accounts: [
      { id: 'one', balance: 10000 },
      { id: 'two', balance: 0 },
    ],
    rows,
    cycles: {},
    tags: {},
    availableUntil: 'month',
    ...extra,
  })
const row = (date, amount, name = 'Test Cafe', account = 'one') => ({ date, amount, account, name })
const tx = (status, ref, amount = '8.10') => ({
  status,
  entry_reference: ref,
  transaction_amount: { currency: 'EUR', amount },
  credit_debit_indicator: 'DBIT',
  creditor: { name: 'Test Cafe' },
  transaction_date: today,
})
const sync = (transactions, old, requests = []) =>
  download(
    async (path) => {
      if (path.endsWith('/balances'))
        return {
          balances: [{ balance_type: 'ITBD', balance_amount: { currency: 'EUR', amount: '100' } }],
        }
      requests.push(path)
      return { transactions }
    },
    { uid: 'u', id: 'one' },
    old,
    today,
  )
test('Live snapshot requests all statuses without cutting off future value dates', async () => {
  const paths = []
  const first = await sync(
    [
      tx('PDNG', 'a'),
      tx('HOLD', 'b'),
      tx('RJCT', 'c'),
      tx('CNCL', 'd'),
      tx('SCHD', 'e'),
      { ...tx('PDNG', 'f'), transaction_amount: { currency: 'GBP', amount: '1' } },
    ],
    null,
    paths,
  )
  assert.doesNotMatch(paths[0], /transaction_status|date_to/)
  assert.equal(first.rows.length, 0)
  assert.equal(first.pending.length, 2)
  assert.equal(first.pendingReport.skipped, 1)
  const s = applyBank(state(), [first])
  assert.equal(available(s, today).free, -1620)
  assert.equal(forecast(s, today, 1, 'fixed').points[0].balance, 8380)
  const final = await sync([tx('BOOK', 'a', '8.30'), tx('PDNG', 'a'), tx('CNCL', 'b')], first)
  applyBank(s, [{ ...final, updated: 'later' }])
  assert.equal(s.accounts[0].pending.length, 0)
  assert.equal(s.rows.length, 1)
  assert.equal(available(s, today).free, -830)
  assert.equal((await sync([], final)).pendingReport.lastSeen, final.pendingReport.lastSeen)
})
test('Identical unreferenced holds expire on replacement, no duplicate after reference change', async () => {
  const first = await sync([tx('PDNG'), tx('PDNG')])
  assert.equal(first.pending.length, 2)
  const next = await sync([tx('BOOK', 'new')], first)
  assert.equal(next.pending.length, 0)
  assert.equal(next.rows.length, 1)
})
test('A pending charge replaces just one expected payment; no extra debit on available balances', () => {
  const s = state([
    row('2026-02-16', -900, 'Streaming Test'),
    row('2026-03-16', -900, 'Streaming Test'),
  ])
  s.accounts[0].pending = [
    { ...row(today, -900, 'Streaming Test'), pending: true },
    { ...row(today, -710), pending: true },
  ]
  const v = available(s, today)
  assert.equal(v.free, -1610)
  assert.equal(v.expected.length, 2)
  const groups = statementGroups(s, contracts(s, today), [], v.expected, [])
  assert.equal(groups[1].pending.length, 1)
  assert.equal(groups[3].pending.length, 1)
  assert.equal(scheduledPayments(s, today, '2026-05-31').length, 3)
  assert.equal(forecast(projected(s, 'two'), today, 1, 'fixed').points[0].balance, 0)
  s.accounts[0].balanceType = 'ITAV'
  assert.equal(forecast(s, today, 1, 'fixed').points[0].balance, 10000)
  assert.equal(available(s, today).free, -1610)
})
test('Existing automatic owner series are suggested for review and can be confirmed or dismissed', () => {
  const s = state(
    [row('2026-02-16', -800, 'Example Alex'), row('2026-03-16', -800, 'Example Alex')],
    { ownerNames: ['Alex Example'] },
  )
  assert.equal(available(s, today).free, 0)
  const [review] = irregular(s, today, [])
  assert.ok(review.possibleOwner)
  s.cycles[review.id] = 1
  assert.equal(available(s, today).free, -800)
  s.cycles[review.id] = 0
  assert.deepEqual(irregular(s, today, []), [])
})
test('Known account IDs identify own names but an unmatched payment stays booked', () => {
  const s = state([
    { ...row('2026-03-01', -1000, 'Test Alex'), own: 'x', peer: 'y' },
    { ...row('2026-03-02', 1000, 'Test Alex', 'two'), own: 'y' },
    row('2026-04-03', -1800, 'Test Alex'),
    row('2026-04-04', 1800, 'Alex Test', 'two'),
    row(today, -200, 'Alex Test'),
  ])
  assert.ok(s.rows.slice(0, 4).every((r) => r.transfer))
  assert.equal(available(s, today).spent, 200)
})
