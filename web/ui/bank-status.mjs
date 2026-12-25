// How current the bank data is: the state of each connection, the line and the hint on the
// start page and the progress of a running sync.
import { openAccounts } from '../../shared/engine.mjs'
import { listed, locale, plural, t } from '../../shared/language.mjs'
import { $, btn, esc, icon } from './dom.mjs'
import { account, app } from './state.mjs'

const anHour = 3600000
const aDay = 24 * anHour

function moment(ms) {
  const at = new Date(ms),
    now = new Date()
  const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const days = Math.round((midnight(at) - midnight(now)) / aDay)
  const year = at.getFullYear() === now.getFullYear() ? undefined : 'numeric'
  return {
    days,
    day:
      { '-1': t('yesterday'), 0: t('today'), 1: t('tomorrow') }[days] ??
      at.toLocaleDateString(locale, { day: 'numeric', month: 'short', year }),
    time: at.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }),
  }
}
// "heute, 14:54" or "24. Dez., 06:54"
export function clock(ms) {
  const { day, time } = moment(ms)
  return day + ', ' + time
}
// Times ahead do not name today: "gegen 22:54" or "morgen gegen 06:54"
function around(ms) {
  const { days, day, time } = moment(ms)
  return days ? t('{day} around {time}', { day, time }) : t('around {time}', { time })
}
function consentEnd({ until }, countDays) {
  const { days, day } = moment(until)
  if (days < 2) return t('Consent ends {time}', { time: clock(until) })
  return countDays
    ? t('Consent ends in {days} days', { days })
    : t('Consent ends on {day}', { day })
}
// "A, B and C" or "A, B and 4 more"
export const enumerate = (names) =>
  listed(names.length > 3 ? [...names.slice(0, 2), t('{n} more', { n: names.length - 2 })] : names)

export const isExcluded = (a) => !!app.data.excludedBankIds?.includes(a.id)
// Neither excluded nor closed.
export const isFetched = (a) => !isExcluded(a) && !account(a.id)?.closed
// An account can have a name of its own before it is part of the finances and afterwards.
export const accountName = (a) => account(a.id)?.name || app.data.accountNames?.[a.id] || a.name
// A pause because of too many fetches in the background does not hold back a person.
export const isHeld = (link) => !!link.pausedUntil && !(link.background && app.attended)

// Why a fetch failed. The server knows the reason, the interface its translation.
export const failureText = ({ status, message }) =>
  (status ? 'HTTP ' + status + ' · ' : '') + t(message)

// When the data of an account was last complete. A partial fetch renews only one of the two.
function completeAt({ id }) {
  const a = account(id)
  const at = (stamp) => Date.parse(stamp === undefined ? a.updated : stamp)
  return a ? Math.min(at(a.balanceAt), at(a.transactionsAt)) : NaN
}

// Data is old after a day. If the server fetches only once a day, half a day more leaves time for
// the next fetch.
const oldAfter = () => Math.max(aDay, 1.5 * parseInt(app.syncInterval) * anHour)
const isFresh = (a) => Date.now() - completeAt(a) <= oldAfter()

// What a connection needs, if anything. States with a tone want attention.
export function bankState(link) {
  const accounts = link.accounts.filter(isFetched)
  const stamp = Math.min(...accounts.map(completeAt))
  const ended = link.expired || link.consent === 'ended'
  const renew = ended || link.consent === 'ending'
  const state = (kind, text, tone = '', symbol = '') => ({
    link,
    kind,
    text,
    tone,
    symbol,
    stamp,
    renew,
  })
  if (!accounts.length) return { ...state('inactive', t('No active accounts')), renew: false }
  if (ended)
    return state('ended', link.expired ? t('Consent expired') : t('Consent ended'), 'bad', 'alert')
  if (link.failedCount && link.pausedUntil) {
    const { days, time } = moment(link.pausedUntil)
    const values = {
      reason: link.maintenance ? t('Bank service not reachable') : t('Sync limit reached'),
      time: days ? clock(link.pausedUntil) : time,
    }
    const text = isHeld(link)
      ? t('{reason}, continues from {time}', values)
      : t('{reason}, continues automatically from {time}', values)
    return state('paused', text, 'bad', 'pause')
  }
  if (link.failedCount) {
    const failed = accounts.filter((a) => a.failed)
    const reason = failed.find((a) => a.failure)?.failure.message
    const text =
      esc(reason ? t(reason) : t('Sync failed.')) +
      (link.nextSync > Date.now()
        ? ' ' + t('Next try {time}.', { time: around(link.nextSync) })
        : '')
    return state(
      'failed',
      failed.length && failed.length < accounts.length
        ? t('{failed} of {all} accounts: {reason}', {
            failed: failed.length,
            all: accounts.length,
            reason: text,
          })
        : text,
      'bad',
      'alert',
    )
  }
  if (!Number.isFinite(stamp)) return state('new', t('Waiting for the first sync'))
  if (renew) return state('ending', consentEnd(link), 'warn', 'clock')
  if (Date.now() - stamp > oldAfter())
    return state('stale', t('No new data since {time}', { time: clock(stamp) }), 'warn', 'clock')
  return state('ok', t('As of {time}', { time: clock(stamp) }))
}
const activeStates = () => app.links.map(bankState).filter((s) => s.kind !== 'inactive')
const isCurrent = (s) => s.kind === 'ok' || s.kind === 'ending'
// "All accounts up to date" or "7 of 9 accounts up to date". One account can fail while the others of the
// same bank are current.
function currentAccounts(banks) {
  const accounts = banks.flatMap(({ link, kind }) =>
    link.accounts.filter(isFetched).map((a) => kind !== 'ended' && !a.failed && isFresh(a)),
  )
  const current = accounts.filter(Boolean).length
  if (accounts.length === 1) return current ? t('Account up to date') : t('Account not up to date')
  return current < accounts.length
    ? t('{n} of {all} accounts up to date', { n: current, all: accounts.length })
    : t('All accounts up to date')
}

