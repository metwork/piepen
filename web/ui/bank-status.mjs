// How current the bank data is: the state of each connection, the line and the hint on the
// start page and the progress of a running sync.
import { openAccounts } from '../../shared/engine.mjs'
import { $, btn, esc, icon } from './dom.mjs'
import { plural } from './figures.mjs'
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
      { '-1': 'gestern', 0: 'heute', 1: 'morgen' }[days] ??
      at.toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year }),
    time: at.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }),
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
  return (days ? day + ' ' : '') + 'gegen ' + time
}
const from = (ms) => 'ab ' + (moment(ms).days ? clock(ms) : moment(ms).time)
function consentEnd({ until }, countDays) {
  const { days, day } = moment(until)
  if (days < 2) return 'Freigabe endet ' + clock(until)
  return 'Freigabe endet ' + (countDays ? 'in ' + days + ' Tagen' : 'am ' + day)
}
// "A, B und C" or "A, B und 4 weitere"
export function enumerate(names) {
  const parts = names.length > 3 ? [...names.slice(0, 2), names.length - 2 + ' weitere'] : names
  return parts.length > 1 ? parts.slice(0, -1).join(', ') + ' und ' + parts.at(-1) : parts.join('')
}

export const isExcluded = (a) => !!app.data.excludedBankIds?.includes(a.id)
// Neither excluded nor closed.
export const isFetched = (a) => !isExcluded(a) && !account(a.id)?.closed
// An account can have a name of its own before it is part of the finances and afterwards.
export const accountName = (a) => account(a.id)?.name || app.data.accountNames?.[a.id] || a.name
// A pause because of too many fetches in the background does not hold back a person.
export const isHeld = (link) => !!link.pausedUntil && !(link.background && app.attended)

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
  if (!accounts.length) return { ...state('inactive', 'Keine aktiven Konten'), renew: false }
  if (ended)
    return state('ended', link.expired ? 'Freigabe abgelaufen' : 'Freigabe beendet', 'bad', 'alert')
  if (link.failedCount && link.pausedUntil)
    return state(
      'paused',
      (link.maintenance ? 'Bankdienst nicht erreichbar' : 'Abruflimit erreicht') +
        (isHeld(link) ? ', weiter ' : ', automatisch weiter ') +
        from(link.pausedUntil),
      'bad',
      'pause',
    )
  if (link.failedCount) {
    const failed = accounts.filter((a) => a.failed)
    const reason = failed.find((a) => a.failure)?.failure.message.replace(/^HTTP \d+ · /, '')
    return state(
      'failed',
      (failed.length && failed.length < accounts.length
        ? failed.length + ' von ' + accounts.length + ' Konten: '
        : '') +
        esc(reason || 'Abruf fehlgeschlagen.') +
        (link.nextSync > Date.now() ? ' Nächster Versuch ' + around(link.nextSync) + '.' : ''),
      'bad',
      'alert',
    )
  }
  if (!Number.isFinite(stamp)) return state('new', 'Erster Abruf steht aus')
  if (renew) return state('ending', consentEnd(link), 'warn', 'clock')
  if (Date.now() - stamp > oldAfter())
    return state('stale', 'Keine neuen Daten seit ' + clock(stamp), 'warn', 'clock')
  return state('ok', 'Stand ' + clock(stamp))
}
const activeStates = () => app.links.map(bankState).filter((s) => s.kind !== 'inactive')
const isCurrent = (s) => s.kind === 'ok' || s.kind === 'ending'
// "Alle Konten aktuell" or "7 von 9 Konten aktuell". One account can fail while the others of the
// same bank are current.
function currentAccounts(banks) {
  const accounts = banks.flatMap(({ link, kind }) =>
    link.accounts.filter(isFetched).map((a) => kind !== 'ended' && !a.failed && isFresh(a)),
  )
  const current = accounts.filter(Boolean).length
  if (accounts.length === 1) return current ? 'Konto aktuell' : 'Konto nicht aktuell'
  return (
    (current < accounts.length ? current + ' von ' + accounts.length : 'Alle') + ' Konten aktuell'
  )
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
  const state = time ? currentAccounts(banks) + ' · Stand ' + time : 'Noch keine Bankdaten'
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
  const retry = Number.isFinite(next)
    ? ', nächster Versuch ' + (next > Date.now() ? around(next) : 'in Kürze')
    : ''
  return (
    '<small>' +
    esc(enumerate(names)) +
    (names.length === 1 ? ' fehlt' : ' fehlen') +
    retry +
    '</small>'
  )
}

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
    (single ? esc(single.link.name) : issues.length + ' ' + commonIssue(issues)) +
    '</b><span>' +
    (single ? issueText(single) : esc(enumerate(issues.map((s) => s.link.name)))) +
    '</span></div>' +
    (single?.renew ? btn('renew-' + single.link.id, 'Erneuern') : btn('showBanks', 'Ansehen')) +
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
    '<div><b>Kontostand fehlt</b><span>' +
    esc(enumerate(names)) +
    ' · Summen und Prognosen sind unvollständig.</span></div></div>'
  )
}
function issueText({ link, kind, text, stamp, renew }) {
  if (kind === 'ended') return text
  if (renew) return consentEnd(link, true)
  return Number.isFinite(stamp)
    ? 'Keine neuen Daten seit ' + clock(stamp)
    : 'Noch keine Daten erhalten'
}
function commonIssue(issues) {
  if (issues.every((s) => s.kind === 'ended')) return 'Freigaben sind beendet'
  if (issues.every((s) => s.kind === 'ending')) return 'Freigaben enden bald'
  if (issues.every((s) => s.renew)) return 'Freigaben erneuern'
  return issues.some((s) => s.renew) ? 'Banken prüfen' : 'Banken ohne neue Daten'
}

