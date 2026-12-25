// The bank connections: syncing, their list on the accounts page and their dialogs.
import { day, historyRanges, syncIntervals } from '../../shared/engine.mjs'
import { bankAccess } from './bank-access.mjs'
import { bankBadge } from './bank-icons.mjs'
import {
  accountName,
  bankOverview,
  bankState,
  isFetched,
  isHeld,
  showProgress,
  syncLabel,
} from './bank-status.mjs'
import { backToSettings, btn, date, esc, icon, modal, notice, pick } from './dom.mjs'
import { excludedAccounts } from './excluded-accounts.mjs'
import { fold, foldState, plural } from './figures.mjs'
import { choiceLine, factLine, group, pageLine, switchLine } from './setting-lines.mjs'
import { account, app } from './state.mjs'
import { api, follow, inTurn, loadBank, report } from './sync.mjs'

export function syncAction() {
  if (!app.managed) return ''
  if (!app.links.length)
    return app.page === 'accounts' ? '' : btn('connect', 'Bank verbinden', 'primary')
  if (!app.bankReady) return ''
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
    if (result) report(result, failedOnly)
  } catch (e) {
    notice(e.message)
  } finally {
    app.progress = null
    showProgress()
  }
}

// How old the data of an account is. The two parts can differ after a partial fetch.
function dataStand(a, time) {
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

// The bank no longer knows the account, so it may be closed.
const isUnknown = (failure) =>
  !!failure &&
  (failure.code
    ? ['ACCOUNT_DOES_NOT_EXIST', 'ASPSP_ACCOUNT_NOT_ACCESSIBLE'].includes(failure.code)
    : failure.status === 404)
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
  const accounts = link.accounts.filter(isFetched)
  const status = (a) => {
    const imported = account(a.id)
    return (
      '<div class="bankAccountStatus"><b>' +
      esc(accountName(a)) +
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
      (!imported
        ? btn('excludeBank-' + esc(a.id), 'Vom Abruf ausschließen', 'link')
        : isUnknown(a.failure)
          ? btn('closeAccount-' + esc(a.id), 'Als geschlossen markieren', 'link')
          : '') +
      '</div>'
    )
  }
  return (
    accounts.map(status).join('') +
    '<small>' +
    (accounts.length && link.nextSync ? 'Nächster Abruf · ' + time(link.nextSync) + '<br>' : '') +
    'Freigabe bis ' +
    date(link.until.slice(0, 10), { dateStyle: 'medium' }) +
    (link.skipped ? ' · ' + plural(link.skipped, 'Konto', 'Konten') + ' übersprungen' : '') +
    '</small><div class="bankActions">' +
    (renewable ? btn('renew-' + link.id, 'Freigabe erneuern', 'link') : '') +
    btn('disconnect-' + link.id, 'Verbindung trennen', 'danger') +
    '</div>' +
    bankDiagnostics(accounts, time)
  )
}
function bankRow({ link, text, tone, symbol, renew }) {
  return (
    '<div class="bankRow"><details class="bankSchedule"' +
    foldState('bank-' + link.id) +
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
const missingAccess = () =>
  app.managed
    ? '<p>Dafür braucht Piepen einen Zugang zu Enable Banking.</p>' +
      btn('bankAccess', 'Einrichten', 'primary')
    : '<p>Enable Banking ist nicht eingerichtet.</p>'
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
    (app.bankReady ? bankOverview() : missingAccess()) +
    retryAction() +
    open.map(bankRow).join('') +
    (others.length < 3
      ? rows
      : fold(
          'banks',
          open.length
            ? others.length + ' weitere Banken'
            : 'Verbundene Banken (' + others.length + ')',
          rows,
          open.length && others.every((s) => s.kind === 'ok') ? 'Alle aktuell' : '',
        )) +
    excludedAccounts() +
    '</section>'
  )
}

// What the server fetches on its own, and what it fetches when the app is opened.
function automaticFetches() {
  return group(
    'Automatisch',
    choiceLine('syncInterval', { title: 'Im Hintergrund' }, syncIntervals, app.syncInterval),
    '<p class="more">Auch bei geschlossener App. Viele Banken erlauben das höchstens viermal am Tag.</p>',
    switchLine(
      'openingRefresh',
      { title: 'Auch beim Öffnen der App', hint: 'Höchstens alle zwei Stunden' },
      app.openingRefresh,
    ),
    app.attended
      ? ''
      : '<p class="more">Im Moment erkennt Piepen keine öffentliche IP-Adresse. Deshalb wird beim Öffnen nichts abgerufen, und Abrufe von Hand zählen zu den wenigen, die Banken im Hintergrund erlauben.</p>',
  )
}
function olderBookings(accounts) {
  const title = 'Ältere Buchungen nachladen'
  if (!accounts.length)
    return group(
      title,
      pageLine('goto-accounts', { title: 'Zu den Konten', hint: 'Verbinde dort zuerst eine Bank' }),
    )
  const names = accounts.map((a) => [a.id, app.demo ? a.name : accountName(a)])
  return group(
    title,
    choiceLine('historyAccount', { title: 'Konto' }, Object.fromEntries(names), accounts[0].id),
    choiceLine(
      'backfillRange',
      { title: 'Zeitraum' },
      { max: 'So weit wie möglich', ...historyRanges },
      'max',
    ),
    factLine({ title: 'Bisher gespeichert' }, '<b class="prefValue" id="oldest"></b>'),
    '<p class="more" id="reach"></p>',
    '<div class="prefDo">' + btn('backfill', 'Nachladen') + '</div>',
    '<p class="more" id="historyResult" aria-live="polite"></p>',
  )
}