// The oldest data among the current banks counts, so nothing is missing up to that time.
function lastUpdate(banks) {
  const stamps = (list) => list.map((s) => s.stamp).filter(Number.isFinite)
  const current = stamps(banks.filter(isCurrent))
  const time = current.length ? Math.min(...current) : Math.max(...stamps(banks))
  return Number.isFinite(time) ? clock(time) : ''
}

// The line below the title of the start page. It leads to the bank connections.
export function dataState() {
  const line = (symbol, content, state = '') =>
    btn(
      'showBanks',
      icon(symbol) + '<span>' + content + '</span>' + icon('right'),
      'dataState ' + state,
    )
  if (app.progress) return line('sync', progressLabel('span') + progressBar(), 'running')
  const banks = activeStates()
  if (!banks.length) return ''
  const time = lastUpdate(banks)
  const state = time
    ? currentAccounts(banks) + ' · ' + t('As of {time}', { time })
    : t('No bank data yet')
  if (banks.every(isCurrent)) return line('check', state)
  return line('alert', state + missingBanks(banks), 'behind')
}
// Names the banks that are not current and when the server tries again. It leaves out what the
// alert below the line explains already.
function missingBanks(banks) {
  const missing = banks.filter((s) => !isCurrent(s) && !needsAttention(s))
  if (!missing.length) return ''
  const names = [...new Set(missing.map((s) => s.link.name))]
  const next = Math.min(...missing.map((s) => s.link.nextSync || Infinity))
  const retry = Number.isFinite(next) ? ', ' + t('next try {time}', { time: soon(next) }) : ''
  const text =
    names.length === 1
      ? t('{bank} is missing', { bank: names[0] })
      : t('{banks} are missing', { banks: enumerate(names) })
  return '<small>' + esc(text) + retry + '</small>'
}
const soon = (ms) => (ms > Date.now() ? around(ms) : t('shortly'))

// A bank needs a person for its consent. Any other failure counts once the data is old.
const needsAttention = ({ kind, stamp, renew }) =>
  renew || (['paused', 'failed'].includes(kind) && !(Date.now() - stamp < oldAfter()))
export function bankAlert() {
  const issues = activeStates().filter(needsAttention)
  if (!issues.length) return ''
  const single = issues.length === 1 ? issues[0] : null
  return (
    '<div class="bankAlert">' +
    icon(issues.every((s) => s.kind === 'ending') ? 'clock' : 'alert') +
    '<div><b>' +
    (single ? esc(single.link.name) : commonIssue(issues)) +
    '</b><span>' +
    (single ? issueText(single) : esc(enumerate(issues.map((s) => s.link.name)))) +
    '</span></div>' +
    (single?.renew ? btn('renew-' + single.link.id, t('Renew')) : btn('showBanks', t('View'))) +
    '</div>'
  )
}
// Sums and forecasts leave out an account without a balance.
export function missingBalance() {
  const names = openAccounts(app.data)
    .filter((a) => a.balanceAt === null)
    .map((a) => a.name)
  if (!names.length) return ''
  return (
    '<div class="bankAlert">' +
    icon('alert') +
    '<div><b>' +
    t('Balance missing') +
    '</b><span>' +
    esc(enumerate(names)) +
    ' · ' +
    t('Totals and forecasts are incomplete.') +
    '</span></div></div>'
  )
}
function issueText({ link, kind, text, stamp, renew }) {
  if (kind === 'ended') return text
  if (renew) return consentEnd(link, true)
  return Number.isFinite(stamp)
    ? t('No new data since {time}', { time: clock(stamp) })
    : t('No data received yet')
}
function commonIssue(issues) {
  const n = issues.length
  if (issues.every((s) => s.kind === 'ended')) return t('{n} consents have ended', { n })
  if (issues.every((s) => s.kind === 'ending')) return t('{n} consents end soon', { n })
  if (issues.every((s) => s.renew)) return t('Renew {n} consents', { n })
  return issues.some((s) => s.renew)
    ? t('Check {n} banks', { n })
    : t('{n} banks without new data', { n })
}

