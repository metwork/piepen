import { updateTraining } from '../shared/classifier.mjs'
import { serviceOf } from '../shared/payment-services.mjs'
import { DatabaseSync } from 'node:sqlite'
import { randomBytes, createCipheriv, createDecipheriv, hkdfSync } from 'node:crypto'
import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  renameSync,
  unlinkSync,
  existsSync,
  statSync,
} from 'node:fs'
import { join } from 'node:path'
import {
  captureForecast,
  prepare,
  contracts,
  applyBank,
  bookingKey,
  payeeName,
  rowKey,
  day,
  iso,
} from '../shared/engine.mjs'

export function changes(previous, next, today) {
  if (!previous) return []
  const existing = new Set(previous.rows.map(rowKey))
  const fresh = next.rows.filter(
    (r) =>
      !existing.has(rowKey(r)) &&
      !r.imported &&
      !r.transfer &&
      r.amount < 0 &&
      r.date >= day(today, -7),
  )
  const current = contracts(next, today)
  const fixed = new Set(current.flatMap((c) => c.rows))
  const prices = current.filter((c) => c.increase && fresh.includes(c.rows[0]))
  const expenses = previous.rows.filter(
    (r) => !r.transfer && r.amount < 0 && r.date >= day(today, -90),
  )
  // Behind a payment service the shop counts. If it is not named, there is nothing to compare with.
  const byPayee = Map.groupBy(fresh.length ? expenses : [], (r) => payeeName(r, next))
  const unusual = fresh.filter((r) => {
    if (fixed.has(r)) return false
    const payee = payeeName(r, next)
    const amounts = ((!serviceOf(payee) && byPayee.get(payee)) || [])
      .map((x) => -x.amount)
      .sort((a, b) => a - b)
    return (
      -r.amount >=
      (amounts.length >= 3 ? Math.max(5000, 3 * amounts[Math.floor(amounts.length / 2)]) : 30000)
    )
  })
  return [...(prices.length ? ['price'] : []), ...(unusual.length ? ['expense'] : [])]
}
// What a bank delivers for a booking. Everything else about it was added in the app.
const bankFields = [
  'bankId',
  'date',
  'amount',
  'name',
  'note',
  'peer',
  'iban',
  'own',
  'mcc',
  'purchaseDate',
  'reservedOn',
]

