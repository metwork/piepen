import { cardDates } from '../shared/purchases.mjs'
import {
  sign,
  createHash,
  randomUUID,
  randomBytes,
  createCipheriv,
  createDecipheriv,
} from 'node:crypto'
import { readFile, writeFile, rename } from 'node:fs/promises'
import { bankNotice } from '../shared/contracts.mjs'
import { historyRanges, month, day, iso, cents, unnamed } from '../shared/engine.mjs'
import {
  providerCode,
  recordAttempt,
  sessionOver,
  transient,
  classify,
  explain,
} from './bank-diagnostics.mjs'
import { logError } from './log.mjs'
import { RequestError } from './errors.mjs'

const digest = (v) => createHash('sha256').update(v).digest('hex')
const pack = (v) => Buffer.from(JSON.stringify(v)).toString('base64url')
const compactIban = (v) => v.replaceAll(' ', '').toUpperCase()
// Own accounts are recognized by the hash of their number.
const ibanHash = (v) => (v ? digest(compactIban(v)) : undefined)
// Some banks mask a number. Only a complete one is worth keeping.
const readableIban = (v) => v && /^[A-Z]{2}\d{2}[A-Z\d]{11,30}$/.exec(compactIban(v))?.[0]
// The end of a number is enough to recognize it. Of a card Piepen keeps no more than that.
const ending = (v) => v && /[A-Z\d]{4}$/.exec(compactIban(v))?.[0]
// What a bank says about an account itself. Hardly any bank fills in everything. The empty text
// stands for an account without a readable IBAN, so nobody asks for it again.
const details = (a) => {
  const known = {
    type: a.cash_account_type,
    label: a.details,
    product: a.product,
    holder: a.name,
    iban: ending(a.account_id?.iban),
    number: ending(a.account_id?.other?.identification),
  }
  return {
    about: Object.fromEntries(Object.entries(known).filter(([, v]) => v)),
    iban: readableIban(a.account_id?.iban) || '',
  }
}
export function client(appId, key, transport = fetch) {
  return async (path, body, method = body ? 'POST' : 'GET', visitor = null) => {
    const iat = Math.floor(Date.now() / 1000)
    const data =
      pack({ typ: 'JWT', alg: 'RS256', kid: appId }) +
      '.' +
      pack({ iss: 'enablebanking.com', aud: 'api.enablebanking.com', iat, exp: iat + 300 })
    const jwt = data + '.' + sign('RSA-SHA256', Buffer.from(data), key).toString('base64url')
    const res = await transport('https://api.enablebanking.com' + path, {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(60000),
      headers: { Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json', ...visitor },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!res.ok) {
      const error = Error('Enable Banking HTTP ' + res.status)
      error.providerCode = await providerCode(res)
      if ([429, 503].includes(res.status) || error.providerCode === 'ASPSP_RATE_LIMIT_EXCEEDED')
        error.retryAfter = res.headers?.get('Retry-After')
      throw error
    }
    return res.status === 204 ? {} : res.json()
  }
}
export async function vault(file, secret) {
  const key = Buffer.from(secret, 'hex')
  if (key.length !== 32) throw Error('FM_KEY must contain 64 hexadecimal characters.')
  let data = { links: [], accounts: [] }
  try {
    const raw = await readFile(file)
    const dec = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12))
    dec.setAuthTag(raw.subarray(12, 28))
    data = JSON.parse(Buffer.concat([dec.update(raw.subarray(28)), dec.final()]))
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
  return {
    data,
    async save() {
      const iv = randomBytes(12),
        enc = createCipheriv('aes-256-gcm', key, iv)
      const bytes = Buffer.concat([enc.update(JSON.stringify(data)), enc.final()])
      await writeFile(file + '.tmp', Buffer.concat([iv, enc.getAuthTag(), bytes]), { mode: 0o600 })
      await rename(file + '.tmp', file)
    },
  }
}
function euro(v) {
  if (v?.currency !== 'EUR') throw Error('Not in EUR')
  return cents(v.amount)
}
// A one-time import can ask for everything the bank offers. Enable Banking then searches
// for the longest period itself, possibly with several requests to the bank.
export const longest = 'max'
export const validBackfill = (range) =>
  range === longest || (typeof range === 'string' && Object.hasOwn(historyRanges(), range))
export function historyStart(today, range) {
  if (typeof range !== 'string' || !Object.hasOwn(historyRanges(), range))
    throw Error('Invalid range')
  const n = parseInt(range, 10)
  return range.endsWith('y') ? month(today, -12 * n) : day(today, -n)
}
const fingerprint = (r) => digest(JSON.stringify([r.date, r.amount, r.name, r.note]))
// Only entry_reference is stable. The bank may issue a new transaction_id on every request,
// so transactions without a reference are matched to stored rows by content.
function bankIds(stored, transactions) {
  const used = new Set(
    transactions.filter((t) => t.entry_reference).map((t) => digest(String(t.entry_reference))),
  )
  const known = new Map()
  for (const r of stored) {
    if (used.has(r.bankId)) continue
    const content = fingerprint(r)
    if (!known.has(content)) known.set(content, [])
    known.get(content).push(r.bankId)
  }
  return (t, row) => {
    if (t.entry_reference) return digest(String(t.entry_reference))
    const content = fingerprint(row)
    let id = known.get(content)?.shift()
    for (let i = 0; !id || used.has(id); i++) id = content + '-' + i
    used.add(id)
    return id
  }
}
// Legacy snapshots used a single timestamp. Null means this part has never succeeded.
function transactionStamp(old) {
  return old?.transactionsAt === undefined ? old?.updated : old.transactionsAt
}
async function readBalance(api, a) {
  const { balances } = await api('/accounts/' + encodeURIComponent(a.uid) + '/balances')
  const bal = ['ITBD', 'CLBD', 'XPCD', 'ITAV', 'CLAV']
    .map((k) => balances.find((b) => b.balance_type === k))
    .find(Boolean)
  if (!bal) throw Error('No booked balance')
  return {
    balance: euro(bal.balance_amount),
    balanceType: bal.balance_type,
    balanceAt: new Date().toISOString(),
  }
}
function combine(a, old, balance, bookings) {
  // A monotonic revision also distinguishes consecutive updates within one millisecond.
  const updated = new Date(Math.max(Date.now(), (Date.parse(old?.updated) || 0) + 1)).toISOString()
  return {
    ...old,
    id: a.id,
    ...(a.own && { own: a.own }),
    ...(a.iban && { iban: a.iban }),
    name: a.name,
    kind: a.kind,
    bank: true,
    updated,
    balance: old?.balance ?? 0,
    balanceAt: old?.balanceAt === undefined ? (old?.updated ?? null) : old.balanceAt,
    transactionsAt: transactionStamp(old) ?? null,
    partial: !balance ? 'balance' : !bookings ? 'transactions' : null,
    ...balance,
    ...bookings,
  }
}
export async function download(api, a, old, today, range = '1y', historical = false) {
  const balance = await readBalance(api, a)
  const bookings = await readTransactions(api, a, old, today, range, historical)
  return combine(a, old, balance, bookings)
}
// Reconcile within this account only. Consume each posting at most once.
function settleCards(rows, previous, pending, today) {
  const claimed = new Set()
  const merchant = (r) =>
    r.name
      .toLowerCase()
      .replace(/^visa\s+/, '')
      .trim()
  const old = previous.map((r) => ({ ...r, ...cardDates(r, today) }))
  const priorById = new Map(old.filter((r) => r.bankId).map((r) => [r.bankId, r]))
  if (!old.length && !pending.length) return pending
  // Reserve exact references first, even if a similar hold appears earlier in the response.
  for (const hold of [...old, ...pending]) {
    const posted = hold.bankId && rows.get(hold.bankId)
    if (posted) claimed.add(posted)
  }
  const time = (r) => /Zeit\s*[: ]?\s*(\d{2}:\d{2})/i.exec(r.note || '')?.[1]
  const cards = new Map()
  for (const r of rows.values()) {
    if (r.amount >= 0) continue
    const key = merchant(r)
    if (!cards.has(key)) cards.set(key, [])
    cards.get(key).push(r)
  }
  function match(hold, allowMissingDate) {
    if (hold.bankId && rows.has(hold.bankId)) return rows.get(hold.bankId)
    if (!hold.purchaseDate || !merchant(hold) || hold.name === unnamed) return
    const candidates = (cards.get(merchant(hold)) || []).filter(
      (r) =>
        !claimed.has(r) &&
        r.amount === hold.amount &&
        (!time(r) || !time(hold) || time(r) === time(hold)) &&
        (r.purchaseDate
          ? r.purchaseDate === hold.purchaseDate
          : allowMissingDate &&
            r.date >= hold.purchaseDate &&
            r.date <= day(hold.purchaseDate, 21)),
    )
    if (candidates.length === 1) return candidates[0]
  }
  function settle(hold, posted) {
    claimed.add(posted)
    if (hold.purchaseDate) posted.purchaseDate = hold.purchaseDate
    else if (!posted.purchaseDate && hold.reservedOn) posted.reservedOn = hold.reservedOn
  }
  const remaining = []
  for (const hold of pending) {
    const prior = hold.bankId && priorById.get(hold.bankId)
    if (prior?.purchaseDate) hold.purchaseDate = prior.purchaseDate
    if (prior?.reservedOn && !hold.purchaseDate) hold.reservedOn = prior.reservedOn
    const posted = match(hold, false)
    if (posted) settle(hold, posted)
    else remaining.push(hold)
  }
  for (const hold of old) {
    if (hold.bankId && remaining.some((r) => r.bankId === hold.bankId)) continue
    const posted = match(hold, true)
    if (posted) settle(hold, posted)
  }
  return remaining
}
// Reads every page of the account's transactions. Reservations only come with live requests.
async function fetchPages(api, a, { from, all, historical, today }) {
  const url = '/accounts/' + encodeURIComponent(a.uid) + '/transactions?'
  const transactions = [],
    reservations = [],
    seen = new Set()
  let cursor
  do {
    // An upper date bound can exclude authorizations with a future value date.
    const q = new URLSearchParams(all ? { strategy: 'longest' } : { date_from: from })
    if (historical) {
      // Enable Banking ignores date_to with the longest strategy.
      if (!all) q.set('date_to', today)
      q.set('transaction_status', 'BOOK')
    }
    if (cursor) q.set('continuation_key', cursor)
    const page = await api(url + q)
    transactions.push(...page.transactions.filter((t) => !t.status || t.status === 'BOOK'))
    if (!historical)
      reservations.push(...page.transactions.filter((t) => ['PDNG', 'HOLD'].includes(t.status)))
    cursor = page.continuation_key
    if (cursor && seen.has(cursor)) throw Error('Repeated page')
    seen.add(cursor)
  } while (cursor)
  return { transactions, reservations }
}
async function readTransactions(api, a, old, today, range, historical = false, shortDays = 0) {
  const all = historical && range === longest
  const prior = (old?.syncThrough || transactionStamp(old))?.slice(0, 10)
  const from = all
    ? null
    : shortDays
      ? day(today, -shortDays)
      : prior && !historical
        ? day(prior, -14)
        : historyStart(today, range)
  // A short manual request must not create a gap after a long offline period.
  const syncThrough = historical && prior && from && prior < from ? prior : today
  const rows = new Map((old?.rows || []).map((r) => [r.bankId, { ...r }]))
  const { transactions, reservations } = await fetchPages(api, a, { from, all, historical, today })
  const nextId = bankIds(old?.rows || [], transactions)
  const normalize = (t, pending = false) => {
    const date = t.booking_date || t.value_date || t.transaction_date || (pending ? today : null)
    if (
      !date ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !['CRDT', 'DBIT'].includes(t.credit_debit_indicator)
    )
      throw Error('Incomplete transaction')
    const debit = t.credit_debit_indicator === 'DBIT'
    const amount = Math.abs(euro(t.transaction_amount)) * (debit ? -1 : 1)
    const note = [t.remittance_information || ''].flat().join(' ').trim()
    const name = (debit ? t.creditor : t.debtor)?.name?.trim() || note || unnamed
    const party = (debit ? t.creditor_account : t.debtor_account)?.iban
    const bankId = pending
      ? t.entry_reference
        ? digest(String(t.entry_reference))
        : undefined
      : nextId(t, { date, amount, name, note })
    const oldRow = rows.get(bankId)
    const mcc = String(
      t.merchant_category_code ??
        t.mcc ??
        t.card_transaction?.merchant_category_code ??
        oldRow?.mcc ??
        '',
    )
    const row = {
      bankId,
      date,
      amount,
      name,
      note,
      peer: ibanHash(party),
      iban: readableIban(party) || oldRow?.iban,
      own: a.own,
      ...(/^\d{4}$/.test(mcc) ? { mcc } : {}),
    }
    if (pending && !t.booking_date && !t.value_date) row.noBookingEstimate = true
    const dates = cardDates({ ...row, pending }, today, t.transaction_date, !!t.card_transaction)
    if (oldRow?.purchaseDate) dates.purchaseDate = oldRow.purchaseDate
    else if (oldRow?.reservedOn && !dates.purchaseDate) dates.reservedOn = oldRow.reservedOn
    return { ...row, ...dates }
  }
  let delivered = null
  for (const t of transactions) {
    const row = normalize(t)
    rows.set(row.bankId, row)
    if (!delivered || row.date < delivered) delivered = row.date
  }
  // Replace only after a complete fetch. Unreferenced identical holds may be distinct purchases.
  const pending = [],
    references = new Set()
  let skipped = 0
  if (historical)
    pending.push(...(old?.pending || []).map((r) => ({ ...r, ...cardDates(r, today) })))
  for (const t of reservations) {
    let row
    try {
      row = normalize(t, true)
    } catch {
      skipped++
      continue
    }
    if (row.bankId && references.has(row.bankId)) continue
    references.add(row.bankId)
    pending.push({ ...row, account: a.id, pending: true, status: t.status })
  }
  const updated = new Date().toISOString()
  const pendingReport = historical
    ? old?.pendingReport
    : {
        checked: updated,
        lastSeen: reservations.length ? updated : old?.pendingReport?.lastSeen,
        PDNG: reservations.filter((t) => t.status === 'PDNG').length,
        HOLD: reservations.filter((t) => t.status === 'HOLD').length,
        skipped,
      }
  return {
    pending: settleCards(rows, old?.pending || [], pending, today),
    pendingReport,
    syncThrough,
    rows: [...rows.values()],
    transactionsAt: updated,
    // What the last one-time import asked for and how far back the bank actually went.
    history: historical ? { requested: from, delivered, checked: updated } : old?.history,
  }
}
const hour = 3600000
// Opening the app refreshes data older than this. A bank that did not accept a visit is left
// out for a week.
const openingInterval = 2 * hour
const refusalPeriod = 7 * 24 * hour
// A consent has to be renewed by hand. This is how long before its end the reminders start.
const consentNotice = 14 * 24 * hour
function retryDeadline(error, strikes) {
  const now = Date.now()
  const value = error.retryAfter?.trim()
  const deadline = value && /^\d+$/.test(value) ? now + Number(value) * 1000 : Date.parse(value)
  if (Number.isFinite(deadline) && deadline >= now && deadline <= 8640000000000000)
    return Math.max(now + 60000, deadline)
  return now + Math.min(24, 8 * 2 ** (strikes - 1)) * hour
}
export function banking(
  api,
  store,
  redirect,
  getRange = () => '1y',
  getInterval = () => '8h',
  getLanguage = () => 'en',
) {
  const { data } = store
  // When the server fetches again on its own. The choice can change at any time.
  const nextRegular = (link) => (link.attempt || 0) + parseInt(getInterval()) * hour
  let busy = false,
    running = null,
    closing = false,
    progress = null, // What the running sync has done so far
    last = null, // and the result of the previous one
    banks = []
  // Consents in progress. The store keeps them, so a bank redirect still works after a restart.
  const consents = store.consents || {
    list: [],
    read: () => consents.list,
    write: (l) => (consents.list = l),
  }
  const openConsents = () => consents.read().filter((p) => p.exp >= Date.now())
  // After reconnecting, the bank cache can be empty while older imports still exist in SQLite.
  const cached = (a) => data.accounts.find((x) => x.id === a.id)
  const previous = (a) => cached(a) || store.previousAccount?.(a.id) || { rows: [] }
  function keep(fresh) {
    const i = data.accounts.findIndex((x) => x.id === fresh.id)
    if (i < 0) data.accounts.push(fresh)
    else data.accounts[i] = fresh
  }
  async function exclusive(fn, wait = false) {
    while (wait && busy) await running.catch(() => {})
    if (busy) throw Error('busy')
    busy = true
    running = (async () => {
      try {
        return await fn()
      } finally {
        busy = false
      }
    })()
    return running
  }
  async function revoke(session) {
    try {
      await api('/sessions/' + encodeURIComponent(session), null, 'DELETE')
    } catch (e) {
      if (!['Enable Banking HTTP 404', 'Enable Banking HTTP 410'].includes(e.message)) throw e
    }
  }
  async function loadBanks(country) {
    if (typeof country !== 'string' || !/^[A-Z]{2}$/.test(country))
      throw new RequestError('Unknown country.', 400)
    const { aspsps } = await api('/aspsps?country=' + country + '&service=AIS&psu_type=personal')
    banks = [...banks.filter((b) => b.country !== country), ...aspsps]
    return aspsps
  }
  const enabled = (a) => !store.isExcluded?.(a.id) && !store.isClosed?.(a.id)
  // An account can be removed, disconnected or reconnected while its bank answers.
  const current = (link, a) => data.links.includes(link) && link.accounts.includes(a) && enabled(a)
  // Legacy links only retained the last error. Retry their active accounts once.
  for (const link of data.links) {
    if (link.error?.startsWith('Enable Banking HTTP 429') && !link.retryAt && link.attempt) {
      link.retryAt = link.attempt + 8 * hour
      link.strikes = 1
    }
  }
  const failed = (link) =>
    link.accounts.filter(
      (a) => enabled(a) && (link.failedIds ? link.failedIds.includes(a.id) : !!link.error),
    )
  // The limit of a bank for the background does not hold back a person who asks. A limit that
  // was reached despite a visit does, and so does a maintenance window.
  const paused = (link, visitor) => {
    const { pausedUntil } = timing(link)
    return visitor && link.background ? null : pausedUntil
  }
  // A bank is only asked while its consent is valid and no limit holds it back.
  function checkAccess(link, visitor) {
    if (!(Date.parse(link.until) > Date.now())) throw Error('consent expired')
    if (paused(link, visitor))
      throw Error(link.maintenance ? 'Enable Banking HTTP 503' : 'Enable Banking HTTP 429')
  }
  function pause(link, error, ids, visitor) {
    const maintenance = error.message === 'Enable Banking HTTP 503'
    // A visit during a pause cannot prolong it, unless the bank names a new time.
    let deadline = timing(link).pausedUntil
    if (!deadline || error.retryAfter) {
      link.strikes = (link.strikes || 0) + 1
      deadline = Math.max(
        retryDeadline(error, link.strikes),
        maintenance ? Date.now() + 15 * 60000 : 0,
      )
    }
    for (const other of data.links) {
      if (other === link || (link.name && link.name === other.name)) {
        other.retryAt = deadline
        other.maintenance = maintenance
        other.background = !visitor && error.providerCode === 'ASPSP_RATE_LIMIT_EXCEEDED'
        if (visitor && !maintenance) other.visitRefused = Date.now()
      }
    }
    link.failedIds = [...new Set([...failed(link).map((a) => a.id), ...ids])]
    link.error = maintenance ? 'Enable Banking HTTP 503' : 'Enable Banking HTTP 429'
  }
  // The requests of one run for one connection, on behalf of a visitor if there is one.
  function requests(link, visitor) {
    const session = {
      visitor,
      async get(path) {
        try {
          return await api(path, null, 'GET', session.visitor)
        } catch (e) {
          if (!session.visitor || !e.providerCode?.startsWith('PSU_HEADER_')) throw e
          // The bank wants other details than a browser sends. Go on as in the background.
          const result = await api(path)
          session.visitor = null
          link.visitRefused = Date.now()
          return result
        }
      },
    }
    return session
  }
  async function readDetails(session, a) {
    const path = '/accounts/' + encodeURIComponent(a.uid) + '/details'
    const { about, iban } = details(await session.get(path))
    Object.assign(a, { about: { ...a.about, ...about }, iban })
  }
  // Connections from before Piepen kept the IBAN ask for it once. This must not disturb a sync that
  // has everything else. If the bank refuses, there is none.
  async function askNumber(session, a) {
    try {
      await readDetails(session, a)
    } catch (e) {
      if (!limited(e) && !transient(classify(e))) a.iban = ''
    }
  }
  // Keep the last request open for validation so a malformed response produces just one event.
  async function measured({ a, mode, session }, stage, read) {
    let page = 0,
      metrics
    const request = async (path) => {
      if (metrics) recordAttempt(a, mode, stage, null, metrics)
      const start = performance.now()
      try {
        return await session.get(path)
      } finally {
        metrics = { durationMs: Math.round(performance.now() - start), at: Date.now() }
        if (session.visitor) metrics.visit = true
        if (stage === 'transactions') metrics.page = ++page
      }
    }
    try {
      const result = await read(request)
      recordAttempt(a, mode, stage, null, metrics)
      return result
    } catch (error) {
      recordAttempt(a, mode, stage, error, metrics)
      throw error
    }
  }
  async function liveBookings(job, old, today, range) {
    const { a } = job
    const fetchPages = (days) =>
      measured(job, 'transactions', (request) =>
        readTransactions(request, a, old, today, range, false, days),
      )
    try {
      return await fetchPages(0)
    } catch (e) {
      if (
        a.events[0].page !== 1 ||
        transactionStamp(old) ||
        a.shortAttempted ||
        e.message !== 'Enable Banking HTTP 422' ||
        e.providerCode ||
        !enabled(a)
      )
        throw e
      // Only the first live import may try a shorter window. Never truncate a continuation or backfill.
      a.shortAttempted = true
      const days = range === '90d' ? 30 : 90
      return { ...(await fetchPages(days)), shortDays: days }
    }
  }
  async function syncAccount(job, old, range, resume) {
    const { a, mode } = job
    const today = iso(new Date())
    let balance, bookings, error
    // Older versions only stored the last error. Skip a stage only with evidence of a partial import.
    const legacy =
      old.partial && old.partial === a.failure?.stage && Date.parse(old.updated) >= a.failure.at
        ? { [old.partial]: a.failure }
        : {}
    const failures = resume ? { ...(a.failures || legacy) } : {}
    const full = !Object.keys(failures).length
    const needed = (stage) =>
      full || (failures[stage] && (mode !== 'retry' || transient(failures[stage])))
    delete a.retryDue
    if (needed('balance')) {
      try {
        balance = await measured(job, 'balance', (request) => readBalance(request, a))
        delete failures.balance
      } catch (e) {
        error = e
        failures.balance = a.events[0]
      }
    }
    const blocked =
      error &&
      (limited(error) ||
        /^Enable Banking HTTP (401|403|410)$/.test(error.message) ||
        /SESSION|PSU_ACTION_REQUIRED/.test(error.providerCode))
    if (!blocked && enabled(a) && needed('transactions')) {
      try {
        bookings = await liveBookings(job, old, today, range)
        delete failures.transactions
      } catch (e) {
        error = e
        failures.transactions = a.events[0]
      }
    }
    // A blocked first step also defers the second step of a full import.
    a.failures = blocked && full ? {} : failures
    const outstanding = Object.values(failures)
    a.failure = outstanding.sort((x, y) => y.at - x.at)[0]
    if (
      !blocked &&
      !(error && limited(error)) &&
      outstanding.some(transient) &&
      (!a.lastRetry || Date.now() - a.lastRetry >= 24 * hour)
    )
      a.retryDue = Date.now() + 15 * 60000
    if (a.iban === undefined && !a.failure) await askNumber(job.session, a)
    const fresh = balance || bookings ? combine(a, old, balance, bookings) : null
    if (fresh && !a.failure) fresh.partial = null
    return { fresh, error }
  }
  async function fetchHistory(job, old, range) {
    const { a } = job
    const today = iso(new Date())
    const balance = await measured(job, 'balance', (request) => readBalance(request, a))
    const bookings = await measured(job, 'transactions', (request) =>
      readTransactions(request, a, old, today, range, true),
    )
    return combine(a, old, balance, bookings)
  }
  const limited = (e) =>
    e.message === 'Enable Banking HTTP 429' ||
    (e.message === 'Enable Banking HTTP 503' && e.retryAfter) ||
    e.providerCode === 'ASPSP_RATE_LIMIT_EXCEEDED'
  function retryPlan(link, a) {
    const due = link.retryAt || a.retryDue
    if (!due || due >= Date.parse(link.until) || (!link.retryAt && due >= nextRegular(link)))
      return {}
    const retryStages = Object.keys(a.failures || {}).filter(
      (stage) => link.retryAt || transient(a.failures[stage]),
    )
    return { retryDue: due, retryStages }
  }
  function timing(link) {
    const pausedUntil = link.retryAt > Date.now() ? link.retryAt : null
    const expired = Date.parse(link.until) <= Date.now()
    const active = link.accounts.some(enabled)
    const failedCount = failed(link).length
    const earliest = Math.min(nextRegular(link), ...failed(link).map((a) => a.retryDue ?? Infinity))
    const due = link.retryAt && failedCount ? link.retryAt : Math.max(earliest, link.retryAt || 0)
    return {
      pausedUntil,
      maintenance: !!(pausedUntil && link.maintenance),
      expired,
      failedCount,
      nextSync: active && !expired && due < Date.parse(link.until) ? due : null,
    }
  }
  // Whether the access has ended, ends soon or is good for a while.
  function consent(link) {
    const left = Date.parse(link.until) - Date.now()
    if (left <= 0 || link.accounts.some((a) => enabled(a) && sessionOver(a.failure))) return 'ended'
    return left <= consentNotice ? 'ending' : 'valid'
  }
  // Which accounts of a link this run fetches. A regular run takes all of them; between
  // regular runs only failed accounts are retried, and a scheduled retry only once it is due.
  function selectAccounts(link, { force, failedOnly, opening }) {
    const { expired, failedCount } = timing(link)
    if (opening) {
      const since = (time = 0) => Date.now() - time
      // What the bank refused in the background, it gives to a person right away.
      const refused = link.background && link.error
      if (
        consent(link) === 'ended' ||
        (!refused && since(link.attempt) < openingInterval) ||
        since(link.visitRefused) < refusalPeriod
      )
        return null
      const accounts = link.accounts.filter(enabled)
      return accounts.length ? { accounts } : null
    }
    const regularDue = nextRegular(link) <= Date.now()
    const scheduled = !force && !regularDue && !link.retryAt
    const retry = failedOnly || (!force && !regularDue)
    if (retry && (expired || !failedCount)) return null
    const accounts = scheduled
      ? failed(link).filter((a) => a.retryDue <= Date.now())
      : retry
        ? failed(link)
        : link.accounts.filter(enabled)
    return accounts.length ? { accounts, scheduled, retry } : null
  }
  // A link whose consent expired marks its accounts failed without asking the bank.
  function markExpired(accounts) {
    for (const a of accounts) {
      delete a.retryDue
      a.failure = recordAttempt(a, 'regular', 'consent', Error('consent expired'))
    }
    return { ids: accounts.map((a) => a.id) }
  }
  // Fetches the accounts one after another. A rate limit ends the run for this link.
  // Returns the ids that are still outstanding and the limit that stopped it.
  async function syncAccounts(link, { accounts, scheduled, retry }, run) {
    const { force, opening, range, counts } = run
    const mode = scheduled ? 'retry' : force ? 'manual' : opening ? 'opening' : 'regular'
    const session = requests(link, run.visitor)
    const ids = []
    for (const [index, a] of accounts.entries()) {
      if (!current(link, a)) {
        counts.total--
        continue
      }
      if (scheduled) a.lastRetry = Date.now()
      const old = previous(a)
      const { fresh, error } = await syncAccount({ a, mode, session }, old, range, !force && retry)
      if (!current(link, a)) {
        counts.total--
        continue
      }
      if (fresh) {
        const known = new Set(old.rows.map((r) => r.bankId))
        const added = fresh.rows.filter((r) => !known.has(r.bankId) && !bankNotice(r))
        counts.added += added.length
        // The first import brings the whole history. Marking all of it as new helps nobody.
        if (transactionStamp(old)) store.arrived?.(a.id, added)
        keep(fresh)
        if (fresh.partial) counts.partial++
      }
      if (!a.failure) counts.successful++
      else if (error && limited(error)) {
        const remaining = accounts.slice(index).filter((x) => current(link, x))
        counts.paused += Math.max(0, remaining.length - 1)
        counts.total -= accounts.length - index - 1
        return { ids: [...ids, ...remaining.map((x) => x.id)], limit: error }
      } else ids.push(a.id)
    }
    return { ids }
  }
  // The record of the link changes only once its result is there. A stop or a crash before
  // leaves it due, even if another bank was stored in the meantime.
  async function syncLink(link, run) {
    const selection = selectAccounts(link, run)
    if (!selection) return
    const { accounts, scheduled, retry } = selection
    const { counts, visitor } = run
    if (paused(link, visitor)) {
      counts.paused += accounts.length
      return
    }
    const { pausedUntil, expired } = timing(link)
    // Older links only record an error, no ids.
    const others = failed(link).filter((a) => !accounts.includes(a))
    const complete =
      !scheduled && (!retry || accounts.length === link.accounts.filter(enabled).length)
    counts.total += accounts.length
    progress.active.add(link)
    const { ids, limit } = expired
      ? markExpired(accounts)
      : await syncAccounts(link, selection, run)
    progress.active.delete(link)
    progress.done++
    if (complete) link.attempt = run.started
    link.failedIds = [...others.map((a) => a.id), ...ids]
    link.error = expired ? 'consent expired' : ''
    // After a visit the limit still holds back the background until the pause is over.
    if (!pausedUntil) {
      delete link.retryAt
      delete link.maintenance
      delete link.background
    }
    if (limit) pause(link, limit, ids, visitor)
    else if (!expired && !pausedUntil) link.strikes = 0
    await store.save()
  }
  // Banks are fetched at the same time, so a slow one does not hold up the others.
  // Connections to the same bank share its limits and follow one another.
  async function refresh(options) {
    const counts = { successful: 0, partial: 0, total: 0, paused: 0, added: 0 }
    const started = Date.now()
    const run = { ...options, range: getRange(), started, counts }
    const due = data.links.filter((link) => selectAccounts(link, run))
    const total = due.filter((link) => !paused(link, run.visitor)).length
    progress = { started, total, done: 0, active: new Set(), counts }
    const banks = Map.groupBy(due, (link) => link.name || link)
    const results = await Promise.allSettled(
      [...banks.values()].map(async (links) => {
        for (const link of links) {
          // On a stop the remaining connections stay due and follow after the restart.
          if (closing) return
          await syncLink(link, run)
        }
      }),
    )
    progress = null
    const { successful, total: accounts, ...rest } = counts
    // Partial, paused and new entries are only named if there are any.
    const result = {
      successful,
      total: accounts,
      ...Object.fromEntries(Object.entries(rest).filter(([, n]) => n)),
    }
    const broken = results.find((r) => r.status === 'rejected')
    // The check every minute mostly finds nothing to do and must not replace a real result.
    if (due.length || options.force) last = { started, ...result, ...(broken && { broken: true }) }
    if (broken) throw broken.reason
    return result
  }
  const status = () => ({
    progress: progress && {
      started: progress.started,
      total: progress.total,
      done: progress.done,
      added: progress.counts.added,
      active: [...progress.active].map((link) => link.id),
    },
    last,
  })
  // Opens a consent at the bank. The person continues on the returned page.
  async function authorize(name, country) {
    const find = () => banks.find((x) => x.name === name && x.country === country)
    // After a restart the list is empty, so it is loaded again before giving up.
    if (!find()) await loadBanks(country)
    const b = find()
    if (!b) throw new RequestError('This bank is no longer available. Please reload the list.', 400)
    const state = randomUUID(),
      nonce = randomUUID()
    const until = new Date(
      Date.now() + 1000 * (b.maximum_consent_validity || 86400) * 0.98,
    ).toISOString()
    const res = await api('/auth', {
      aspsp: { name, country },
      state,
      redirect_url: redirect,
      access: { valid_until: until },
      psu_type: 'personal',
      language: getLanguage(),
    })
    if (new URL(res.url).protocol !== 'https:') throw Error('Bank page not on HTTPS')
    consents.write([
      ...openConsents(),
      { state, nonce, name, country, until, exp: Date.now() + 900000 },
    ])
    return { url: res.url, nonce }
  }
  function connection(id) {
    const link = data.links.find((l) => l.id === id)
    if (!link) throw new RequestError('This bank connection no longer exists.', 404)
    return link
  }
  return {
    // The visitor stands for the person who asked. Without one the fetch counts as background.
    sync: (force = false, failedOnly = false, visitor = null) =>
      exclusive(() => refresh({ force, failedOnly, visitor })),
    // A new consent is fetched as soon as a running sync has ended.
    connected: (visitor = null) => exclusive(() => refresh({ visitor }), true),
    // When the app opens, everything older than two hours is refreshed. Only on behalf of a
    // visitor, because each fetch would otherwise use up the few the bank allows.
    async opened(visitor) {
      const run = { opening: true, visitor }
      const due = (link) => selectAccounts(link, run) && !paused(link, visitor)
      if (visitor && !busy && data.links.some(due)) await exclusive(() => refresh(run))
    },
    // Waits for a running sync, which may have started by itself.
    backfill: (id, range, visitor = null) =>
      exclusive(async () => {
        if (closing) throw Error('busy')
        if (!validBackfill(range)) throw Error('Invalid range')
        const link = data.links.find((l) => l.accounts.some((a) => a.id === id))
        if (!link) throw Error('not connected')
        const a = link.accounts.find((a) => a.id === id)
        if (!enabled(a)) throw Error('not connected')
        checkAccess(link, visitor)
        const old = cached(a)
        const baseline = previous(a)
        const job = { a, mode: 'history', session: requests(link, visitor) }
        let fresh
        try {
          fresh = await fetchHistory(job, baseline, range)
        } catch (e) {
          if (limited(e)) pause(link, e, [a.id], visitor)
          await store.save()
          throw e
        }
        if (!current(link, a)) throw Error('not connected')
        keep(fresh)
        try {
          await store.save()
        } catch (e) {
          if (old) keep(old)
          else data.accounts = data.accounts.filter((x) => x !== fresh)
          throw e
        }
        const earliest = fresh.rows.reduce((d, r) => (!d || r.date < d ? r.date : d), null)
        return { added: fresh.rows.length - baseline.rows.length, earliest, history: fresh.history }
      }, true),
    // What the bank says about an account. Older connections stored nothing or only the end of the
    // number, so the bank is asked once. Neither balance nor bookings are fetched, so this is fine
    // for an excluded account.
    async describe(id, visitor = null) {
      const link = data.links.find((l) => l.accounts.some((a) => a.id === id))
      if (!link) throw Error('not connected')
      const a = link.accounts.find((a) => a.id === id)
      if (!a.about || a.iban === undefined) {
        checkAccess(link, visitor)
        await readDetails(requests(link, visitor), a)
        await store.save()
      }
      return { about: a.about, iban: a.iban }
    },
    status,
    snapshot: () => ({
      ...status(),
      accounts: data.accounts,
      links: data.links.map((link) => {
        const { id, name, until, error, skipped, accounts } = link
        const failures = failed(link)
        const schedule = timing(link)
        return {
          ...schedule,
          id,
          name,
          until,
          consent: consent(link),
          background: !!(schedule.pausedUntil && link.background),
          error: failures.length ? error || 'Bank sync failed' : '',
          skipped,
          accounts: accounts.map((a) => ({
            id: a.id,
            name: a.name,
            about: a.about,
            iban: a.iban,
            failed: failures.includes(a),
            failure: failures.includes(a) && a.failure ? explain(a.failure) : undefined,
            diagnostics: (a.events || []).map(explain),
            ...(failures.includes(a) ? retryPlan(link, a) : {}),
            history: data.accounts.find((x) => x.id === a.id)?.history,
          })),
        }
      }),
    }),
    async list(country) {
      return (await loadBanks(country)).map((b) => b.name).sort()
    },
    start: authorize,
    // A new consent for the same accounts. finish() moves them over and ends the old one.
    async renew(id) {
      const { name, country } = connection(id)
      // Older connections did not store their country.
      return authorize(name, country || 'DE')
    },
    // What to remind of now. Each message comes once per consent and only during the day.
    async reminders() {
      const time = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Europe/Berlin',
        hour: '2-digit',
        minute: '2-digit',
      }).format(Date.now())
      if (time < '08:00' || time > '20:00') return []
      const alerts = new Set()
      for (const link of data.links) {
        const state = consent(link)
        if (state === 'valid' || state === link.reminded || !link.accounts.some(enabled)) continue
        link.reminded = state
        alerts.add(state === 'ended' ? 'consentEnded' : 'consentEnding')
      }
      if (alerts.size) await store.save()
      return [...alerts]
    },
    // Neither this nor disconnecting waits for a running sync, which can take minutes when a
    // bank does not answer. The sync drops what no longer belongs to the connection.
    async finish(state, nonce, code) {
      const p = openConsents().find((x) => x.state === state)
      if (!p || nonce !== p.nonce || !code) throw Error('Unknown or expired consent request')
      consents.write(openConsents().filter((x) => x.state !== state))
      const res = await api('/sessions', { code })
      const accounts = res.accounts
        .filter((a) => a.uid && (!a.currency || a.currency === 'EUR'))
        .map((a) => {
          const own = ibanHash(a.account_id?.iban)
          const id = digest(
            [p.country, p.name, a.identification_hash || own || a.uid, a.currency].join('|'),
          )
          const kind = a.cash_account_type === 'SVGS' ? 'Sparkonto' : 'Girokonto'
          return {
            id,
            uid: a.uid,
            own,
            name:
              (a.name || a.product || p.name) +
              ' · ' +
              (a.account_id?.iban?.slice(-4) || id.slice(0, 4)),
            kind,
            ...details(a),
          }
        })
      for (const link of data.links)
        link.accounts = link.accounts.filter((a) => !accounts.some((x) => x.id === a.id))
      const replaced = data.links.filter(
        (l) => !l.accounts.length && l.session && l.session !== res.session_id,
      )
      data.links = data.links.filter((l) => l.accounts.length)
      data.links.push({
        id: randomUUID(),
        session: res.session_id,
        name: p.name,
        country: p.country,
        accounts,
        until: res.access?.valid_until || p.until,
        skipped: res.accounts.length - accounts.length,
      })
      await store.save()
      // The new connection is already stored. A failed cleanup only leaves the old consent to expire.
      await Promise.all(
        replaced.map((l) =>
          revoke(l.session).catch((e) =>
            logError('Old bank consent could not be revoked', e, 'warn'),
          ),
        ),
      )
    },
    async disconnect(id) {
      const link = connection(id)
      await revoke(link.session)
      data.links = data.links.filter((l) => l !== link)
      data.accounts = data.accounts.filter((a) => !link.accounts.some((x) => x.id === a.id))
      await store.save()
    },
    // Before the server stops: resolves once the running action has stored its result.
    async close() {
      closing = true
      while (busy) await running.catch(() => {})
    },
  }
}
