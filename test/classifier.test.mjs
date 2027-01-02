import { createTrainer } from '../server/training.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { categoryInfo, learn } from '../shared/engine.mjs'
import {
  trainClassifier,
  installClassifier,
  trainingStats,
  needsReview,
  needsDailyTraining,
  updateTraining,
} from '../shared/classifier.mjs'

const row = (name, cat) => ({ name, cat, date: '2026-03-01', account: 'one', amount: -895 })
function fixture() {
  const rows = []
  for (let i = 0; i < 15; i++) {
    const suffix = ' ' + String.fromCharCode(97 + i).repeat(4)
    rows.push(row('Naturkost' + suffix, 'Lebensmittel'), row('Radstation' + suffix, 'Mobilität'))
  }
  rows.push(row('Naturkost Nord'), row('Xyzzy'))
  return { rows, tags: {}, labels: {} }
}
test('A trained model recognises a store it has not seen', () => {
  const s = fixture()
  s.rows.push({ ...row('Naturkost Nord'), amount: 895 })
  const result = trainClassifier(s)
  assert.ok(result.stats.ready)
  installClassifier(s, result)
  assert.ok(!s.rows.pop().ml)
  const r = s.rows.at(-2)
  assert.equal(categoryInfo(r, s).cat, 'Lebensmittel')
  assert.ok(categoryInfo(r, s).model)
  assert.ok(!s.rows.at(-1).ml && needsReview(s.rows.at(-1), s))
  assert.equal(trainClassifier(s).stats.count, 30)
})
test('Assignments, rules and opt-outs take priority over predictions', () => {
  const s = fixture(),
    r = s.rows.at(-2)
  r.ml = { cat: 'Mobilität', score: 0.7 }
  assert.ok(needsReview(r, s))
  assert.equal(categoryInfo(r, s).suggestion, 'Mobilität')
  r.ml.score = 0.98
  r.name = 'Getränkemarkt'
  assert.equal(categoryInfo(r, s).cat, 'Lebensmittel')
  r.cat = 'Test'
  assert.equal(categoryInfo(r, s).cat, 'Test')
  r.noTraining = true
  s.rows[0].transfer = true
  assert.equal(trainingStats(s).count, 29)
  s.mlEnabled = false
  assert.equal(updateTraining(s, null), false)
  assert.ok(!r.ml && !s.mlStats)
})
test('Agreeing with the general category settles only what nothing else fits', () => {
  const s = { rows: [], tags: { __proto__: null }, labels: {} }
  const paid = (amount, note = '', ml) =>
    s.rows.push({ ...row('Alex Beispiel'), amount, note, ...(ml && { ml }) })
  paid(2500)
  paid(1700, 'Dein Anteil')
  paid(900, 'Erstattung')
  paid(-1200)
  paid(400, '', { cat: 'Urlaub', score: 0.6 })
  const [first, second, refund] = s.rows
  const state = () =>
    s.rows.map((r) => categoryInfo(r, s).cat + (needsReview(r, s) ? '?' : '')).join(' ')
  const open = 'Einnahmen? Einnahmen? Erstattungen Sonstiges? Einnahmen?'
  assert.equal(state(), open)

  const agreed = 'Einnahmen Einnahmen Erstattungen Sonstiges? Einnahmen'
  learn(s, first, 'Einnahmen')
  assert.equal(state(), agreed)
  assert.ok(categoryInfo(second, s).confirmed && !categoryInfo(refund, s).confirmed)
  // The word of the user also counts more than a sure prediction, and it calls for none.
  s.rows.at(-1).ml.score = 0.97
  assert.equal(state(), agreed)

  // Another category is a rule for all money received. Agreeing again takes it back.
  learn(s, second, 'Urlaub')
  assert.equal(state(), 'Urlaub Urlaub Urlaub Sonstiges? Urlaub')
  learn(s, second, 'Einnahmen')
  assert.equal(state(), agreed)
  learn(s, second, '')
  s.rows.at(-1).ml.score = 0.6
  assert.equal(state(), open)
  assert.deepEqual({ ...s.tags }, {})
})
test('What was chosen for money received says nothing about payments to the same person', () => {
  const s = { rows: [], tags: { __proto__: null }, labels: {} }
  const [received, paid] = [2500, -1200].map((amount) => ({ ...row('Lena Muster'), amount }))
  const both = () => [received, paid].map((r) => categoryInfo(r, s).cat)
  learn(s, received, 'Mieteinnahmen')
  assert.deepEqual(both(), ['Mieteinnahmen', 'Sonstiges'])
  // What was chosen for a payment also counts for a refund, unless that one has its own.
  learn(s, paid, 'Urlaub')
  assert.deepEqual(both(), ['Mieteinnahmen', 'Urlaub'])
  learn(s, received, '')
  assert.deepEqual(both(), ['Urlaub', 'Urlaub'])
  learn(s, received, 'Geschenke')
  assert.deepEqual(both(), ['Geschenke', 'Urlaub'])
  learn(s, received, '')
  // Without one of its own, forgetting takes the shared rule along.
  learn(s, received, '')
  assert.deepEqual([both(), { ...s.tags }], [['Einnahmen', 'Sonstiges'], {}])
})
test('Bookings without an amount need no check', () => {
  const s = { rows: [], tags: {}, labels: {} }
  const closing = { ...row('Nordbank'), note: 'Rechnungsabschluss zum Quartal' }
  for (const r of [closing, row('Xyzzy')]) {
    assert.equal(needsReview(r, s), true)
    assert.equal(needsReview({ ...r, amount: 0 }, s), false)
  }
})
test('Imports, daily runs and five corrections trigger training', () => {
  const s = fixture()
  s.mlStats = { trainedAt: new Date().toISOString() }
  assert.equal(needsDailyTraining(s), false)
  assert.equal(needsDailyTraining(s, Date.now() + 86400001), true)
  assert.ok(updateTraining(s, structuredClone(s), true))
  for (let i = 1; i <= 5; i++) {
    const before = structuredClone(s)
    s.rows.push(row('ABC' + i, 'Mobilität'))
    assert.equal(updateTraining(s, before), i === 5)
  }
  // There is nothing to learn from the general categories.
  s.mlStats.pending = 4
  const before = structuredClone(s)
  s.rows.push(row('XYZ', 'Sonstiges'))
  assert.equal(updateTraining(s, before), false)
  assert.equal(s.mlStats.pending, 4)
  assert.equal(trainClassifier({ rows: s.rows.slice(0, 3), tags: {} }).stats.ready, false)
})

