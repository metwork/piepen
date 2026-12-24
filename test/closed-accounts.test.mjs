// Accounts that were closed at the bank: their bookings stay, their last balance is gone.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  accuracy,
  available,
  captureForecast,
  contracts,
  day,
  emergencyFund,
  forecast,
  insightBase,
  month,
  pendingRows,
  prepare,
  projected,
  scheduledPayments,
} from '../shared/engine.mjs'

const today = '2026-12-15'
const account = (id, balance, extra) => ({ id, name: id, kind: 'Girokonto', balance, ...extra })
const state = (rows = [], accounts = []) =>
  prepare({
    accounts: [
      account('main', 100000),
      account('old', 24000, {
        closed: true,
        pending: [{ account: 'old', date: today, name: 'Testladen', amount: -500, pending: true }],
      }),
      ...accounts,
    ],
    rows,
    tags: {},
    cycles: {},
    plans: {},
    availableUntil: 'month',
  })
const row = (account, date, amount, name = 'Testladen') => ({ account, date, amount, name })

test('A closed account counts in no balance and holds no reservations', () => {
  const s = state([row('old', '2026-11-03', -1500), row('main', '2026-12-03', -2500)])
  assert.equal(s.balance, 100000)
  assert.deepEqual(pendingRows(s, today), [])
  assert.equal(forecast(s, today, 5, 'fixed').points.at(-1).balance, 100000)
  // Its forecast cannot be chosen any more, so all others count.
  assert.equal(projected(s, 'old'), s)
  assert.equal(projected(s, 'main').balance, 100000)
  assert.equal(s.rows.length, 2, 'the bookings stay')
  // Opened again it counts as before.
  delete s.accounts[1].closed
  prepare(s)
  assert.equal(s.balance, 124000)
  assert.equal(pendingRows(s, today).length, 1)
  assert.equal(projected(s, 'old').balance, 24000)
})

test('A salary reserved on a closed account does not end the period', () => {
  const salaries = [0, 1, 2, 3, 4].map((i) => ({
    ...row('main', month('2026-12-01', -i), 200000, 'Testfirma'),
    cat: 'Gehalt',
  }))
  const s = state(salaries)
  delete s.availableUntil
  const until = () => available(s, today).date
  const expected = until()
  s.accounts[1].pending = [
    { ...row('old', '2026-12-20', 200000, 'Testfirma'), cat: 'Gehalt', pending: true },
  ]
  assert.equal(until(), expected)
  delete s.accounts[1].closed
  assert.equal(until(), '2026-12-20')
})

test('The emergency fund leaves out closed accounts, also chosen ones', () => {
  const salaries = [1, 2, 3, 4, 5].map((i) => ({
    ...row('main', month('2026-12-01', -i), 200000, 'Testfirma'),
    cat: 'Gehalt',
  }))
  const s = state(salaries, [account('savings', 50000)])
  const fund = () => emergencyFund(insightBase(s, today, contracts(s, today)))
  const names = () => fund().accounts.map((a) => a.id)
  assert.deepEqual([names(), fund().saved], [['main', 'savings'], 150000])
  s.reserve = { accounts: ['old', 'savings'] }
  assert.deepEqual([names(), fund().saved, fund().selected], [['savings'], 50000, true])
  // If only closed accounts are left of a selection, all open ones count.
  s.reserve = { accounts: ['old'] }
  assert.deepEqual([names(), fund().selected], [['main', 'savings'], false])
})

test('A forecast is only compared with one for the same open accounts', () => {
  const s = state()
  captureForecast(s, day(today, -1))
  assert.deepEqual(accuracy(s, today), [{ n: 1, estimate: 100000, error: 0 }])
  delete s.accounts[1].closed
  assert.deepEqual(accuracy(prepare(s), today), [])
})

test('Contracts of a closed account go on with the next one', () => {
  const rent = (account, i) => row(account, month('2026-12-03', -i), -60000, 'Vermieter Muster')
  const paid = [1, 2, 3, 4, 5].map((i) => rent('old', i))
  const expected = (s) =>
    scheduledPayments(s, today, day(today, 40)).map((e) => [e.date, e.amount, !!e.pending])
  // Not paid yet in December, from no account.
  const s = state(paid)
  assert.deepEqual(expected(s), [
    ['2026-12-03', -60000, false],
    ['2027-01-03', -60000, false],
  ])
  // What the other account has reserved is this payment and not a second one.
  s.accounts[0].pending = [{ ...rent('main', 0), date: today, pending: true }]
  assert.deepEqual(expected(prepare(s)), [
    [today, -60000, true],
    ['2027-01-03', -60000, false],
  ])
  // Booked it continues the contract.
  const [contract, ...others] = contracts(state([rent('main', 0), ...paid]), today)
  assert.deepEqual(others, [])
  assert.deepEqual([contract.rows.length, contract.next], [6, '2027-01-03'])
})

test('Between two open accounts a reservation still belongs to its own', () => {
  const rows = [1, 2, 3, 4, 5].map((i) =>
    row('second', month('2026-12-03', -i), -60000, 'Vermieter Muster'),
  )
  const s = state(rows, [account('second', 0)])
  s.accounts[0].pending = [{ ...row('main', today, -60000, 'Vermieter Muster'), pending: true }]
  const events = scheduledPayments(prepare(s), today, day(today, 5))
  assert.deepEqual(events.map((e) => [e.account, !!e.pending]).sort(), [
    ['main', true],
    ['second', false],
  ])
})
