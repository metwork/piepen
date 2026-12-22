import { day, historyRanges } from '../../shared/engine.mjs'
import { $, backToSettings, btn, date, esc, field, fmt, icon, modal, notice, pick } from './dom.mjs'
import { app } from './state.mjs'
import { accountBadge, bankBadge } from './bank-icons.mjs'
import { api, loadBank, save } from './sync.mjs'
import { accountGroups, placeAccount, balanceInfo } from './account-order.mjs'

export function ownerSettings() {
  modal(
    'Eigene Namen',
    '<p>Piepen erkennt Namen aus Umbuchungen. Ergänze hier Schreibweisen aus deinen Kontoauszügen, jeweils mit Vor- und Nachnamen. Trenne mehrere Namen mit Komma.</p>' +
      field(
        'Kontoinhabernamen',
        'names',
        (app.data.ownerNames || []).join(', '),
        'maxlength="500"',
      ) +
      '<p>Passende automatische Verträge findest du unter Verträge → Prüfen. Bestätigte Verträge bleiben erhalten.</p>',
    (f) => {
      app.data.ownerNames = [
        ...new Set(
          f.names
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
        ),
      ]
      save('Eigene Namen gespeichert')
    },
  )
}
function partLabel(a) {
  return a.partial === 'balance' ? 'Saldo ausstehend' : 'Buchungen ausstehend'
}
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
function balanceDetails(a) {
  const info = balanceInfo(a.balanceType)
  return (
    '<div class="balanceInfo"><strong>' +
    info.label +
    '</strong><b>' +
    (a.balanceAt === null ? '–' : fmt(a.balance)) +
    '</b><p>' +
    info.hint +
    '</p>' +
    '<small>' +
    dataStand(a, (stamp) => new Date(stamp).toLocaleString('de-DE')) +
    '</small>' +
    (a.shortDays
      ? '<small>Der erste Buchungsabruf wurde auf ' +
        a.shortDays +
        ' Tage verkürzt. Ältere Buchungen kannst du unter Einstellungen nachladen.</small>'
      : '') +
    '</div>'
  )
}

function reservationDetails(a) {
  const report = a.pendingReport
  if (!report) return '<p>Vormerkungen wurden noch nicht geprüft.</p>'
  const count = a.pending?.length || 0
  return (
    '<details class="holdInfo"><summary>' +
    (count === 1 ? '1 Vormerkung' : count + ' Vormerkungen') +
    icon('down') +
    '</summary><p>Geprüft am ' +
    new Date(report.checked).toLocaleString('de-DE') +
    (report.lastSeen
      ? '. Zuletzt gemeldet am ' + new Date(report.lastSeen).toLocaleDateString('de-DE')
      : '. Bisher keine gemeldet. Ob die Bank Vormerkungen unterstützt, ist noch offen') +
    '.</p><small>Bankmeldungen · ' +
    esc(report.PDNG) +
    ' vorläufig (PDNG) · ' +
    esc(report.HOLD) +
    ' reserviert (HOLD)' +
    (report.skipped ? ' · ' + esc(report.skipped) + ' nicht übernommen' : '') +
    '</small></details>'
  )
}
let syncing = false
export function syncAction() {
  if (!app.bankReady) return ''
  if (!app.links.length)
    return app.page === 'accounts' ? '' : btn('connect', 'Bank verbinden', 'primary')
  return (
    '<button type="button" class="primary" data-act="sync" ' +
    (syncing ? 'disabled' : '') +
    '>' +
    icon('sync') +
    (syncing ? 'Synchronisiere …' : 'Synchronisieren') +
    '</button>'
  )
}

