// A run through the bank connections: what is due is fetched, counted and stored.
import { transactionStamp } from './bank-bookings.mjs'
import { limited, recordAttempt } from './bank-diagnostics.mjs'
import { openSession, syncAccount } from './bank-fetch.mjs'

// A link whose consent expired marks its accounts failed without asking the bank.
function markExpired(accounts) {
  for (const a of accounts) {
    delete a.retryDue
    a.failure = recordAttempt(a, 'regular', 'consent', Error('consent expired'))
  }
  return { ids: accounts.map((a) => a.id) }
}

// "stored" are the accounts of storedAccounts, "times" is the schedule. "getRange" tells how far back
// a first import goes and "closing" whether the server is about to stop.
export function syncRuns(api, store, { stored, times, getRange, closing }) {
  const { enabled, current, previous, keep } = stored
  const { failed, timing, paused, pause, selectAccounts } = times
  let progress = null, // What the running sync has done so far
    last = null // and the result of the previous one

  // Fetches the accounts one after another. A rate limit ends the run for this link.
  // Returns the ids that are still outstanding and the limit that stopped it.
  async function syncAccounts(link, { accounts, scheduled, retry }, run) {
    const { force, opening, range, counts } = run
    const mode = scheduled ? 'retry' : force ? 'manual' : opening ? 'opening' : 'regular'
    const session = openSession(api, link, run.visitor)
    const ids = []
    for (const [index, a] of accounts.entries()) {
      if (!current(link, a)) {
        counts.total--
        continue
      }
      if (scheduled) a.lastRetry = Date.now()
      // Older connections did not pass it on to their accounts or did not know it themselves.
      a.country ??= link.country || 'DE'
      const old = previous(a)
      const job = { a, mode, session, wanted: () => enabled(a) }
      const { fresh, error } = await syncAccount(job, old, range, !force && retry)
      if (!current(link, a)) {
        counts.total--
        continue
      }
      if (fresh) {
        const known = new Set(old.rows.map((r) => r.bankId))
        // A notice of the bank without an amount is no news.
        const added = fresh.rows.filter((r) => !known.has(r.bankId) && r.amount)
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
    if (limit) pause(store.data.links, link, limit, ids, visitor)
    else if (!expired && !pausedUntil) link.strikes = 0
    await store.save()
  }

  // Banks are fetched at the same time, so a slow one does not hold up the others.
  // Connections to the same bank share its limits and follow one another.
  async function refresh(options) {
    const counts = { successful: 0, partial: 0, total: 0, paused: 0, added: 0 }
    const started = Date.now()
    const run = { ...options, range: getRange(), started, counts }
    const due = store.data.links.filter((link) => selectAccounts(link, run))
    const total = due.filter((link) => !paused(link, run.visitor)).length
    progress = { started, total, done: 0, active: new Set(), counts }
    const banks = Map.groupBy(due, (link) => link.name || link)
    const results = await Promise.allSettled(
      [...banks.values()].map(async (links) => {
        for (const link of links) {
          // On a stop the remaining connections stay due and follow after the restart.
          if (closing()) return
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
  return { refresh, status }
}
