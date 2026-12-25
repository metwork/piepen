// When a booking gets another category, the others of its partner or contract can follow. Single ones
// can be left out, and these stay as they are.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyBank,
  bookingContracts,
  categoryInfo,
  dropContract,
  learn,
  leaveOut,
  month,
  paymentContracts,
  prepare,
} from '../shared/engine.mjs'
import {
  installClassifier,
  needsReview,
  trainClassifier,
  trainingStats,
} from '../shared/classifier.mjs'

const today = '2026-12-23'
const pay = (date, amount, more) => ({
  account: 'main',
  date,
  amount,
  name: 'Alex Beispiel',
  note: '',
  ...more,
})
const state = (rows, more) =>
  prepare({
    shopSchema: 10,
    accounts: [{ id: 'main', name: 'Girokonto', kind: 'Girokonto', balance: 100000 }],
    rows: rows.toSorted((a, b) => b.date.localeCompare(a.date)),
    tags: {},
    cycles: {},
    plans: {},
    ...more,
  })
// The category of each booking from the latest to the first. A question mark means it needs a check.
function shown(s) {
  const contractOf = bookingContracts(s, today, paymentContracts(s, today))
  return s.rows.map((r) => {
    const id = contractOf.get(r)
    return categoryInfo(r, s, id).cat + (needsReview(r, s, id) ? '?' : '')
  })
}

test('What is left out stays as it is and still asks for a check', () => {
  const s = state([
    pay('2026-12-02', -15000),
    pay('2026-10-21', -12000),
    pay('2026-08-17', -48000, { note: 'Urlaub Ostsee' }),
    pay('2026-07-05', -2000, { fileCat: 'Geschenke' }),
    pay('2026-04-11', -9000),
  ])
  const before = ['Sonstiges?', 'Sonstiges?', 'Urlaub', 'Geschenke', 'Sonstiges?']
  assert.deepEqual(shown(s), before)
  for (const r of s.rows.slice(2)) leaveOut(r, s)
  assert.deepEqual(shown(s), before)
  learn(s, s.rows[0], 'Kredit')
  assert.deepEqual(shown(s), ['Kredit', 'Kredit', ...before.slice(2)])
  // Agreeing with the general category settles only the others as well.
  learn(s, s.rows[0], '')
  learn(s, s.rows[0], 'Sonstiges')
  assert.deepEqual(shown(s), ['Sonstiges', 'Sonstiges', ...before.slice(2)])
})

test('What a former rule gave becomes the own category of the booking', () => {
  const s = state(['2026-12-02', '2026-10-21', '2026-04-11'].map((date) => pay(date, -5000)))
  learn(s, s.rows[0], 'Geschenke')
  leaveOut(s.rows[1], s)
  learn(s, s.rows[0], 'Kredit')
  assert.deepEqual(shown(s), ['Kredit', 'Geschenke', 'Kredit'])
  // It is an exception, so the local model does not learn from it.
  assert.equal(trainingStats(s).count, 2)
  // Forgetting the rule changes nothing about it either.
  learn(s, s.rows[0], '')
  assert.deepEqual(shown(s), ['Sonstiges?', 'Geschenke', 'Sonstiges?'])
})

test('A payment that is left out does not follow its contract', () => {
  const rent = Array.from({ length: 5 }, (_, i) => pay(month('2026-12-03', -i), -50000))
  const s = state(rent)
  const [{ id }] = paymentContracts(s, today)
  // One without a category before, and one that already followed the contract.
  leaveOut(s.rows[1], s, id)
  s.plans[id] = { cat: 'Miete' }
  assert.deepEqual(shown(s), ['Miete', 'Sonstiges?', 'Miete', 'Miete', 'Miete'])
  leaveOut(s.rows[2], s, id)
  s.plans[id].cat = 'Kredit'
  const after = ['Kredit', 'Sonstiges?', 'Miete', 'Kredit', 'Kredit']
  assert.deepEqual(shown(s), after)
  // They still belong to it, and it leaves its category only to the others.
  assert.equal(paymentContracts(s, today)[0].rows.length, 5)
  dropContract(s, id, s.rows, today)
  assert.equal(paymentContracts(s, today).length, 0)
  assert.deepEqual(shown(s), after)
})

test('The local model does not bring in what was left out', () => {
  // Many payments to the same person are all it needs to be sure about another one.
  const others = Array.from({ length: 12 }, (_, i) => [
    pay('2026-0' + (1 + (i % 9)) + '-11', -4000, {
      name: 'Naturkost ' + 'abcdefghijkl'[i].repeat(4),
    }),
    pay('2026-0' + (1 + (i % 9)) + '-12', -4000, {
      name: 'Radstation ' + 'abcdefghijkl'[i].repeat(4),
    }),
  ]).flat()
  for (const r of others) r.cat = r.name.startsWith('Natur') ? 'Lebensmittel' : 'Mobilität'
  const s = state([...others, pay('2026-12-02', -4000, { name: 'Naturkost Nord' })])
  const [open] = s.rows
  installClassifier(s, trainClassifier(s))
  assert.ok(categoryInfo(open, s).model, 'the model is sure')

  // What it gave before stays, whatever it learns later.
  const given = { ...open }
  leaveOut(given, s)
  delete given.ml
  assert.equal(categoryInfo(given, s).cat, 'Lebensmittel')

  // Without a prediction so far, none is made or used from now on.
  const { ml } = open
  delete open.ml
  leaveOut(open, s)
  installClassifier(s, trainClassifier(s))
  assert.equal(open.ml, undefined)
  open.ml = ml
  assert.equal(categoryInfo(open, s).cat, 'Sonstiges')
  assert.ok(needsReview(open, s))
})

test('What is left out survives the next delivery of the bank', () => {
  // The bank knows nothing of what was decided here.
  const rows = () =>
    ['2026-12-02', '2026-10-21'].map((date, i) => pay(date, -5000, { bankId: 'b' + i }))
  const s = state(rows())
  leaveOut(s.rows[1], s)
  learn(s, s.rows[0], 'Kredit')
  applyBank(s, [{ ...s.accounts[0], rows: rows(), updated: '2026-12-23T08:00:00Z' }])
  prepare(s)
  assert.deepEqual(shown(s), ['Kredit', 'Sonstiges?'])
})
