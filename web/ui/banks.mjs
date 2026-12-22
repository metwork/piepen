// The bank connections: syncing, their list on the accounts page and their dialogs.
import { day, historyRanges } from '../../shared/engine.mjs'
import { bankBadge } from './bank-icons.mjs'
import {
  bankOverview,
  bankState,
  isExcluded,
  isHeld,
  outdated,
  showProgress,
  syncLabel,
} from './bank-status.mjs'
import { $, backToSettings, btn, date, esc, field, icon, modal, notice, pick } from './dom.mjs'
import { fold, plural } from './figures.mjs'
import { account, app } from './state.mjs'
import { api, follow, loadBank } from './sync.mjs'

export function syncAction() {
  if (!app.bankReady) return ''
  if (!app.links.length)
    return app.page === 'accounts' ? '' : btn('connect', 'Bank verbinden', 'primary')
  return (
    '<button type="button" class="primary" data-act="sync"' +
    (app.progress ? ' disabled' : '') +
    '>' +
    icon('sync') +
    syncLabel() +
    '</button>'
  )
}

export async function synchronize(failedOnly = false) {
  if (app.progress || app.saving) return
  app.progress = { total: 0, done: 0, added: 0, active: [] }
  showProgress()
  try {
    const status = await api('sync', { failedOnly })
    // A one-time import occupies the banks as well, but reports no progress.
    if (!status.progress) return notice('Ein Bankabruf läuft bereits.')
    const result = await follow(status)
    if (result) notice(outcome(result, failedOnly))
  } catch (e) {
    notice(e.message)
  } finally {
    app.progress = null
    showProgress()
  }
}
function outcome({ successful, total, partial, paused, added, broken }, failedOnly) {
  if (broken) return 'Die Bankdaten konnten nicht gespeichert werden.'
  if (!total && !paused)
    return failedOnly
      ? 'Keine fehlgeschlagenen Abrufe offen.'
      : 'Keine aktiven Konten zum Synchronisieren.'
  const behind = outdated()
  return (
    (added
      ? plural(added, 'neue Buchung', 'neue Buchungen')
      : successful || partial
        ? 'Keine neuen Buchungen'
        : total
          ? 'Abruf fehlgeschlagen'
          : 'Alle Banken pausieren') +
    (behind ? ' · ' + plural(behind, 'Bank', 'Banken') + ' nicht aktuell' : '')
  )
}

// How old the data of an account is. The two parts can differ after a partial fetch.
export function dataStand(a, time) {
  if (!a?.updated) return 'Noch kein erfolgreicher Abruf'
  if (
    !a.partial &&
    (!a.balanceAt || !a.transactionsAt || time(a.balanceAt) === time(a.transactionsAt))
  )
    return 'Letzter erfolgreicher Abruf · ' + time(a.updated)
  return (
    (a.partial ? 'Teilweise synchronisiert<br>' : '') +
    'Saldo · ' +
    (a.balanceAt ? time(a.balanceAt) : 'noch nicht abgerufen') +
    '<br>Buchungen · ' +
    (a.transactionsAt ? time(a.transactionsAt) : 'noch nicht abgerufen')
  )
}
function bankDiagnostics(accounts, time) {
  const modes = {
    regular: 'Automatisch',
    manual: 'Manuell',
    retry: 'Wiederholung',
    history: 'Historie',
    opening: 'Beim Öffnen',
  }
  const stages = {
    balance: 'Saldo',
    transactions: 'Buchungen',
    consent: 'Freigabe',
    complete: 'Abgeschlossen',
  }
  const duration = (ms) =>
    ms < 1000
      ? ms + ' ms'
      : (ms / 1000).toLocaleString('de-DE', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }) + ' s'
  const entries = accounts
    .flatMap((a, index) => (a.diagnostics || []).map((event) => ({ ...event, number: index + 1 })))
    .sort((a, b) => b.at - a.at)
  if (!entries.length) return ''
  return (
    '<details class="bankDiagnostics"><summary>Diagnoseprotokoll' +
    icon('down') +
    '</summary><small>Bis zu 12 Abrufe pro Konto. Die Nummern entsprechen der Reihenfolge oben.</small><ol>' +
    entries
      .map(
        (e) =>
          '<li><small>' +
          time(e.at) +
          ' · Konto ' +
          e.number +
          ' · ' +
          modes[e.mode] +
          (e.visit ? ' mit IP-Adresse' : '') +
          (Number.isFinite(e.durationMs) ? ' · ' + duration(e.durationMs) : '') +
          '</small>' +
          stages[e.stage] +
          (e.page > 1 ? ' (Seite ' + e.page + ')' : '') +
          ' · ' +
          esc(e.message) +
          (e.code ? '<small>' + esc(e.code) + '</small>' : '') +
          '</li>',
      )
      .join('') +
    '</ol></details>'
  )
}

