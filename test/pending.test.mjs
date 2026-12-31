import test from 'node:test'
import assert from 'node:assert/strict'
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
import { insightBase, periodStatement } from '../shared/insights.mjs'
import { download } from './download.mjs'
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
const sync = (transactions, old, requests = [], date = today) =>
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
    date,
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
  assert.equal(groups.contracts.pending.length, 1)
  assert.equal(groups.other.pending.length, 1)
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
test('ING holds use the estimated bank date even when the purchase is earlier', () => {
  const s = state([row('2026-12-01', 60000)])
  s.accounts[0].pending = [
    {
      ...row('2027-01-04', -1500, 'Bistro'),
      pending: true,
      note: 'Bistro MusterstadtDatum 10.12.2026 Zeit 12:00Kaufumsatz VISA Card',
    },
    {
      ...row('2026-12-30', -900, 'Kiosk'),
      pending: true,
      note: 'MusterstadtDatum 11.12.2026 Zeit 18:00Kaufumsatz VISA Card',
    },
  ]
  const v = available(s, '2026-12-21')
  assert.equal(v.free, 59100)
  assert.equal(v.fixed, 900)
  assert.equal(periodStatement(insightBase(s, '2027-01-01', []), -1).left, 60000)
  assert.equal(s.accounts[0].pending[0].date, '2027-01-04')
})
test('A January estimate gives way to the final bank date, even after December closes', async () => {
  const december = '2026-12-31'
  const january = '2027-01-04'
  const card = {
    ...tx('PDNG', 'year-end'),
    transaction_date: '2026-12-29',
    booking_date: january,
    remittance_information: ['Kaufumsatz VISA Card'],
  }
  const first = await sync([card], undefined, [], december)
  const before = applyBank(state(), [first])
  assert.equal(available(before, december).free, 0)
  assert.equal(available(before, january).free, -810)
  for (const booking_date of [december, january]) {
    const posted = await sync(
      [{ ...card, status: 'BOOK', booking_date, transaction_date: undefined }],
      first,
      [],
      january,
    )
    const after = applyBank(state(), [posted])
    const base = insightBase(after, january, [])
    assert.equal(posted.pending.length, 0)
    assert.equal(posted.rows[0].purchaseDate, card.transaction_date)
    assert.equal(periodStatement(base, -1).left, booking_date === december ? -810 : 0)
    assert.equal(periodStatement(base).left, booking_date === january ? -810 : 0)
    assert.equal(base.now.free, periodStatement(base).left)
  }
})

test('A card settles across months at its final amount and retains its purchase date on reimport', async () => {
  const pending = {
    ...tx('PDNG', 'card'),
    transaction_date: '2026-04-12',
    booking_date: '2026-05-01',
    remittance_information: ['Kaufumsatz VISA Datum 11.04.2026'],
  }
  const first = await sync([pending])
  assert.equal(first.pending[0].purchaseDate, '2026-04-12')
  const posted = {
    ...tx('BOOK', 'card', '8.30'),
    booking_date: '2026-05-02',
    transaction_date: undefined,
  }
  const next = await sync([posted, pending], first)
  assert.equal(next.pending.length, 0)
  const final = await sync([posted], next)
  assert.equal(final.rows[0].date, '2026-05-02')
  assert.equal(final.rows[0].purchaseDate, '2026-04-12')
  const s = applyBank(state(), [final])
  assert.equal(available(s, '2026-05-04').spent, 830)
  assert.equal(available(s, '2026-04-30').spent, 0)
})
test('Changed references reconcile only one matching authorization and preserve other holds', async () => {
  const card = {
    ...tx('PDNG', 'a'),
    remittance_information: ['VISA Card'],
    booking_date: '2026-05-01',
  }
  const final = await sync([
    card,
    { ...card, entry_reference: 'b' },
    { ...card, status: 'BOOK', entry_reference: 'c' },
  ])
  assert.equal(final.rows.length, 1)
  assert.equal(final.pending.length, 1)
  const later = await sync(
    [{ ...tx('BOOK', 'new'), transaction_date: undefined, booking_date: '2026-05-02' }],
    await sync([card]),
  )
  assert.equal(later.rows[0].purchaseDate, today)
})
test('Invalid purchase dates, non-card transactions and future bank dates remain distinct', async () => {
  const first = await sync([
    {
      ...tx('PDNG', 'a'),
      transaction_date: undefined,
      value_date: '2026-05-01',
      remittance_information: ['Kaufumsatz VISA Datum 31.02.2026'],
    },
    {
      ...tx('PDNG', 'b'),
      booking_date: '2026-05-01',
      remittance_information: ['Rechnung Datum 01.04.2026'],
    },
  ])
  assert.equal(first.pending[0].purchaseDate, undefined)
  assert.equal(first.pending[0].reservedOn, today)
  assert.equal(first.pending[1].reservedOn, undefined)
  assert.equal(available(applyBank(state(), [first]), today).free, 0)
})

test('An exact reference takes precedence over another equal purchase regardless of order', async () => {
  const card = { ...tx('PDNG', 'a'), remittance_information: ['VISA Card'] }
  const other = { ...card, entry_reference: 'b' }
  const first = await sync([card, other])
  const next = await sync([card, other, { ...other, status: 'BOOK' }], first)
  assert.deepEqual(
    next.pending.map((r) => r.bankId),
    [first.pending[0].bankId],
  )
  const distinct = await sync([
    { ...card, remittance_information: ['VISA Zeit 13:15'] },
    { ...other, status: 'BOOK', remittance_information: ['VISA Zeit 15:10'] },
  ])
  assert.equal(distinct.pending.length, 1)
})