export function openStore(dir, secret, notify = () => {}, scheduleTraining = () => {}) {
  if (!/^[a-f0-9]{64}$/i.test(secret)) throw Error('FM_KEY must contain 64 hexadecimal characters.')
  const folder = join(dir, 'backups')
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  const legacy = join(dir, 'finanzmomo.sqlite')
  const db = new DatabaseSync(existsSync(legacy) ? legacy : join(dir, 'piepen.sqlite'))
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS records(name TEXT PRIMARY KEY, version INTEGER NOT NULL, payload BLOB NOT NULL)`)
  const select = db.prepare('SELECT * FROM records WHERE name=?')
  const upsert = db.prepare(
    'INSERT INTO records VALUES (?,?,?) ON CONFLICT(name) DO UPDATE SET version=excluded.version,payload=excluded.payload',
  )
  // Keep the original format identifier for existing encrypted databases and backups.
  function key(name) {
    return hkdfSync('sha256', Buffer.from(secret, 'hex'), 'FinanzMomo-v1', name, 32)
  }
  function seal(name, value) {
    const iv = randomBytes(12),
      cipher = createCipheriv('aes-256-gcm', key(name), iv)
    const bytes = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()])
    return Buffer.concat([iv, cipher.getAuthTag(), bytes])
  }
  function unseal(name, bytes) {
    const dec = createDecipheriv('aes-256-gcm', key(name), bytes.subarray(0, 12))
    dec.setAuthTag(bytes.subarray(12, 28))
    return JSON.parse(Buffer.concat([dec.update(bytes.subarray(28)), dec.final()]))
  }
  function read(name, fallback = null) {
    const r = select.get(name)
    return r ? unseal(name, r.payload) : fallback
  }
  function version(name = 'finance') {
    return select.get(name)?.version || 0
  }
  function put(name, value) {
    upsert.run(name, version(name) + 1, seal(name, value))
  }
  try {
    if (!read('check')) put('check', true)
  } catch (e) {
    db.close()
    throw e
  }
  const berlinDay = () =>
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
  function capture(today = berlinDay()) {
    const state = read('finance')
    if (!state?.accounts.length || state.archive?.at(-1)?.date === today) return
    captureForecast(prepare(state), today)
    put('finance', state)
  }
  // Only derived predictions changed between these two revisions.
  let trainingRevision = -1
  function publishTraining(state) {
    put('finance', state)
    trainingRevision = version()
  }
  let excluded = new Set()
  let closed = new Set() // Accounts that no longer exist at their bank
  const closedIn = (state) =>
    new Set((state?.accounts || []).filter((a) => a.closed).map((a) => a.id))
  function commit(value, expected, imported = false) {
    const refresh = version() !== expected
    if (refresh && (version() !== trainingRevision || expected !== trainingRevision - 1))
      return false
    if (
      !Array.isArray(value.rows) ||
      !Array.isArray(value.accounts) ||
      !value.tags ||
      !value.cycles
    )
      throw Error('Invalid data format')
    if (
      value.accounts.some((a) => !Number.isSafeInteger(a.balance) || !/^[-a-zA-Z0-9]+$/.test(a.id))
    )
      throw Error('Invalid account')
    const ids = new Set(value.accounts.map((a) => a.id))
    if (
      value.rows.some(
        (r) =>
          !ids.has(r.account) ||
          !Number.isSafeInteger(r.amount) ||
          typeof r.name !== 'string' ||
          !/^\d{4}-\d\d-\d\d$/.test(r.date),
      )
    )
      throw Error('Invalid transaction')
    const state = prepare(value)
    const previous = read('finance')
    // A bank consent may still contain accounts explicitly removed on another device.
    const ignored = new Set(state.excludedBankIds ?? previous?.excludedBankIds ?? [])
    for (const a of previous?.accounts || []) if (a.bank && !ids.has(a.id)) ignored.add(a.id)
    for (const id of ids) ignored.delete(id)
    state.excludedBankIds = [...ignored]
    state.archive = previous?.archive || []
    if (refresh) for (const r of state.rows) delete r.ml
    const retrain = updateTraining(state, previous, imported || refresh)
    const alerts = changes(previous, state, iso(new Date()))
    captureForecast(state, berlinDay())
    put('finance', state)
    excluded = ignored
    closed = closedIn(state)
    if (retrain) queueMicrotask(scheduleTraining)
    if (alerts.length) queueMicrotask(() => notify(alerts))
    return true
  }
  // Keys of the bookings that came with a sync and were not looked at on any device yet.
  const unseen = () => read('unseen', [])
  function markSeen(keys) {
    const seen = new Set(keys)
    const before = unseen()
    const rest = before.filter((key) => !seen.has(key))
    if (rest.length < before.length) put('unseen', rest)
  }
  function bankStore(initial) {
    const data = read('bank', initial || { accounts: [], links: [] })
    const arrived = new Set() // New bookings since the last save
    const finance = read('finance')
    // Older versions removed accounts from finance but left successful imports in the bank cache.
    if (finance && !finance.excludedBankIds && version('bank')) {
      const present = new Set(finance.accounts.map((a) => a.id))
      const missing = data.accounts.filter((a) => a.bank && !present.has(a.id))
      if (missing.length) {
        finance.excludedBankIds = missing.map((a) => a.id)
        put('finance', finance)
      }
    }
    excluded = new Set(finance?.excludedBankIds || [])
    closed = closedIn(finance)
    function previousAccount(id) {
      const state = read('finance')
      const saved = state?.accounts?.find((a) => a.id === id && a.bank)
      const rows = (state?.rows || [])
        .filter((r) => r.account === id && r.bankId)
        .map((r) => Object.fromEntries(bankFields.map((field) => [field, r[field]])))
      if (!saved) return { rows }
      const {
        balance,
        balanceAt,
        balanceType,
        transactionsAt,
        updated,
        pending,
        pendingReport,
        syncThrough,
        history,
        shortDays,
      } = saved
      return {
        rows,
        balance,
        balanceAt,
        balanceType,
        transactionsAt,
        updated,
        pending,
        pendingReport,
        syncThrough,
        history,
        shortDays,
      }
    }
    return {
      data,
      previousAccount,
      consents: { read: () => read('consents', []), write: (list) => put('consents', list) },
      isExcluded: (id) => excluded.has(id),
      isClosed: (id) => closed.has(id),
      arrived(id, rows) {
        for (const { bankId } of rows) arrived.add(bookingKey({ account: id, bankId }))
      },
      save() {
        db.exec('BEGIN IMMEDIATE')
        try {
          data.accounts = data.accounts.filter((a) => !excluded.has(a.id))
          put('bank', data)
          const old = read('finance') || { accounts: [], rows: [], tags: {}, cycles: {} }
          const changed = data.accounts.filter(
            (a) => !old.accounts.some((o) => o.id === a.id && o.updated === a.updated),
          )
          if (changed.length) {
            const next = applyBank(old, changed)
            commit(next, version(), true)
            // Read from the bookings themselves, so removed ones do not stay marked.
            const marked = new Set([...unseen(), ...arrived])
            if (marked.size)
              put(
                'unseen',
                next.rows.map(bookingKey).filter((key) => marked.has(key)),
              )
          }
          db.exec('COMMIT')
          arrived.clear()
        } catch (e) {
          db.exec('ROLLBACK')
          throw e
        }
      },
    }
  }
  function backup(auto = false) {
    const date = new Date().toISOString().replaceAll(':', '-')
    const name = 'piepen-' + (auto ? date.slice(0, 10) : date) + '.fmb'
    const path = join(folder, name)
    if (auto && existsSync(path)) return
    // Sign-ins stay on this server. A restored copy starts signed out.
    const records = db
      .prepare(
        "SELECT name,version,payload FROM records WHERE name NOT IN ('sessions', 'totpPending', 'setup', 'accessReset', 'consents')",
      )
      .all()
      .map((r) => [r.name, r.version, unseal(r.name, r.payload)])
    const bytes = seal('backup-v1', { format: 1, records })
    writeFileSync(path + '.tmp', bytes, { mode: 0o600 })
    renameSync(path + '.tmp', path)
    if (auto) for (const n of dailyBackups().slice(0, -30)) unlinkSync(join(folder, n))
    return { name, bytes }
  }
  const dailyBackups = () =>
    readdirSync(folder)
      .filter((n) => /^(?:fm|piepen)-\d{4}-\d\d-\d\d\.fmb$/.test(n))
      .sort()
  // When the last daily backup was made, or 0 without one.
  function lastBackup() {
    const name = dailyBackups().at(-1)
    return name ? statSync(join(folder, name)).mtimeMs : 0
  }
  function restore(path) {
    const { format, records } = unseal('backup-v1', readFileSync(path))
    if (format !== 1 || !records.some(([name]) => name === 'check')) throw Error('Invalid backup')
    if (db.prepare('SELECT count(*) AS n FROM records').get().n > 1)
      throw Error('A backup can only be restored into an empty folder.')
    db.exec('BEGIN IMMEDIATE')
    try {
      for (const [name, v, value] of records) upsert.run(name, v, seal(name, value))
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  return {
    read,
    put,
    publishTraining,
    version,
    capture,
    commit,
    unseen,
    markSeen,
    bankStore,
    backup,
    lastBackup,
    restore,
    close: () => db.close(),
  }
}