const bankNames = (ids) => ids.map((id) => app.links.find((l) => l.id === id)?.name).filter(Boolean)
function progressText() {
  const { total, done, active } = app.progress
  if (!total) return 'Abruf startet …'
  if (total > 1) return done + ' von ' + total + ' Banken fertig'
  return (bankNames(active)[0] || 'Bank') + ' wird abgerufen …'
}
const progressLabel = (tag) =>
  '<' + tag + ' class="syncLabel">' + esc(progressText()) + '</' + tag + '>'
const progressShare = ({ total, done }) => (total ? Math.round((100 * done) / total) : 0) + '%'
const progressBar = () =>
  '<span class="gauge syncBar"><i style="width:' + progressShare(app.progress) + '"></i></span>'
function progressRows() {
  const { done, added, active } = app.progress
  const row = (symbol, title, note, state = '') =>
    '<li class="' + state + '">' + icon(symbol) + '<b>' + title + '</b>' + note + '</li>'
  const names = bankNames(active)
  return (
    (done
      ? row(
          'check',
          plural(done, 'Bank', 'Banken'),
          ' · ' + (added ? plural(added, 'neue Buchung', 'neue Buchungen') : 'nichts Neues'),
        )
      : '') +
    (names.length > 2
      ? row('sync', esc(enumerate(names)), ' werden abgerufen …', 'running')
      : names.map((name) => row('sync', esc(name), ' wird abgerufen …', 'running')).join(''))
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
      (time ? '<span>Zuletzt ' + time + '</span>' : '') +
      (Number.isFinite(next)
        ? '<span>Nächster Abruf ' + (next > Date.now() ? around(next) : 'in Kürze') + '</span>'
        : ''),
  )
}

// What a finished sync has to say: how many accounts are current now and what it brought.
export function syncResult({ successful, total, partial, paused, added, broken }, failedOnly) {
  if (broken) return 'Die Bankdaten konnten nicht gespeichert werden.'
  if (!total && !paused)
    return failedOnly
      ? 'Keine fehlgeschlagenen Abrufe offen.'
      : 'Keine aktiven Konten zum Synchronisieren.'
  return (
    currentAccounts(activeStates()) +
    ' · ' +
    (added
      ? plural(added, 'neue Buchung', 'neue Buchungen')
      : successful || partial
        ? 'keine neuen Buchungen'
        : total
          ? 'Abruf fehlgeschlagen'
          : 'Abruf pausiert')
  )
}

export const syncLabel = () => (app.progress ? 'Synchronisiere …' : 'Synchronisieren')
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