const bankNames = (ids) => ids.map((id) => app.links.find((l) => l.id === id)?.name).filter(Boolean)
function progressText() {
  const { total, done, active } = app.progress
  if (!total) return t('Starting sync…')
  if (total > 1) return t('{done} of {total} banks done', { done, total })
  return t('Fetching {bank}…', { bank: bankNames(active)[0] || t('Bank') })
}
const progressLabel = (tag) =>
  '<' + tag + ' class="syncLabel">' + esc(progressText()) + '</' + tag + '>'
const progressShare = ({ total, done }) => (total ? Math.round((100 * done) / total) : 0) + '%'
const progressBar = () =>
  '<span class="gauge syncBar"><i style="width:' + progressShare(app.progress) + '"></i></span>'
function progressRows() {
  const { done, added, active } = app.progress
  const row = (symbol, content, state = '') =>
    '<li class="' + state + '">' + icon(symbol) + content + '</li>'
  const bold = (text) => '<b>' + text + '</b>'
  const names = bankNames(active)
  return (
    (done
      ? row(
          'check',
          bold(plural(done, '{n} bank', '{n} banks')) +
            ' · ' +
            (added
              ? plural(added, '{n} new transaction', '{n} new transactions')
              : t('nothing new')),
        )
      : '') +
    (names.length > 2
      ? row('sync', t('Fetching {banks}…', { banks: bold(esc(enumerate(names))) }), 'running')
      : names
          .map((name) => row('sync', t('Fetching {bank}…', { bank: bold(esc(name)) }), 'running'))
          .join(''))
  )
}

// The head of the bank connections: how many accounts are current and when the next fetch follows.
export function bankOverview() {
  const box = (content) => '<div class="bankOverview">' + content + '</div>'
  if (app.progress)
    return box(
      progressLabel('strong') + progressBar() + '<ul class="syncRows">' + progressRows() + '</ul>',
    )
  const banks = activeStates()
  if (!banks.length) return ''
  const next = Math.min(...banks.map((s) => s.link.nextSync || Infinity))
  const time = lastUpdate(banks)
  return box(
    '<strong>' +
      currentAccounts(banks) +
      '</strong>' +
      (time ? '<span>' + t('Last sync {time}', { time }) + '</span>' : '') +
      (Number.isFinite(next)
        ? '<span>' + t('Next sync {time}', { time: soon(next) }) + '</span>'
        : ''),
  )
}

// What a finished sync has to say: how many accounts are current now and what it brought.
export function syncResult({ successful, total, partial, paused, added, broken }, failedOnly) {
  if (broken) return t('The bank data could not be saved.')
  if (!total && !paused)
    return failedOnly ? t('No failed syncs left.') : t('No active accounts to sync.')
  return (
    currentAccounts(activeStates()) +
    ' · ' +
    (added
      ? plural(added, '{n} new transaction', '{n} new transactions')
      : successful || partial
        ? t('no new transactions')
        : total
          ? t('sync failed')
          : t('sync paused'))
  )
}

export const syncLabel = () => (app.progress ? t('Syncing…') : t('Sync'))
// Shows that a sync has started, moved on or ended without rendering the page again.
export function showProgress() {
  if (app.progress && $('.syncBar')) {
    $('.syncBar i').style.width = progressShare(app.progress)
    $('.syncLabel').textContent = progressText()
    if ($('.syncRows')) $('.syncRows').innerHTML = progressRows()
  } else
    for (const [selector, content] of [
      ['.dataState', dataState],
      ['.bankOverview', bankOverview],
    ])
      if ($(selector)) $(selector).outerHTML = content()
  for (const button of document.querySelectorAll('[data-act=sync], [data-act=retryFailed]'))
    button.disabled = !!app.progress
  if ($('[data-act=sync]')) $('[data-act=sync]').innerHTML = icon('sync') + syncLabel()
}
