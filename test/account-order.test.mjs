import test from 'node:test'
import assert from 'node:assert/strict'
import { accountGroups } from '../web/ui/account-order.mjs'

test('Accounts are grouped by kind and keep their order', () => {
  const account = (id, kind) => ({ id, kind })
  const groups = (list) => accountGroups(list).map((g) => [g.title, g.list.map((a) => a.id).join()])
  const daily = [account('a', 'Girokonto'), account('b', 'Girokonto')]
  const saving = [account('c', 'Sparkonto'), account('d', 'Sparkonto')]
  assert.deepEqual(groups([saving[1], daily[1], saving[0], daily[0]]), [
    ['Everyday accounts', 'b,a'],
    ['Savings accounts', 'd,c'],
  ])
  assert.deepEqual(groups(saving), [['Savings accounts', 'c,d']])
  assert.deepEqual(groups([]), [])
})
