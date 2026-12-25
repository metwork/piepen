import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeStates, MergeConflict } from '../shared/merge.mjs'

const row = (name, amount, extra = {}) => ({
  account: 'main',
  date: '2026-12-01',
  name,
  amount,
  ...extra,
})
const base = () => ({
  accounts: [
    { id: 'main', name: 'Giro', balance: 1000 },
    { id: 'card', name: 'Karte', balance: 0 },
  ],
  rows: [row('REWE', -2000), row('Miete', -80000, { bankId: 'b1' }), row('Kaffee', -300)],
  tags: {},
  cycles: { miete: 1 },
  plans: {},
  excludedPayments: [],
})

test('A local edit survives a bank sync that added rows and changed the balance', () => {
  const mine = base()
  mine.rows[0].cat = 'Restaurants'
  mine.cycles.rewe = 0
  const theirs = base()
  theirs.accounts[0].balance = 500
  theirs.accounts[0].updated = '2026-12-02T08:00:00Z'
  theirs.rows.push(row('Bäcker', -450, { bankId: 'b2' }))
  const merged = mergeStates(base(), mine, theirs)
  assert.equal(merged.accounts[0].balance, 500)
  assert.equal(merged.rows.length, 4)
  assert.equal(merged.rows.find((r) => r.name === 'REWE').cat, 'Restaurants')
  assert.deepEqual(merged.cycles, { miete: 1, rewe: 0 })
})

test('Deletions, additions and edits of different rows on two devices combine', () => {
  const mine = base()
  mine.rows.splice(2, 1)
  mine.rows.push(row('Kino', -1200))
  const theirs = base()
  theirs.rows[1].memo = 'Dezember'
  theirs.rows.push(row('Kino', -1200), row('Bus', -300))
  const merged = mergeStates(base(), mine, theirs)
  // The identical new row from both devices is kept once.
  assert.deepEqual(
    merged.rows.map((r) => r.name),
    ['REWE', 'Miete', 'Kino', 'Bus'],
  )
  assert.equal(merged.rows[1].memo, 'Dezember')
})

test('Pictures of different merchants from two devices combine', () => {
  const [mine, theirs] = ['one', 'two'].map((id) => ({ ...base(), shopImages: { [id]: 'data:,' } }))
  assert.deepEqual(mergeStates(base(), mine, theirs).shopImages, { one: 'data:,', two: 'data:,' })
})

test('Editing the amount of a manual row replaces it once', () => {
  const mine = base()
  mine.rows[2].amount = -350
  const theirs = base()
  theirs.accounts[1].name = 'Kreditkarte'
  const merged = mergeStates(base(), mine, theirs)
  assert.deepEqual(
    merged.rows.filter((r) => r.name === 'Kaffee').map((r) => r.amount),
    [-350],
  )
  assert.equal(merged.accounts[1].name, 'Kreditkarte')
})

test('A reorder on one device is kept while the other device edits an account', () => {
  const mine = base()
  mine.accounts.reverse()
  const theirs = base()
  theirs.accounts[0].name = 'Girokonto'
  const merged = mergeStates(base(), mine, theirs)
  assert.deepEqual(
    merged.accounts.map((a) => a.name),
    ['Karte', 'Girokonto'],
  )
})

test('The same value changed differently on both sides is a conflict', () => {
  const mine = base()
  mine.rows[0].cat = 'Restaurants'
  const theirs = base()
  theirs.rows[0].cat = 'Lebensmittel'
  assert.throws(() => mergeStates(base(), mine, theirs), MergeConflict)
  const deleted = base()
  deleted.rows.splice(0, 1)
  assert.throws(() => mergeStates(base(), deleted, theirs), MergeConflict)
})

test('Values derived by the server follow the server on a conflict', () => {
  const mine = base()
  mine.mlStats = { pending: 1 }
  mine.rows[0].ml = 'Shopping'
  mine.rows[0].cat = 'Restaurants'
  const theirs = base()
  theirs.mlStats = { ready: true }
  theirs.rows[0].ml = 'Lebensmittel'
  const merged = mergeStates(base(), mine, theirs)
  assert.deepEqual(merged.mlStats, { ready: true })
  assert.deepEqual([merged.rows[0].ml, merged.rows[0].cat], ['Lebensmittel', 'Restaurants'])
})

test('Identical changes on both sides and missing keys merge without conflict', () => {
  const mine = base()
  mine.tags.rewe = 'Lebensmittel'
  delete mine.plans
  const theirs = base()
  theirs.tags.rewe = 'Lebensmittel'
  const merged = mergeStates(base(), mine, theirs)
  assert.deepEqual(merged.tags, { rewe: 'Lebensmittel' })
  assert.equal('plans' in merged, false)
})
