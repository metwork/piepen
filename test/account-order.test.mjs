import test from 'node:test'
import assert from 'node:assert/strict'
import { accountGroups, placeAccount, balanceInfo } from '../web/ui/account-order.mjs'
const accounts = [
  { id: 'a', kind: 'Girokonto', balance: 42, bank: true },
  { id: 'b', kind: 'Sparkonto', balance: 65 },
  { id: 'c', kind: 'Girokonto', balance: -23 },
]
const ids = (list) => list.map((a) => a.id)
test('Group interleaved accounts without changing their relative order', () => {
  assert.deepEqual(
    accountGroups(accounts).map((g) => [g.title, ids(g.list)]),
    [
      ['Tägliche Konten', ['a', 'c']],
      ['Sparkonten', ['b']],
    ],
  )
  assert.deepEqual(ids(placeAccount(accounts, 'c', 'Girokonto', 0)), ['c', 'a', 'b'])
})
test('Switch groups, reorder savings and move the last daily account', () => {
  const moved = placeAccount(accounts, 'a', 'Sparkonto')
  assert.deepEqual(ids(moved), ['c', 'b', 'a'])
  assert.deepEqual(moved[2], { ...accounts[0], kind: 'Sparkonto' })
  const sorted = placeAccount(moved, 'a', 'Sparkonto', 0)
  assert.deepEqual(ids(sorted), ['c', 'a', 'b'])
  const allSaving = placeAccount(sorted, 'c', 'Sparkonto')
  assert.equal(accountGroups(allSaving).length, 1)
  assert.deepEqual(ids(placeAccount(allSaving, 'b', 'Girokonto')), ['b', 'a', 'c'])
  assert.equal(accounts[0].kind, 'Girokonto')
})

test('Bank balance labels distinguish booked, available, expected and unknown balances', () => {
  for (const [code, label] of Object.entries({
    ITBD: 'Gebuchter Kontostand',
    CLBD: 'Gebuchter Kontostand',
    ITAV: 'Verfügbarer Kontostand',
    CLAV: 'Verfügbarer Kontostand',
    XPCD: 'Erwarteter Kontostand',
  })) {
    const info = balanceInfo(code)
    assert.equal(info.label, label)
    assert.match(info.hint, ['ITBD', 'CLBD'].includes(code) ? /zusätzlich/ : /bereits enthalten/)
  }
  assert.equal(balanceInfo(undefined).label, 'Kontostand')
})