const retryLabel = 'Nur fehlgeschlagene erneut synchronisieren'
function retryable() {
  return app.links.some((l) => l.failedCount && !l.expired && !l.pausedUntil)
}
function retryAction() {
  if (!app.links.some((l) => l.failedCount && !l.expired)) return ''
  return (
    '<div class="retryBank"><button type="button" data-act="retryFailed" ' +
    (syncing || !retryable() ? 'disabled' : '') +
    '>' +
    icon('sync') +
    retryLabel +
    '</button>' +
    (!retryable()
      ? '<small>Alle betroffenen Banken pausieren. Piepen versucht es nach Ablauf der Wartezeit automatisch erneut.</small>'
      : '') +
    '</div>'
  )
}
function bankDiagnostics(accounts, time) {
  const modes = {
    regular: 'Automatisch',
    manual: 'Manuell',
    retry: 'Wiederholung',
    history: 'Historie',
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
function bankSchedule(l) {
  const time = (ms) =>
    new Date(ms).toLocaleString('de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: new Date(ms).getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }) + ' Uhr'
  const accounts = l.accounts
    .filter((a) => !excludedAccount(a))
    .map((a) => {
      const current = account(a.id)
      const stamp = Date.parse(current?.updated)
      return {
        ...a,
        imported: !!current,
        stamp,
        name: current?.name || a.name,
        partial: current?.partial,
        updatedLabel: dataStand(current, time),
      }
    })
  const different =
    accounts.some((a) => a.partial) || new Set(accounts.map((a) => a.updatedLabel)).size > 1
  const stamps = accounts.map((a) => a.stamp).filter(Number.isFinite)
  const last = stamps.length
    ? (accounts.some((a) => a.partial)
        ? 'Letzter Datenstand · '
        : 'Letzter erfolgreicher Abruf · ') +
      time(Math.max(...stamps)) +
      (different ? ' (teilweise)' : '')
    : 'Noch kein erfolgreicher Abruf'
  const stages = { balance: 'Saldo', transactions: 'Buchungen', consent: 'Freigabe' }
  const details =
    accounts
      .map(
        (a) =>
          '<div class="bankAccountStatus"><b>' +
          esc(a.name) +
          '</b><small>' +
          a.updatedLabel +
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
          (!a.imported ? btn('excludeBank-' + esc(a.id), 'Vom Abruf ausschließen', 'link') : '') +
          '</div>',
      )
      .join('') + bankDiagnostics(accounts, time)
  const active = accounts.length > 0
  const next = !active
    ? 'Keine aktiven Konten'
    : l.expired
      ? 'Bitte erneut verbinden'
      : l.nextSync == null
        ? 'Freigabe vor dem nächsten Abruf erneuern'
        : l.nextSync <= Date.now()
          ? 'Abruf fällig'
          : 'Nächster Abruf · ' + time(l.nextSync)
  const status = !active
    ? 'Inaktiv'
    : l.expired
      ? 'Abgelaufen'
      : l.pausedUntil
        ? 'Pausiert'
        : l.failedCount || l.error
          ? accounts.some((a) => a.partial)
            ? 'Teilweise'
            : 'Fehler'
          : l.nextSync == null
            ? 'Erneuern'
            : ''
  const problem = l.pausedUntil
    ? (l.maintenance
        ? 'Bankdienst vorübergehend nicht verfügbar. Pause bis '
        : 'Abruflimit erreicht. Pause bis ') +
      time(l.pausedUntil) +
      '.'
    : accounts.some((a) => a.failure)
      ? ''
      : l.error
  const count = l.failedCount
    ? l.failedCount === 1
      ? '1 Konto ausstehend'
      : l.failedCount + ' Konten ausstehend'
    : ''
  return (
    '<details class="bankSchedule"><summary>' +
    bankBadge(l) +
    '<span class="bankName"><b>' +
    esc(l.name) +
    '</b><small>' +
    (active ? last + '<br>' : '') +
    next +
    '</small></span>' +
    (status ? '<span class="bankFlag">' + status + '</span>' : '') +
    icon('down') +
    '</summary><div>' +
    details +
    (problem ? '<p>' + esc(problem) + '</p>' : '') +
    (count ? '<small>' + esc(count) + '</small>' : '') +
    '<small>Freigabe bis ' +
    date(l.until.slice(0, 10), { dateStyle: 'medium' }) +
    (l.skipped ? ' · ' + l.skipped + ' Konten übersprungen' : '') +
    '</small>' +
    btn('disconnect-' + l.id, 'Verbindung trennen', 'danger') +
    '</div></details>'
  )
}
export async function synchronize(failedOnly = false) {
  if (syncing || app.bankBusy || app.saving)
    return notice('Bitte warte, bis der laufende Vorgang beendet ist.')
  syncing = true
  const update = () => {
    for (const [action, label] of [
      ['sync', 'Synchronisieren'],
      ['retryFailed', retryLabel],
    ]) {
      const button = $('[data-act="' + action + '"]')
      if (!button) continue
      button.disabled = syncing || (action === 'retryFailed' && !retryable())
      button.innerHTML = icon('sync') + (syncing ? 'Synchronisiere …' : label)
    }
  }
  update()
  try {
    const result = await loadBank('sync', { failedOnly })
    if (!result) return
    const { successful, total, partial = 0, paused = 0 } = result
    const message = []
    if (total)
      message.push(
        successful +
          ' von ' +
          total +
          (total === 1 ? ' Konto' : ' Konten') +
          ' erfolgreich synchronisiert',
      )
    if (partial) message.push(partial + ' teilweise synchronisiert')
    if (paused) message.push(paused + (paused === 1 ? ' Konto pausiert' : ' Konten pausiert'))
    if (successful < total || paused) message.push('Details unter Konten')
    notice(
      message.join(' · ') ||
        (failedOnly
          ? 'Keine fehlgeschlagenen Abrufe offen.'
          : 'Keine aktiven Konten zum Synchronisieren.'),
    )
  } catch (e) {
    notice(e.message)
  } finally {
    syncing = false
    update()
  }
}
const kinds = { Girokonto: 'Girokonto', Sparkonto: 'Sparkonto' }
export const account = (id) => app.data.accounts.find((a) => a.id === id)
export function accountForm(a) {
  if (!a) return
  modal(
    'Kontodetails',
    (a.bank ? balanceDetails(a) + reservationDetails(a) : '') +
      field('Kontoname', 'name', a.name) +
      '<label>Kontoart' +
      pick('kind', kinds, a.kind) +
      '</label>' +
      btn('remove-' + a.id, 'Konto entfernen', 'danger'),
    (f) => {
      if (!f.name.trim()) throw Error('Bitte Kontoname eintragen.')
      a.name = f.name.trim()
      a.kind = f.kind
      save('Konto gespeichert')
    },
  )
}

export function sortAccounts() {
  const groups = accountGroups(app.data.accounts)
  const content = groups
    .map(({ title, list }) => {
      const positions = list.map((_, i) => '<option>' + (i + 1) + '</option>').join('')
      return (
        '<h3>' +
        title +
        '</h3><div class="orderGroup">' +
        list
          .map(
            (a) =>
              '<div class="orderRow"><select aria-label="Position für ' +
              esc(a.name) +
              '" ' +
              (list.length === 1 ? 'disabled' : '') +
              '>' +
              positions +
              '</select>' +
              '<span>' +
              esc(a.name) +
              '</span>' +
              (list.length === 1
                ? ''
                : '<div class="grip" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></div>') +
              '</div>',
          )
          .join('') +
        '</div>'
      )
    })
    .join('')
  modal(
    'Konten sortieren',
    '<p>Am Griff ziehen oder links die Position auswählen.</p><div id="accountOrder">' +
      content +
      '</div>',
    () => {
      app.data.accounts = groups.flatMap((g) => g.list)
      save('Reihenfolge gespeichert')
    },
  )
  const box = $('#accountOrder')
  box.querySelectorAll('.orderGroup').forEach((group, g) => {
    const list = groups[g].list
    const renumber = () =>
      group.querySelectorAll('select').forEach((select, i) => (select.selectedIndex = i))
    function move(from, to) {
      if (from === to) return
      const row = group.children[from]
      group.insertBefore(row, group.children[to + (from < to ? 1 : 0)] || null)
      list.splice(to, 0, ...list.splice(from, 1))
      renumber()
    }
    renumber()
    group.onchange = (e) => {
      move([...group.children].indexOf(e.target.parentElement), e.target.selectedIndex)
      e.target.focus({ preventScroll: true })
      e.target.scrollIntoView({ block: 'nearest' })
    }
    group.onpointerdown = (e) => {
      const handle = e.target.closest('.grip')
      if (!handle || !e.isPrimary || e.button !== 0 || box.classList.contains('sorting')) return
      e.preventDefault()
      const row = handle.parentElement,
        rows = [...group.children],
        from = rows.indexOf(row)
      const height = row.getBoundingClientRect().height,
        start = e.clientY + box.scrollTop
      let y = e.clientY,
        to = from,
        frame
      handle.setPointerCapture(e.pointerId)
      row.classList.add('lifted')
      box.classList.add('sorting')
      function preview() {
        const offset = Math.max(
          -from * height,
          Math.min((rows.length - 1 - from) * height, y + box.scrollTop - start),
        )
        to = from + Math.round(offset / height)
        rows.forEach((item, i) => {
          const shift = i > from && i <= to ? -height : i < from && i >= to ? height : 0
          item.style.transform = 'translateY(' + (item === row ? offset : shift) + 'px)'
        })
        row.querySelector('select').selectedIndex = to
      }
      function scroll() {
        const rect = box.getBoundingClientRect()
        const speed = Math.max(
          -12,
          Math.min(12, Math.min(0, y - rect.top - 40) + Math.max(0, y - rect.bottom + 40)),
        )
        const before = box.scrollTop
        if (speed) box.scrollTop += speed
        if (box.scrollTop !== before) {
          preview()
          frame = requestAnimationFrame(scroll)
        }
      }
      handle.onpointermove = (event) => {
        if (event.pointerId !== e.pointerId) return
        y = event.clientY
        preview()
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(scroll)
      }
      function finish(event) {
        if (event.pointerId !== e.pointerId) return
        cancelAnimationFrame(frame)
        handle.onpointermove =
          handle.onpointerup =
          handle.onpointercancel =
          handle.onlostpointercapture =
            null
        if (event.type === 'pointerup') {
          y = event.clientY
          preview()
          move(from, to)
        }
        box.classList.remove('sorting')
        row.classList.remove('lifted')
        rows.forEach((item) => (item.style.transform = ''))
        renumber()
      }
      handle.onpointerup = handle.onpointercancel = handle.onlostpointercapture = finish
    }
  })
}

function excludedAccount(a) {
  return app.data.excludedBankIds?.includes(a.id)
}

export function changeAccountPlacement(control) {
  const id = control.dataset.kind ?? control.dataset.position
  const a = account(id)
  if (!a) return
  const changingKind = control.hasAttribute('data-kind')
  app.data.accounts = placeAccount(
    app.data.accounts,
    id,
    changingKind ? control.value : a.kind,
    changingKind ? undefined : Number(control.value),
  )
  save(changingKind ? 'Kontoart gespeichert' : 'Reihenfolge gespeichert')
}

function placementControls(a, i, list) {
  return (
    '<div class="accountControls">' +
    '<select aria-label="Kontoart für ' +
    esc(a.name) +
    '" data-kind="' +
    esc(a.id) +
    '">' +
    Object.keys(kinds)
      .map((kind) => '<option ' + (kind === a.kind ? 'selected' : '') + '>' + kind + '</option>')
      .join('') +
    '</select>' +
    (list.length > 1
      ? '<select aria-label="Position für ' +
        esc(a.name) +
        '" data-position="' +
        esc(a.id) +
        '">' +
        list
          .map(
            (_, j) =>
              '<option value="' +
              j +
              '" ' +
              (i === j ? 'selected' : '') +
              '>Platz ' +
              (j + 1) +
              '</option>',
          )
          .join('') +
        '</select>'
      : '') +
    '</div>'
  )
}
function accountLine(a, i, list) {
  const pending = a.pending?.length || 0
  const hint = pending
    ? pending === 1
      ? '1 Vormerkung'
      : pending + ' Vormerkungen'
    : !a.bank
      ? app.demo
        ? 'Demo'
        : 'Lokaler Bestand'
      : ''
  return (
    '<div class="accountEntry">' +
    btn(
      'account-' + a.id,
      (accountBadge(a.id) || '<span class="badge">' + icon('accounts') + '</span>') +
        '<span>' +
        esc(a.name) +
        (a.partial ? '<small>Teilweise synchronisiert · ' + partLabel(a) + '</small>' : '') +
        (hint ? '<small>' + hint + '</small>' : '') +
        '</span><b>' +
        (a.balanceAt === null ? '–' : fmt(a.balance)) +
        '</b>' +
        icon('right'),
      'row acct',
    ) +
    (app.arrangeAccounts ? placementControls(a, i, list) : '') +
    '</div>'
  )
}

export function accountsPage() {
  const removed = app.links.flatMap((l) => l.accounts || []).filter(excludedAccount)
  const groups = accountGroups(app.data.accounts)
  const overview =
    '<section class="accountList"><div class="balanceHeader"><div><h2>Gesamtsaldo</h2><strong>' +
    fmt(app.data.balance) +
    '</strong></div>' +
    (app.data.accounts.length
      ? '<button class="link" data-act="arrangeAccounts" aria-pressed="' +
        !!app.arrangeAccounts +
        '">' +
        (app.arrangeAccounts ? 'Fertig' : icon('sort') + 'Anordnen') +
        '</button>'
      : '') +
    '</div>' +
    (app.arrangeAccounts
      ? '<div class="placementHint">Kontoart und Platz direkt auswählen.' +
        (app.data.accounts.length > 1 ? btn('sortAccounts', 'Per Ziehen sortieren', 'link') : '') +
        '</div>'
      : '') +
    (groups
      .map(
        ({ title, list }) =>
          '<div class="accountBlock"><div class="flex"><h3>' +
          title +
          ' (' +
          list.length +
          ')</h3>' +
          (groups.length > 1
            ? '<b>' + fmt(list.reduce((sum, a) => sum + a.balance, 0)) + '</b>'
            : '') +
          '</div>' +
          list.map(accountLine).join('') +
          '</div>',
      )
      .join('') || '<p>Noch keine Konten. Verbinde eine Bank, um deine Umsätze abzurufen.</p>') +
    '</section>'
  const excluded = removed.length
    ? '<details class="inactiveBanks"><summary>Vom Abruf ausgeschlossen (' +
      removed.length +
      ')' +
      icon('down') +
      '</summary>' +
      removed
        .map((a) =>
          btn(
            'restoreAccount-' + a.id,
            '<span>' + esc(a.name) + '</span><b>Aktivieren</b>',
            'row acct',
          ),
        )
        .join('') +
      '</details>'
    : ''
  const links = [...app.links]
  const urgent = (l) => Boolean(l.expired || l.pausedUntil || l.failedCount || l.error)
  links.sort((a, b) => Number(urgent(b)) - Number(urgent(a)))
  const banks =
    '<section class="bankList"><div class="flex"><h2>Bankverbindungen</h2>' +
    (app.bankReady ? btn('connect', icon('plus') + 'Bank verbinden', 'link') : '') +
    '</div>' +
    (app.bankReady
      ? '<p>Enable Banking · Automatischer Abruf alle acht Stunden</p>'
      : '<p>Enable Banking ist nicht eingerichtet.</p>') +
    retryAction() +
    links.map(bankSchedule).join('') +
    excluded +
    '</section>'
  return '<div class="accountLayout">' + overview + banks + '</div>'
}
export function bankSettings() {
  const linked = app.links.flatMap((link) => link.accounts || []).filter((a) => !excludedAccount(a))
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
  modal(
    'Bankabruf',
    backToSettings() +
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
    if (app.bankBusy || app.saving) {
      error.textContent = 'Ein Abruf läuft bereits. Bitte erneut versuchen.'
      return
    }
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
  if (!accountSelect) return
  const medium = (d) => date(d, { dateStyle: 'medium' })
  // How far back the bank went in the last one-time import of this account.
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
          ? ' Viele Banken liefern ältere Umsätze nur kurz nach einer neuen Freigabe. Verbinde die Bank dazu neu und lade direkt danach nach.'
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