function bankDetails(link, renewable) {
  const time = (ms) =>
    new Date(ms).toLocaleString('de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: new Date(ms).getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }) + ' Uhr'
  const stages = { balance: 'Saldo', transactions: 'Buchungen', consent: 'Freigabe' }
  const accounts = link.accounts.filter((a) => !isExcluded(a))
  const status = (a) => {
    const imported = account(a.id)
    return (
      '<div class="bankAccountStatus"><b>' +
      esc(imported?.name || a.name) +
      '</b><small>' +
      dataStand(imported, time) +
      '</small>' +
      (a.failure
        ? '<p>' + stages[a.failure.stage] + ' · ' + esc(a.failure.message) + '</p>'
        : a.failed
          ? '<p>Abruf ausstehend</p>'
          : '') +
      (a.retryDue
        ? '<small>Automatischer Neuversuch · ' +
          time(a.retryDue) +
          (a.retryStages?.length
            ? ' · ' + a.retryStages.map((stage) => stages[stage]).join(' und ')
            : '') +
          '</small>'
        : '') +
      (!imported ? btn('excludeBank-' + esc(a.id), 'Vom Abruf ausschließen', 'link') : '') +
      '</div>'
    )
  }
  return (
    accounts.map(status).join('') +
    bankDiagnostics(accounts, time) +
    '<small>' +
    (accounts.length && link.nextSync ? 'Nächster Abruf · ' + time(link.nextSync) + '<br>' : '') +
    'Freigabe bis ' +
    date(link.until.slice(0, 10), { dateStyle: 'medium' }) +
    (link.skipped ? ' · ' + plural(link.skipped, 'Konto', 'Konten') + ' übersprungen' : '') +
    '</small><div class="bankActions">' +
    (renewable ? btn('renew-' + link.id, 'Freigabe erneuern', 'link') : '') +
    btn('disconnect-' + link.id, 'Verbindung trennen', 'danger') +
    '</div>'
  )
}
function bankRow({ link, text, tone, symbol, renew }) {
  const id = 'bank-' + link.id
  return (
    '<div class="bankRow"><details class="bankSchedule" data-fold="' +
    esc(id) +
    '"' +
    (app.folds.has(id) ? ' open' : '') +
    '><summary>' +
    bankBadge(link) +
    '<span class="bankName"><b>' +
    esc(link.name) +
    '</b><small class="' +
    tone +
    '">' +
    (symbol ? icon(symbol) : '') +
    '<span>' +
    text +
    '</span></small></span>' +
    icon('down') +
    '</summary><div>' +
    bankDetails(link, !renew) +
    '</div></details>' +
    (renew ? btn('renew-' + link.id, 'Erneuern') : '') +
    '</div>'
  )
}
function retryAction() {
  if (!app.links.some((l) => l.failedCount && !l.expired && !isHeld(l))) return ''
  return (
    '<button type="button" class="retryBank" data-act="retryFailed"' +
    (app.progress ? ' disabled' : '') +
    '>' +
    icon('sync') +
    'Fehlgeschlagene erneut abrufen</button>'
  )
}
function excludedAccounts() {
  const excluded = app.links.flatMap((l) => l.accounts || []).filter(isExcluded)
  if (!excluded.length) return ''
  return (
    '<details class="inactiveBanks"><summary>Vom Abruf ausgeschlossen (' +
    excluded.length +
    ')' +
    icon('down') +
    '</summary>' +
    excluded
      .map((a) =>
        btn(
          'restoreAccount-' + a.id,
          '<span>' + esc(a.name) + '</span><b>Aktivieren</b>',
          'row acct',
        ),
      )
      .join('') +
    '</details>'
  )
}
// Banks that need something stand at the top with the reason. The others are folded into one
// line, because their details are all the same.
export function bankSection() {
  const states = app.links.map(bankState)
  const open = ['bad', 'warn'].flatMap((tone) => states.filter((s) => s.tone === tone))
  const others = states.filter((s) => !s.tone)
  const rows = others.map(bankRow).join('')
  return (
    '<section class="bankList"><div class="flex"><h2>Bankverbindungen</h2>' +
    (app.bankReady ? btn('connect', icon('plus') + 'Bank verbinden', 'link') : '') +
    '</div>' +
    (app.bankReady ? bankOverview() : '<p>Enable Banking ist nicht eingerichtet.</p>') +
    retryAction() +
    open.map(bankRow).join('') +
    (others.length < 3
      ? rows
      : fold(
          'banks',
          open.length ? others.length + ' weitere Banken' : 'Alle Banken anzeigen',
          rows,
          open.length && others.every((s) => s.kind === 'ok') ? 'Alle aktuell' : '',
        )) +
    excludedAccounts() +
    '</section>'
  )
}

export function bankSettings() {
  const linked = app.links.flatMap((link) => link.accounts || []).filter((a) => !isExcluded(a))
  const names = Object.fromEntries(
    linked.map((a) => [a.id, (!app.demo && account(a.id)?.name) || a.name]),
  )
  const select = pick('historyRange', historyRanges, app.historyRange)
  const info =
    'Die Bank bestimmt, wie weit die Umsätze zurückreichen. Ein kürzerer Zeitraum löscht keine Buchungen.'
  const reload = linked.length
    ? '<label>Konto zum Nachladen' +
      pick('historyAccount', names, linked[0].id) +
      '</label>' +
      '<label>Zeitraum zum Nachladen' +
      pick('backfillRange', { max: 'So weit wie möglich', ...historyRanges }, 'max') +
      '</label>' +
      '<p id="oldest"></p><p id="reach"></p><p>Einmaliger Abruf für dieses Konto. Bei „So weit wie möglich“ sucht Enable Banking den längsten Zeitraum, den die Bank anbietet. Der gespeicherte Standard bleibt unverändert.</p>' +
      btn('backfill', 'Historische Buchungen nachladen') +
      '<p id="historyResult" aria-live="polite"></p>'
    : '<p>' +
      (app.bankReady
        ? 'Verbinde zuerst eine Bank unter Konten.'
        : 'Für das Nachladen muss Enable Banking auf dem Server eingerichtet sein.') +
      '</p>'
  const opening = app.bankReady
    ? '<label class="check"><input type="checkbox" id="openingRefresh"' +
      (app.openingRefresh ? ' checked' : '') +
      '>Beim Öffnen der App aktualisieren</label><p id="openingInfo" aria-live="polite"></p><p>Piepen ruft dann Banken ab, deren letzter Abruf mehr als zwei Stunden zurückliegt. Dabei gehen deine IP-Adresse und Angaben zu deinem Browser an Enable Banking und die Bank, wie beim Synchronisieren von Hand. So zählt der Abruf nicht zu den wenigen, die Banken im Hintergrund erlauben.</p>' +
      (app.attended
        ? ''
        : '<p>Im Moment erkennt Piepen keine öffentliche IP-Adresse. Deshalb wird beim Öffnen nichts abgerufen, und Abrufe von Hand zählen zum Limit.</p>') +
      '<p>Unabhängig davon ruft der Server die Banken alle acht Stunden ab.</p><hr>'
    : ''
  modal(
    'Bankabruf',
    backToSettings() +
      opening +
      '<label>Zeitraum beim ersten Abruf' +
      select +
      '</label><p>' +
      info +
      '</p>' +
      (app.managed
        ? btn('saveRange', 'Als Standard speichern', 'primary') +
          '<p id="rangeInfo" aria-live="polite">Erstabruf neuer Konten · ' +
          historyRanges[app.historyRange] +
          '</p>'
        : '<p>Speichern ist nur im Serverbetrieb verfügbar.</p>') +
      '<hr>' +
      reload +
      btn('goto-accounts', 'Zu den Konten', 'link'),
  )
  const form = $('dialog form')
  const range = form.elements.historyRange
  const accountSelect = form.elements.historyAccount
  const backfillRange = form.elements.backfillRange
  const hint = form.querySelector('#historyResult')
  const error = form.querySelector('[role=alert]')
  async function run(work) {
    error.textContent = ''
    const controls = form.querySelectorAll('button:not([data-act=close]),select')
    controls.forEach((el) => (el.disabled = true))
    try {
      await work()
    } catch (e) {
      if (hint) hint.textContent = ''
      error.textContent = e.message
    } finally {
      controls.forEach((el) => (el.disabled = false))
    }
  }
  if (app.managed)
    form.querySelector('[data-act=saveRange]').onclick = () =>
      run(async () => {
        await api('history-range', { range: range.value })
        if (!app.token) return
        app.historyRange = range.value
        form.querySelector('#rangeInfo').textContent =
          'Gespeichert · Erstabruf neuer Konten · ' + historyRanges[app.historyRange]
      })
  const refresh = form.querySelector('#openingRefresh')
  if (refresh)
    refresh.onchange = async () => {
      const enabled = refresh.checked
      const info = form.querySelector('#openingInfo')
      refresh.disabled = true
      try {
        await api('opening-refresh', { enabled })
        app.openingRefresh = enabled
        info.textContent = 'Gespeichert'
      } catch (e) {
        refresh.checked = !enabled
        info.textContent = 'Nicht gespeichert. ' + e.message
      }
      refresh.disabled = false
    }
  if (!accountSelect) return
  const medium = (d) => date(d, { dateStyle: 'medium' })
  // What the last one-time import showed about the bank's limit. The earliest stored
  // booking matters: a bank may give a long history right after the authorization and
  // only the last 90 days later on.
  function bankReach(history, stored) {
    if (!history?.checked) return ''
    const when = medium(history.checked.slice(0, 10))
    if (!history.delivered) return 'Beim letzten Nachladen am ' + when + ' kamen keine Buchungen.'
    const short = history.delivered >= day(history.checked.slice(0, 10), -95)
    if (stored && stored < day(history.delivered, -7))
      return (
        'Beim letzten Nachladen am ' +
        when +
        ' gab die Bank nur Umsätze ab ' +
        medium(history.delivered) +
        ' heraus, also weniger als schon gespeichert.' +
        (short
          ? ' Viele Banken liefern ältere Umsätze nur kurz nach einer neuen Freigabe. Erneuere sie dazu und lade direkt danach nach.'
          : '')
      )
    if (history.requested && history.delivered > day(history.requested, 7))
      return (
        'Beim letzten Nachladen am ' +
        when +
        ' war ab ' +
        medium(history.requested) +
        ' angefragt, die Bank lieferte aber erst ab ' +
        medium(history.delivered) +
        '.'
      )
    return history.requested
      ? 'Beim letzten Nachladen am ' + when + ' lieferte die Bank den ganzen angefragten Zeitraum.'
      : 'Beim letzten Nachladen am ' +
          when +
          ' lieferte die Bank Umsätze ab ' +
          medium(history.delivered) +
          '.'
  }
  const storedFrom = () =>
    app.demo ? null : app.data.rows.findLast((r) => r.account === accountSelect.value)?.date
  const reachOf = () =>
    app.links.flatMap((link) => link.accounts || []).find((a) => a.id === accountSelect.value)
      ?.history
  function showEarliest() {
    const oldest = storedFrom()
    form.querySelector('#oldest').textContent = oldest
      ? 'Älteste gespeicherte Buchung: ' + medium(oldest)
      : 'Noch keine Buchungen gespeichert.'
    form.querySelector('#reach').textContent = bankReach(reachOf(), oldest)
    hint.textContent = ''
  }
  showEarliest()
  accountSelect.onchange = showEarliest
  backfillRange.onchange = () => {
    hint.textContent = ''
  }
  form.querySelector('[data-act=backfill]').onclick = () =>
    run(async () => {
      hint.textContent = 'Historische Buchungen werden abgerufen …'
      const result = await loadBank('backfill', {
        id: accountSelect.value,
        range: backfillRange.value,
      })
      if (!result || !app.token) return
      showEarliest()
      hint.textContent =
        result.added === 0
          ? 'Keine neuen Buchungen geliefert.'
          : result.added === 1
            ? 'Eine neue Buchung übernommen.'
            : result.added + ' neue Buchungen übernommen.'
    })
}

export function connect() {
  modal(
    'Bank verbinden',
    field('Ländercode', 'country', 'DE', 'required pattern="[A-Za-z]{2}"'),
    async (f) => {
      const country = f.country.toUpperCase(),
        names = await api('banks', { country })
      if (!names.length) throw Error('Keine Banken gefunden.')
      modal(
        'Bank auswählen',
        '<label>Bank' +
          pick('institution', Object.fromEntries(names.map((n) => [n, n]))) +
          '</label><p>Du wirst zu Enable Banking weitergeleitet. Wähle dort die Konten aus und bestätige den Lesezugriff. Zugangsdaten nur bei deiner Bank eingeben.</p>',
        async (g) => {
          const { url } = await api('connect', { country, name: g.institution })
          location.assign(url)
        },
        'Weiter zu Enable Banking',
      )
    },
    'Banken laden',
  )
}

export function renewDialog(id) {
  const link = app.links.find((l) => l.id === id)
  if (!link) return
  modal(
    'Freigabe erneuern',
    '<p>Du wirst zu Enable Banking weitergeleitet und bestätigst dort den Lesezugriff für <b>' +
      esc(link.name) +
      '</b> erneut. Wähle dieselben Konten aus wie bisher.</p><p>Deine Buchungen, Kategorien und Verträge bleiben erhalten.</p>',
    async () => {
      const { url } = await api('renew', { id })
      location.assign(url)
    },
    'Weiter zu Enable Banking',
  )
}
