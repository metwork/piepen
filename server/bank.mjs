// The bank connections as the rest of the server uses them. Only one fetch runs at a time, whether
// the clock or a person started it.
import { storedAccounts } from './bank-accounts.mjs'
import { validBackfill } from './bank-bookings.mjs'
import { bankConsents } from './bank-consents.mjs'
import { explain, limited } from './bank-diagnostics.mjs'
import { fetchHistory, openSession, readDetails } from './bank-fetch.mjs'
import { resumePauses, schedule } from './bank-schedule.mjs'
import { syncRuns } from './bank-sync.mjs'

export function banking(
  api,
  store,
  redirect,
  getRange = () => '1y',
  getInterval = () => '8h',
  getLanguage = () => 'en',
) {
  const { data } = store
  let busy = false,
    running = null,
    closing = false
  const stored = storedAccounts(store)
  const { enabled, current, cached, previous, keep } = stored
  const times = schedule(enabled, getInterval)
  const { failed, timing, paused, ensureReady, pause, consent, retryPlan, selectAccounts } = times
  const { refresh, status } = syncRuns(api, store, {
    stored,
    times,
    getRange,
    closing: () => closing,
  })
  resumePauses(data.links)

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
  function find(id) {
    const link = data.links.find((l) => l.accounts.some((a) => a.id === id))
    if (!link) throw Error('not connected')
    return { link, a: link.accounts.find((a) => a.id === id) }
  }
  async function backfill(id, range, visitor) {
    if (closing) throw Error('busy')
    if (!validBackfill(range)) throw Error('Invalid range')
    const { link, a } = find(id)
    if (!enabled(a)) throw Error('not connected')
    ensureReady(link, visitor)
    const old = cached(a)
    const baseline = previous(a)
    const job = { a, mode: 'history', session: openSession(api, link, visitor) }
    let fresh
    try {
      fresh = await fetchHistory(job, baseline, range)
    } catch (e) {
      if (limited(e)) pause(data.links, link, e, [a.id], visitor)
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
  }
  // What the app shows of a connection.
  function describeLink(link) {
    const { id, name, country = 'DE', until, error, skipped, accounts } = link
    const failures = failed(link)
    const state = timing(link)
    return {
      ...state,
      id,
      name,
      country,
      until,
      consent: consent(link),
      background: !!(state.pausedUntil && link.background),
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
        history: cached(a)?.history,
      })),
    }
  }
  return {
    ...bankConsents(api, store, redirect, getLanguage),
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
    backfill: (id, range, visitor = null) => exclusive(() => backfill(id, range, visitor), true),
    // What the bank says about an account. Older connections stored nothing or only the end of the
    // number, so the bank is asked once. Neither balance nor bookings are fetched, so this is fine
    // for an excluded account.
    async describe(id, visitor = null) {
      const { link, a } = find(id)
      if (!a.about || a.iban === undefined) {
        ensureReady(link, visitor)
        await readDetails(openSession(api, link, visitor), a)
        await store.save()
      }
      return { about: a.about, iban: a.iban }
    },
    status,
    snapshot: () => ({
      ...status(),
      accounts: data.accounts,
      links: data.links.map(describeLink),
    }),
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
    // Before the server stops: resolves once the running action has stored its result.
    async close() {
      closing = true
      while (busy) await running.catch(() => {})
    },
  }
}
