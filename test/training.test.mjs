import test from 'node:test'
import assert from 'node:assert/strict'
import { createTrainer } from '../server/training.mjs'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
// Waits for queued training, which starts after a short delay, also on a busy machine.
async function until(condition, ms = 10000) {
  for (const end = Date.now() + ms; !condition(); await sleep(50))
    if (Date.now() > end) throw Error('Condition not met in time')
}
function finance() {
  return {
    accounts: [{ id: 'one', name: 'Giro', balance: 10000 }],
    rows: ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot'].map((name, i) => ({
      account: 'one',
      amount: -100 - i,
      date: '2026-03-01',
      name,
      cat: i % 2 ? 'Mobilität' : 'Lebensmittel',
    })),
    tags: {},
    cycles: {},
  }
}
function store(state = finance()) {
  const db = {
    revision: 1,
    published: [],
    version: () => db.revision,
    read: () => structuredClone(state),
    publishTraining(s) {
      db.published.push(s)
      db.revision++
    },
  }
  return db
}

test('The worker trains the classifier and publishes the statistics', async () => {
  const db = store()
  await createTrainer(db).train()
  assert.equal(db.published.length, 1)
  assert.equal(db.published[0].mlStats.ready, true)
  assert.equal(db.published[0].mlStats.merchants, 6)
  assert.ok(db.published[0].archive?.length)
})

test('Status follows a running, failed and recovered training', async () => {
  const db = store()
  let fail = true,
    release
  const trainer = createTrainer(db, async () => {
    await new Promise((resolve) => (release = resolve))
    if (fail) throw Error('worker crashed')
    return { stats: { ready: true }, predictions: [] }
  })
  assert.equal(trainer.status(), 'idle')
  const first = trainer.train()
  // A second request joins the running one.
  assert.equal(trainer.train(), first)
  assert.equal(trainer.status(), 'running')
  await sleep(0)
  release()
  await assert.rejects(first, /worker crashed/)
  assert.equal(trainer.status(), 'failed')
  fail = false
  const second = trainer.train()
  await sleep(0)
  release()
  await second
  assert.equal(trainer.status(), 'idle')
  assert.equal(db.published.length, 1)
})

test('Nothing is trained without rows or with the model switched off', async () => {
  let runs = 0
  const fit = async () => {
    runs++
    return { stats: {}, predictions: [] }
  }
  await createTrainer(store({ ...finance(), rows: [] }), fit).train()
  await createTrainer(store({ ...finance(), mlEnabled: false }), fit).train()
  assert.equal(runs, 0)
})

test('After three outdated snapshots the training is queued again', async () => {
  const db = store()
  let runs = 0
  const trainer = createTrainer(db, async () => {
    runs++
    // Every snapshot is outdated while a sync keeps saving.
    if (runs <= 3) db.revision++
    return { stats: { ready: true }, predictions: [] }
  })
  await trainer.train()
  assert.equal(runs, 3)
  assert.equal(db.published.length, 0)
  await until(() => db.published.length)
  assert.equal(runs, 4)
  assert.equal(db.published.length, 1)
})

test('The daily check queues training only when it is due', async () => {
  let runs = 0
  const fit = async () => {
    runs++
    return { stats: { ready: true, trainedAt: new Date().toISOString() }, predictions: [] }
  }
  const recent = { ...finance(), mlStats: { trainedAt: new Date().toISOString() } }
  createTrainer(store(recent), fit).daily()
  const due = store()
  createTrainer(due, fit).daily()
  await until(() => due.published.length)
  // The recent one would have been queued at the same time.
  await sleep(200)
  assert.equal(runs, 1)
})
