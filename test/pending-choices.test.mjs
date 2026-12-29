// A category chosen for what the bank has only reserved. It belongs to the payment, because every
// sync replaces the reservations until the booking comes.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyBank,
  category,
  changeLabel,
  choosePending,
  learn,
  pendingRows,
  prepare,
  scheduledPayments,
  settleSince,
} from '../shared/engine.mjs'
import { removeAccount } from '../shared/contracts.mjs'
import { mergeStates } from '../shared/merge.mjs'
import { download } from './download.mjs'

const today = '2026-12-10'
const pay = (extra) => ({
  account: 'main',
  date: '2026-12-11',
  amount: -6000,
  name: 'Testladen 1234',
  note: '',
  ...extra,
})
const hold = (extra) => ({ ...pay(extra), pending: true })
const account = (id, pending = []) => ({
  id,
  name: id,
  kind: 'Girokonto',
  balance: 100000,
  updated: '',
  pending,
})
const state = (pending, extra) =>
  prepare({
    accounts: [account('main', pending), account('card')],
    rows: [],
    tags: {},
    cycles: {},
    plans: {},
    ...extra,
  })
let syncs = 0
// Everything that the bank knows by now.
const sync = (s, rows, pending = [], id = 'main') =>
  applyBank(s, [{ ...account(id, pending), updated: String(++syncs), rows }])
// Chooses a category for a reservation, by its place in the list.
const choose = (s, cat, only = true, n = 0) => choosePending(s, pendingRows(s, today)[n], cat, only)
const held = (s) => pendingRows(s, today).map((r) => category(r, s))
const booked = (s) => s.rows.map((r) => category(r, s))

test('A category chosen for a reservation goes on to its booking', () => {
  const s = state([hold({ bankId: 'a' })])
  assert.deepEqual(held(s), ['Sonstiges'])
  choose(s, 'Geschenke')
  assert.deepEqual(held(s), ['Geschenke'])
  assert.equal(pendingRows(s, today)[0].noTraining, true)
  // The bank can use another reference and expect another day.
  sync(s, [], [hold({ bankId: 'b', date: '2026-12-14' })])
  assert.deepEqual(held(s), ['Geschenke'])
  assert.equal(s.accounts[0].pending[0].cat, undefined, 'the reservation stays as the bank sent it')
  const first = pay({ bankId: 'c', name: 'VISA TESTLADEN 1234', date: '2026-12-15' })
  sync(s, [first])
  const { cat, noTraining, noTransfer } = s.rows[0]
  assert.deepEqual([cat, noTraining, noTransfer], ['Geschenke', true, true])
  assert.deepEqual(s.pendingChoices, [])
  // The next purchase there is another matter.
  sync(s, [first, { ...first, bankId: 'd', date: '2026-12-16' }])
  assert.deepEqual(booked(s), ['Sonstiges', 'Geschenke'])
})

test('The choice outlasts every fetch until the bank has booked the payment', async () => {
  const s = state([])
  let old
  const fetch = async (status, reference, name, date) => {
    const purchase = {
      status,
      entry_reference: reference,
      transaction_amount: { currency: 'EUR', amount: '60' },
      credit_debit_indicator: 'DBIT',
      creditor: { name },
      booking_date: date,
      transaction_date: today,
      remittance_information: ['Kaufumsatz Apple Pay'],
    }
    const balance = { balance_type: 'ITBD', balance_amount: { currency: 'EUR', amount: '100' } }
    const api = async (path) =>
      path.endsWith('/balances') ? { balances: [balance] } : { transactions: [purchase] }
    old = await download(api, { uid: 'u', id: 'main' }, old, today)
    applyBank(s, [{ ...old, updated: String(++syncs) }])
  }
  await fetch('PDNG', 'one', 'Testladen 1234', '2026-12-11')
  choose(s, 'Geschenke')
  await fetch('PDNG', 'two', 'Testladen 1234', '2026-12-14')
  assert.deepEqual([held(s), booked(s)], [['Geschenke'], []])
  await fetch('BOOK', 'three', 'VISA TESTLADEN 1234', '2026-12-14')
  assert.deepEqual([held(s), booked(s)], [[], ['Geschenke']])
  // The booking keeps it like any other choice of the user.
  await fetch('BOOK', 'three', 'VISA TESTLADEN 1234', '2026-12-14')
  assert.deepEqual([held(s), booked(s)], [[], ['Geschenke']])
})

test('Only the payment itself takes over the category', () => {
  const day = (purchaseDate) => ({ purchaseDate })
  for (const [what, reserved, extra, taken] of [
    ['the reference of the bank', {}, { bankId: 'a', amount: -5000, name: 'Testfirma' }, true],
    // A fuel pump reserves more than it books.
    ['another amount', {}, { amount: -5000 }, true],
    ['another amount and day', {}, { amount: -5000, date: '2026-12-12' }, false],
    ['another shop', {}, { name: 'Testfirma' }, false],
    ['a name that is cut off', {}, { name: 'VISA TESTLADEN' }, true],
    [
      'the day of the purchase',
      day('2026-12-09'),
      { ...day('2026-12-09'), date: '2027-01-04' },
      true,
    ],
    ['a purchase on another day', day('2026-12-09'), day('2026-12-10'), false],
    ['no day of the purchase', day('2026-12-09'), { date: '2026-12-12' }, true],
    ['five days earlier', {}, { date: '2026-12-06' }, true],
    ['six days earlier', {}, { date: '2026-12-05' }, false],
    ['three weeks later', {}, { date: '2027-01-01' }, true],
    ['more than three weeks later', {}, { date: '2027-01-02' }, false],
  ]) {
    const s = state([hold({ bankId: 'a', ...reserved })])
    choose(s, 'Geschenke')
    sync(s, [pay({ bankId: 'c', ...extra })])
    assert.equal(s.rows[0].cat === 'Geschenke', taken, what)
  }
  // While the reservation is open, another amount is another purchase.
  const s = state([hold()])
  choose(s, 'Geschenke')
  sync(s, [pay({ bankId: 'c', amount: -300 })], [hold()])
  sync(s, [pay({ bankId: 'd', account: 'card' })], [], 'card')
  assert.deepEqual(booked(s), ['Sonstiges', 'Sonstiges'])
  assert.deepEqual(held(s), ['Geschenke'])
  // The bank can also correct the reservation.
  sync(s, [], [hold({ amount: -5000 })])
  assert.deepEqual(held(s), ['Geschenke'])
})