test('Guesses stay until the next training replaces them', () => {
  const s = fixture()
  installClassifier(s, trainClassifier(s))
  const guess = () => s.rows.at(-2).ml?.cat
  const changes = [
    () => delete s.rows[0].cat,
    () => (s.shops = [{ id: 'one', name: 'Testladen', words: ['testladen'] }]),
    () => s.rows.shift(),
  ]
  for (const change of changes) {
    const before = structuredClone(s)
    change()
    assert.deepEqual([updateTraining(s, before), guess()], [true, 'Lebensmittel'])
  }
  // Without enough examples there is nothing to guess from.
  for (const r of s.rows) delete r.cat
  installClassifier(s, trainClassifier(s))
  assert.equal(guess(), undefined)
})

test('A concurrent edit discards the obsolete worker snapshot', async () => {
  let version = 1,
    runs = 0
  const current = { ...fixture(), accounts: [{ id: 'one', balance: 10000 }], cycles: {} }
  const db = {
    version: () => version,
    read: () => structuredClone(current),
    publishTraining: (s) => {
      assert.equal(s.rows.at(-2).cat, 'Mobilität')
      assert.ok(!s.rows.at(-2).ml)
      version++
    },
  }
  const trainer = createTrainer(db, async (state) => {
    if (!runs++) {
      current.rows.at(-2).cat = 'Mobilität'
      version++
    }
    return trainClassifier(state)
  })
  await trainer.train()
  assert.equal(runs, 2)
  assert.equal(version, 3)
})