// Without the access nothing can be fetched, so it is the only thing to set then.
function accessGroup() {
  if (app.accessInEnv) return ''
  const text = { title: 'Zugang', hint: app.bankReady ? '' : 'Nötig für jeden Bankabruf' }
  return group(
    'Enable Banking',
    pageLine('bankAccess', text, app.bankReady ? 'Eingerichtet' : 'Einrichten'),
  )
}

export function bankSettings() {
  const linked = app.links.flatMap((link) => link.accounts || []).filter(isFetched)
  const back = Object.entries(historyRanges).map(([id, name]) => [id, name + ' zurück'])
  const firstFetch = choiceLine(
    'historyRange',
    { title: 'Erster Abruf', hint: 'Soweit die Bank es erlaubt' },
    Object.fromEntries(back),
    app.historyRange,
  )
  const form = modal(
    'Bankabruf',
    backToSettings() +
      (app.bankReady
        ? automaticFetches() + group('Neue Konten', firstFetch) + olderBookings(linked)
        : '') +
      (app.managed
        ? accessGroup()
        : '<p>Den Bankabruf gibt es nur im Serverbetrieb. Richte ihn mit node scripts/init.mjs ein.</p>'),
  )
  const error = form.querySelector('[role=alert]')
  // Messages stand below what was used, so on a phone they may lie outside the window.
  const tell = (el, message) => {
    el.textContent = message
    el.scrollIntoView({ block: 'nearest' })
  }
  // These are saved as soon as they are changed. If that fails, they show again what is set.
  for (const [id, path, name] of [
    ['syncInterval', 'sync-interval', 'interval'],
    ['openingRefresh', 'opening-refresh', 'enabled'],
    ['historyRange', 'history-range', 'range'],
  ]) {
    const control = form.elements[id]
    if (!control) continue
    const part = control.type === 'checkbox' ? 'checked' : 'value'
    control.onchange = () => {
      const chosen = control[part]
      error.textContent = ''
      inTurn(async () => {
        try {
          await api(path, { [name]: chosen })
          app[id] = chosen
          notice('Gespeichert')
          // The page behind the window names the next fetch.
          if (id === 'syncInterval') await loadBank().catch(() => {})
        } catch (e) {
          control[part] = app[id]
          tell(error, 'Nicht gespeichert. ' + e.message)
        }
      })
    }
  }
  const accountSelect = form.elements.historyAccount
  if (!accountSelect) return
  const backfillRange = form.elements.backfillRange
  const hint = form.querySelector('#historyResult')
  async function run(work) {
    error.textContent = ''
    const controls = form.querySelectorAll('button:not([data-act=close]),select')
    controls.forEach((el) => (el.disabled = true))
    try {
      await work()
    } catch (e) {
      hint.textContent = ''
      tell(error, e.message)
    } finally {
      controls.forEach((el) => (el.disabled = false))
    }
  }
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
    form.querySelector('#oldest').textContent = oldest ? 'ab ' + medium(oldest) : 'noch nichts'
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
      tell(hint, 'Ältere Buchungen werden abgerufen …')
      const result = await loadBank('backfill', {
        id: accountSelect.value,
        range: backfillRange.value,
      })
      if (!result || !app.token) return
      showEarliest()
      tell(
        hint,
        result.added === 0
          ? 'Keine neuen Buchungen geliefert.'
          : result.added === 1
            ? 'Eine neue Buchung übernommen.'
            : result.added + ' neue Buchungen übernommen.',
      )
    })
}

// The countries Enable Banking covers, under their German names.
const countries = () => {
  const names = new Intl.DisplayNames('de', { type: 'region' })
  return Object.fromEntries(
    'AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IS IT LI LT LU LV MT NL NO PL PT RO SE SI SK'
      .split(' ')
      .map((code) => [code, names.of(code)])
      .sort(([, a], [, b]) => a.localeCompare(b, 'de')),
  )
}

export function connect() {
  if (!app.bankReady) return bankAccess()
  modal(
    'Bank verbinden',
    '<label>Land' + pick('country', countries(), 'DE') + '</label>',
    async ({ country }) => {
      const names = await api('banks', { country })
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
