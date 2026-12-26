// Starts Piepen. With a key in .env the data is stored here and shared by all devices. Without one
// the server only delivers the files of the app, and every browser keeps its own data.
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import http from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { access, ensureSetup } from './server/access.mjs'
import { apiRoute } from './server/api.mjs'
import { fromBank, returnPath } from './server/bank-return.mjs'
import { bankService } from './server/bank-service.mjs'
import { publish, readFiles, security, sendFile } from './server/files.mjs'
import { logError } from './server/log.mjs'
import { readOldBankFile } from './server/old-bank-file.mjs'
import { pushService } from './server/push.mjs'
import { openStore } from './server/store.mjs'
import { createTrainer } from './server/training.mjs'

const { files, program } = publish(readFiles())
if (existsSync('.env')) process.loadEnvFile('.env')
const { EB_APP_ID, EB_KEY_FILE, FM_KEY, FM_PORT = '5173' } = process.env
const origin = process.env.FM_ORIGIN || 'http://127.0.0.1:' + FM_PORT
const base = new URL(origin)
if (
  base.origin !== origin ||
  (!['127.0.0.1', 'localhost'].includes(base.hostname) && base.protocol !== 'https:')
)
  throw Error('Invalid FM_ORIGIN')

let db, auth, push, banks, trainer
let setupLink = null
let delivery // The latest push delivery
const send = (alerts) => {
  delivery = push.notify(alerts).catch((e) => logError('Push failed', e, 'warn'))
}
if (FM_KEY || EB_APP_ID || EB_KEY_FILE) {
  if (!FM_KEY || FM_KEY.length < 32) throw Error('FM_KEY is missing')
  db = openStore(process.env.FM_DATA || 'data', FM_KEY, send, () => trainer.queue())
  trainer = createTrainer(db)
  auth = access(db, origin)
  setupLink = ensureSetup(db, origin)
  // The setup of a new installation includes the bank access.
  if (!db.version('password')) db.put('bankStep', true)
  push = pushService(db, process.env.FM_CONTACT || 'mailto:admin@example.org')
  banks = bankService(db, origin + returnPath, !!(EB_APP_ID && EB_KEY_FILE))
  if (banks.accessInEnv) {
    const legacy =
      !db.version('bank') && existsSync('.finanzmomo.enc')
        ? await readOldBankFile('.finanzmomo.enc', FM_KEY)
        : null
    const store = db.bankStore(legacy)
    if (legacy) store.save()
    banks.use({ id: EB_APP_ID, key: await readFile(EB_KEY_FILE) }, store)
  } else if (db.read('bankAccess')?.ready) banks.use(db.read('bankAccess'))
  upkeep()
  setInterval(upkeep, 3600000).unref()
}

// Runs every hour. Each task does its work once per day and skips the other runs.
function upkeep() {
  try {
    trainer.daily()
  } catch (e) {
    logError('Category training unavailable', e, 'warn')
  }
  try {
    db.capture()
  } catch (e) {
    logError('Forecast could not be saved', e)
  }
  try {
    if (db.version()) db.backup(true)
  } catch (e) {
    logError('Automatic backup failed', e)
  }
  banks.open?.reminders().then(
    (alerts) => alerts.length && send(alerts),
    (e) => logError('Consent reminder failed', e),
  )
}

const answer = apiRoute({ origin, program, db, auth, push, banks })
const unanswered = new Set() // Responses a stop still waits for
const server = http
  .createServer((req, res) => {
    unanswered.add(res)
    res.once('close', () => unanswered.delete(res))
    res.setHeaders(security)
    res.setHeader('Cache-Control', 'no-store')
    if (req.headers.host !== base.host || !req.url.startsWith('/')) return res.writeHead(403).end()
    const [path, query] = req.url.split('?')
    if (path === returnPath) return fromBank(banks?.open, query, req, res)
    if (path.startsWith('/api/')) return answer(path.slice(5), req, res)
    if (!files.has(path)) return res.writeHead(404).end()
    sendFile(files.get(path), req, res)
  })
  .listen(+FM_PORT, process.env.FM_BIND || '127.0.0.1', () => {
    console.log(origin)
    if (setupLink) console.log('Setup link, valid for one hour and until it is used: ' + setupLink)
    if (process.env.FM_TOKEN)
      console.log('FM_TOKEN is no longer used and can be removed from .env.')
  })

// Docker asks for a stop with SIGTERM and kills the process ten seconds later. Until then the
// bank being fetched and running requests may finish, so nothing is lost or fetched twice.
async function stop() {
  server.close()
  const finish = async () => {
    await banks?.open?.close()
    await Promise.all([...unanswered].map((res) => new Promise((done) => res.once('close', done))))
    await delivery
  }
  await Promise.race([finish(), delay(8000)])
  db?.close()
  process.exit()
}
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, stop)
