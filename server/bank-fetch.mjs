// Fetches one account. A job names the account "a", the "mode" that says why it is fetched, the
// session that asks its bank, and "wanted", which tells whether anybody still wants the account.
import { iso } from '../shared/engine.mjs'
import { details } from './bank-accounts.mjs'
import { combine, readBalance, readTransactions, transactionStamp } from './bank-bookings.mjs'
import { classify, limited, recordAttempt, transient } from './bank-diagnostics.mjs'
import { planRetry } from './bank-schedule.mjs'

// The requests of one run for one connection, on behalf of a visitor if there is one.
export function openSession(api, link, visitor) {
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

export async function readDetails(session, a) {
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

// Records every request of a stage. The last one is kept open until its answer was read, so a
// malformed response produces just one event.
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
const fetchBalance = (job) => measured(job, 'balance', (request) => readBalance(request, job.a))
const fetchBookings = (job, old, options) =>
  measured(job, 'transactions', (request) => readTransactions(request, job.a, old, options))

async function liveBookings(job, old, today, range) {
  const { a, wanted } = job
  try {
    return await fetchBookings(job, old, { today, range })
  } catch (e) {
    if (
      a.events[0].page !== 1 ||
      transactionStamp(old) ||
      a.shortAttempted ||
      e.message !== 'Enable Banking HTTP 422' ||
      e.providerCode ||
      !wanted()
    )
      throw e
    // Only the first live import may try a shorter window. Never truncate a continuation or backfill.
    a.shortAttempted = true
    const shortDays = range === '90d' ? 30 : 90
    return { ...(await fetchBookings(job, old, { today, range, shortDays })), shortDays }
  }
}

// Fetches the balance and the bookings. To resume means to fetch only what failed before. Returns
// the account with what came in, if anything did, and the last error.
export async function syncAccount(job, old, range, resume) {
  const { a, mode, wanted } = job
  const today = iso(new Date())
  let error
  // Older versions only stored the last error. Skip a stage only with evidence of a partial import.
  const legacy =
    old.partial && old.partial === a.failure?.stage && Date.parse(old.updated) >= a.failure.at
      ? { [old.partial]: a.failure }
      : {}
  const failures = resume ? { ...(a.failures || legacy) } : {}
  const full = !Object.keys(failures).length
  const needed = (stage) =>
    full || (failures[stage] && (mode !== 'retry' || transient(failures[stage])))
  async function attempt(stage, run) {
    if (!needed(stage)) return
    try {
      const result = await run()
      delete failures[stage]
      return result
    } catch (e) {
      error = e
      failures[stage] = a.events[0]
    }
  }
  delete a.retryDue
  const balance = await attempt('balance', () => fetchBalance(job))
  const blocked =
    error &&
    (limited(error) ||
      /^Enable Banking HTTP (401|403|410)$/.test(error.message) ||
      /SESSION|PSU_ACTION_REQUIRED/.test(error.providerCode))
  const bookings =
    blocked || !wanted()
      ? undefined
      : await attempt('transactions', () => liveBookings(job, old, today, range))
  // A blocked first step also defers the second step of a full import.
  a.failures = blocked && full ? {} : failures
  a.failure = Object.values(failures).sort((x, y) => y.at - x.at)[0]
  if (!blocked && !(error && limited(error))) planRetry(a)
  if (a.iban === undefined && !a.failure) await askNumber(job.session, a)
  const fresh = balance || bookings ? combine(a, old, balance, bookings) : null
  if (fresh && !a.failure) fresh.partial = null
  return { fresh, error }
}

// Fetches older bookings once, without the reservations.
export async function fetchHistory(job, old, range) {
  const today = iso(new Date())
  const balance = await fetchBalance(job)
  const bookings = await fetchBookings(job, old, { today, range, historical: true })
  return combine(job.a, old, balance, bookings)
}