test('Among equal payments the closest day decides', () => {
  const days = ['2026-12-13', '2026-12-12', '2026-12-11']
  const s = state([hold({ date: days[1] }), hold({ date: days[0] })])
  choose(s, 'Geschenke')
  assert.deepEqual(held(s), ['Geschenke', 'Sonstiges'])
  const rows = days.map((date) => pay({ date, bankId: date }))
  sync(s, rows)
  assert.deepEqual(booked(s), ['Sonstiges', 'Geschenke', 'Sonstiges'])
  // Those of the same day cannot be told apart, so the choice stays until the last one is booked.
  const twins = state([hold(), hold()])
  choose(twins, 'Geschenke')
  assert.deepEqual(held(twins), ['Geschenke', 'Geschenke'])
  const [one, two] = ['x', 'y'].map((bankId) => pay({ bankId }))
  sync(twins, [one], [hold()])
  assert.deepEqual([booked(twins), held(twins)], [['Geschenke'], ['Geschenke']])
  sync(twins, [one, two])
  assert.deepEqual(booked(twins), ['Geschenke', 'Geschenke'])
  assert.deepEqual(twins.pendingChoices, [])
})

test('A choice can be changed and taken back, and old ones are forgotten', () => {
  const s = state([hold(), hold({ name: 'Testfirma' })])
  choose(s, 'Geschenke')
  choose(s, 'Bekleidung', true, 1)
  choose(s, 'Haushalt')
  assert.deepEqual(held(s), ['Haushalt', 'Bekleidung'])
  assert.equal(s.pendingChoices.length, 2)
  choose(s, '')
  assert.deepEqual(held(s), ['Sonstiges', 'Bekleidung'])
  assert.equal(s.pendingChoices.length, 1)
  // That one was never booked.
  s.accounts[0].pending = [hold({ date: '2027-02-09' })]
  assert.deepEqual(held(s), ['Sonstiges'])
  choose(s, 'Geschenke')
  assert.deepEqual(
    s.pendingChoices.map((r) => r.cat),
    ['Geschenke'],
  )
})

test('A sync that books the payment while its category is chosen loses nothing', () => {
  const before = state([hold()], { rows: [pay({ bankId: 'old', date: '2026-12-09' })] })
  const mine = structuredClone(before)
  choose(mine, 'Geschenke')
  const after = (rows, pending) => {
    const theirs = structuredClone(before)
    sync(theirs, [...theirs.rows, ...rows], pending)
    const merged = prepare(mergeStates(before, mine, theirs))
    settleSince(merged, before)
    return [booked(merged), held(merged), merged.pendingChoices.length]
  }
  assert.deepEqual(after([pay({ bankId: 'new' })]), [['Geschenke', 'Sonstiges'], [], 0])
  // An older purchase of the same amount is none of them.
  assert.deepEqual(after([], [hold()]), [['Sonstiges'], ['Geschenke'], 1])
})

test('The chosen category counts everywhere, also after it is renamed', () => {
  const s = state([hold(), hold({ amount: -900, name: 'Testfirma' })])
  choose(s, 'Ausflug', true, 1)
  const planned = () => scheduledPayments(s, today, '2026-12-31').map((r) => r.cat)
  assert.deepEqual(planned(), ['Sonstiges', 'Ausflug'])
  changeLabel(s, 'Ausflug', 'Wandern', {})
  assert.deepEqual(planned(), ['Sonstiges', 'Wandern'])
  removeAccount(s, 'main', today)
  assert.deepEqual(s.pendingChoices, [])
})

test('A rule applies with and without the word that banks add when they book', () => {
  const names = ['Testladen 1234', 'VISA TESTLADEN 5678']
  for (const [first, then] of [names, names.toReversed()])
    for (const [cat, amount] of [
      ['Geschenke', -6000],
      ['Sonstiges', -6000],
      ['Rückerstattungen', 6000],
    ]) {
      const s = state([])
      const [one, other] = [first, then].map((name) => pay({ name, amount }))
      const learned = () => [one, other].map((r) => category(r, s))
      const before = learned()
      learn(s, one, cat)
      assert.deepEqual(learned(), [cat, cat])
      assert.equal(Object.keys(s.tags).length, 1)
      // Another choice replaces the rule, and without one it is gone for both.
      learn(s, other, 'Haushalt')
      assert.deepEqual(learned(), ['Haushalt', 'Haushalt'])
      assert.equal(Object.keys(s.tags).length, 1)
      learn(s, one, '')
      assert.deepEqual(learned(), before)
      assert.deepEqual(Object.keys(s.tags), [])
    }
})
