// Learns the categories from the corrections of the user. That takes a moment, so it happens in a
// thread of its own while the server goes on answering.
import { Worker } from 'node:worker_threads'
import { installClassifier, needsDailyTraining } from '../shared/classifier.mjs'
import { berlinDay } from '../shared/dates.mjs'
import { prepare, captureForecast } from '../shared/engine.mjs'
import { logError } from './log.mjs'

function backgroundFit({ rows, tags, labels, shops }) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./training-worker.mjs', import.meta.url), {
      workerData: { rows, tags, labels, shops },
      env: {},
      execArgv: [],
    })
    worker.once('message', resolve)
    worker.once('error', reject)
    worker.once('exit', () => reject(Error('Training interrupted')))
  })
}

export function createTrainer(db, fit = backgroundFit) {
  let task = null,
    timer = null
  async function run() {
    for (let attempt = 0; attempt < 3; attempt++) {
      const version = db.version(),
        state = db.read('finance')
      if (!state?.rows.length || state.mlEnabled === false) return
      const result = await fit(prepare(state))
      // Predictions refer to row positions in this specific snapshot.
      if (db.version() !== version) continue
      installClassifier(state, result)
      captureForecast(prepare(state), berlinDay())
      db.publishTraining(state)
      return
    }
    queue()
  }
  function train() {
    clearTimeout(timer)
    task ??= run().finally(() => {
      task = null
    })
    return task
  }
  function queue() {
    clearTimeout(timer)
    timer = setTimeout(
      () => train().catch((e) => logError('Category training failed', e, 'warn')),
      800,
    )
    timer.unref()
  }
  function daily() {
    if (needsDailyTraining(db.read('finance'))) queue()
  }
  return { train, queue, daily }
}
