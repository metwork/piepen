// When a bank connection is fetched: its regular rhythm, the retry after a failure, the pause that a
// bank asks for and the end of its consent.
import { sessionOver, transient } from './bank-diagnostics.mjs'

const minute = 60000
const hour = 60 * minute
// Opening the app refreshes data older than this. A bank that did not accept a visit is left
// out for a week.
const openingInterval = 2 * hour
const refusalPeriod = 7 * 24 * hour
// A consent has to be renewed by hand. This is how long before its end the reminders start.
const consentNotice = 14 * 24 * hour

const since = (time = 0) => Date.now() - time
function retryDeadline(error, strikes) {
  const now = Date.now()
  const value = error.retryAfter?.trim()
  const deadline = value && /^\d+$/.test(value) ? now + Number(value) * 1000 : Date.parse(value)
  if (Number.isFinite(deadline) && deadline >= now && deadline <= 8640000000000000)
    return Math.max(now + minute, deadline)
  return now + Math.min(24, 8 * 2 ** (strikes - 1)) * hour
}
// What usually passes soon gets one extra attempt per day.
export function planRetry(a) {
  const passing = Object.values(a.failures).some(transient)
  if (passing && (!a.lastRetry || since(a.lastRetry) >= 24 * hour))
    a.retryDue = Date.now() + 15 * minute
}
// Links of older versions only kept the last error. Their pause ends eight hours after it.
export function resumePauses(links) {
  for (const link of links)
    if (link.error?.startsWith('Enable Banking HTTP 429') && !link.retryAt && link.attempt) {
      link.retryAt = link.attempt + 8 * hour
      link.strikes = 1
    }
}

// "enabled" tells whether an account is fetched at all, "getInterval" how often the server fetches
// on its own. Both can change at any time.
export function schedule(enabled, getInterval) {
  const nextRegular = (link) => (link.attempt || 0) + parseInt(getInterval()) * hour
  const failed = (link) =>
    link.accounts.filter(
      (a) => enabled(a) && (link.failedIds ? link.failedIds.includes(a.id) : !!link.error),
    )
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
  // The limit of a bank for the background does not hold back a person who asks. A limit that
  // was reached despite a visit does, and so does a maintenance window.
  const paused = (link, visitor) => {
    const { pausedUntil } = timing(link)
    return visitor && link.background ? null : pausedUntil
  }
  // A bank is only asked while its consent is valid and no limit holds it back.
  function ensureReady(link, visitor) {
    if (!(Date.parse(link.until) > Date.now())) throw Error('consent expired')
    if (paused(link, visitor))
      throw Error(link.maintenance ? 'Enable Banking HTTP 503' : 'Enable Banking HTTP 429')
  }
  // Holds back all connections to the bank of this link, because they share its limits.
  function pause(links, link, error, ids, visitor) {
    const maintenance = error.message === 'Enable Banking HTTP 503'
    // A visit during a pause cannot prolong it, unless the bank names a new time.
    let deadline = timing(link).pausedUntil
    if (!deadline || error.retryAfter) {
      link.strikes = (link.strikes || 0) + 1
      deadline = Math.max(
        retryDeadline(error, link.strikes),
        maintenance ? Date.now() + 15 * minute : 0,
      )
    }
    for (const other of links) {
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
  // Whether the access has ended, ends soon or is good for a while.
  function consent(link) {
    const left = Date.parse(link.until) - Date.now()
    if (left <= 0 || link.accounts.some((a) => enabled(a) && sessionOver(a.failure))) return 'ended'
    return left <= consentNotice ? 'ending' : 'valid'
  }
  // When an account that failed is fetched again and which part of it.
  function retryPlan(link, a) {
    const due = link.retryAt || a.retryDue
    if (!due || due >= Date.parse(link.until) || (!link.retryAt && due >= nextRegular(link)))
      return {}
    const retryStages = Object.keys(a.failures || {}).filter(
      (stage) => link.retryAt || transient(a.failures[stage]),
    )
    return { retryDue: due, retryStages }
  }
  // The accounts that an opening of the app refreshes.
  function openingSelection(link) {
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
  // Which accounts of a link this run fetches. A regular run takes all of them; between
  // regular runs only failed accounts are retried, and a scheduled retry only once it is due.
  function selectAccounts(link, { force, failedOnly, opening }) {
    if (opening) return openingSelection(link)
    const { expired, failedCount } = timing(link)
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
  return {
    failed,
    timing,
    paused,
    ensureReady,
    pause,
    consent,
    retryPlan,
    selectAccounts,
  }
}
