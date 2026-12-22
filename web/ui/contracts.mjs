import { recognitionInfo } from '../../shared/contracts.mjs'
import {
  duplicateContracts,
  distinctBillingDays,
  decidePair,
  missingDebits,
} from '../../shared/forecast.mjs'
import { special } from '../../shared/engine.mjs'
import {
  category,
  cents,
  cycleKey,
  day,
  scheduledPayments,
  paymentKey,
  partnerName,
  irregular,
  setContract,
  sum,
} from '../../shared/engine.mjs'
import { account } from './accounts.mjs'
import { labelText, shopLine } from './categories.mjs'
import { categoryField } from './category-picker.mjs'
import {
  $,
  btn,
  date,
  dialog,
  esc,
  field,
  fmt,
  icon,
  modal,
  notice,
  options,
  pick,
} from './dom.mjs'
import { matchesSearch } from '../../shared/search.mjs'
import { app } from './state.mjs'
import { save } from './sync.mjs'
import { edit, paymentRows } from './transactions.mjs'

export const periods = {
  1: 'Monatlich',
  2: 'Alle zwei Monate',
  3: 'Vierteljährlich',
  6: 'Halbjährlich',
  12: 'Jährlich',
}
function confidence(c, detail = false) {
  const { level, reason } = recognitionInfo(c)
  return (
    '<small class="confidence">' +
    (c.manual ? '' : 'Erkennungssicherheit: ') +
    '<strong class="confidenceLevel" data-level="' +
    level +
    '">' +
    level +
    '</strong>' +
    (detail ? '<br>' + esc(reason) : '') +
    '</small>'
  )
}
function rejectContract(c) {
  if (!c || app.data.plans[c.id]?.source) return
  app.data.cycles[c.id] = 0
  delete app.data.plans[c.id]
  return save('Kein Vertrag · Buchungen bleiben erhalten')
}
export function rejectMissing(index) {
  return rejectContract(app.missing[index])
}
export function rejectSuggestion(index) {
  return rejectContract(app.suggestions[index])
}
function reviewSuggestion(c, i) {
  return (
    '<div class="reviewEntry">' +
    contractLine(c) +
    btn('rejectSuggestion-' + i, 'Kein Vertrag', 'link') +
    '</div>'
  )
}
function contractLine(c) {
  const index = [...app.active, ...app.suggestions].indexOf(c)
  const omitted = app.data.excludedPayments?.includes(paymentKey(c))
  const status = c.end
    ? '<small class="endDate">' +
      (c.end < app.today ? 'Beendet am ' : 'Gekündigt zum ') +
      date(c.end, { dateStyle: 'medium' }) +
      '</small>'
    : ''
  return btn(
    'plan-' + index,
    shopLine(c) +
      '<small>' +
      esc(category(c, app.data)) +
      (c.possibleOwner
        ? ' · Mögliche Eigenzahlung'
        : c.uncertain
          ? ' · Vorschlag'
          : c.next
            ? (omitted
                ? ' · Ausgeschlossen am '
                : c.next < app.today
                  ? ' · Überfällig seit '
                  : ' · ') + date(c.next)
            : '') +
      (c.variable ? ' · variabel' : '') +
      '</small>' +
      confidence(c, app.page === 'review') +
      status +
      (c.next && c.increase
        ? '<small class="increase">↗ Um ' +
          fmt(c.increase) +
          ' erhöht' +
          (c.foreign ? ' · Fremdwährung' : '') +
          '</small>'
        : '') +
      '</span><b class="' +
      (c.amount > 0 ? 'green' : '') +
      '">' +
      fmt(c.amount) +
      '</b>',
    'row contract',
  )
}

const contractFilters = {
  all: 'Alle Verträge',
  confirmed: 'Bestätigt',
  auto: 'Automatisch erkannt',
  increase: 'Preiserhöhungen',
  cancelled: 'Gekündigt',
}
const fullDate = (value) => date(value, { dateStyle: 'medium' })
function seriesLabel(c) {
  return esc(account(c.account).name) + ' · ' + periods[c.interval] + ' · ' + fullDate(c.next)
}
function alerts() {
  const pairRows = (parallel) =>
    app.contractPairs
      .map(([a, b], i) =>
        distinctBillingDays(a, b) !== parallel
          ? ''
          : btn(
              'compare-' + i,
              '<span><strong>' +
                esc(a.name === b.name ? a.name : a.name + ' / ' + b.name) +
                '</strong><small>' +
                seriesLabel(a) +
                '</small><small>' +
                seriesLabel(b) +
                '</small></span><b>' +
                fmt(a.amount) +
                '</b>' +
                icon('right'),
              'row',
            ),
      )
      .join('')
  const pairs = pairRows(false),
    parallel = pairRows(true)
  const missed = app.missing
    .map(
      (c, i) =>
        '<div class="reviewEntry">' +
        btn(
          'missed-' + i,
          '<span><strong>' +
            esc(c.name) +
            '</strong><small>' +
            esc(account(c.account).name) +
            ' · erwartet am ' +
            fullDate(c.date) +
            '</small>' +
            confidence(c, true) +
            '</span><b>' +
            fmt(c.amount) +
            '</b>' +
            icon('right'),
          'row',
        ) +
        (!c.manual ? btn('rejectMissing-' + i, 'Kein Vertrag', 'link') : '') +
        '</div>',
    )
    .join('')
  return (
    (pairs
      ? '<section><h2>Mögliche Doppelverträge</h2><p>Gleicher Anbieter und Betrag. Vergleiche die Zahlungsreihen vor einer Änderung.</p>' +
        pairs +
        '</section>'
      : '') +
    (parallel
      ? '<section><h2>Parallele Abos</h2><p>Die Abbuchungstage liegen seit mindestens drei gemeinsamen Monaten auseinander. Du kannst beide Verträge getrennt benennen und einordnen.</p>' +
        parallel +
        '</section>'
      : '') +
    (missed
      ? '<section><h2>Abbuchung ausgeblieben?</h2><p>Seit mindestens sieben Tagen fehlt eine passende Buchung. Prüfe den letzten Bankabruf und eine mögliche Kündigung.</p>' +
        missed +
        '</section>'
      : '')
  )
}

function endDialog(c) {
  modal(
    'Vertrag beendet',
    '<p>' +
      esc(c.name) +
      ' · ' +
      esc(account(c.account).name) +
      ' · ' +
      fmt(c.amount) +
      '</p>' +
      field(
        'Letzter Vertragstag einschließlich',
        'until',
        c.rows[0]?.date || app.today,
        'type="date" required max="' + app.today + '"',
      ) +
      '<p>Spätere Termine entfallen. Alle Buchungen bleiben erhalten.</p>',
    (f) => {
      app.data.plans[c.id] = { ...app.data.plans[c.id], end: f.until }
      app.data.cycles[c.id] = c.interval
      return save('Vertragsende gespeichert')
    },
    'Vertragsende speichern',
  )
}
export function missedDialog(index) {
  const c = app.missing[index]
  modal(
    'Abbuchung prüfen',
    '<p>' +
      esc(c.name) +
      ' · ' +
      esc(account(c.account).name) +
      ' · ' +
      fmt(c.amount) +
      '</p><p>Erwartet am ' +
      fullDate(c.date) +
      (c.rows.length ? ' · Zuletzt gebucht am ' + fullDate(c.rows[0].date) : '') +
      '</p>' +
      confidence(c, true) +
      (!c.manual ? btn('rejectMissing-' + index, 'Kein Vertrag', 'danger') : '') +
      '<p>Der Hinweis allein ändert deine Planung nicht.</p>' +
      btn('checkPlan', 'Vertrag bearbeiten') +
      btn('finishPlan', 'Vertrag beendet') +
      btn('dismissDue', 'Hinweis für diesen Termin ausblenden'),
  )
  $('[data-act="checkPlan"]').onclick = () => planForm(c)
  $('[data-act="finishPlan"]').onclick = () => endDialog(c)
  $('[data-act="dismissDue"]').onclick = () => {
    app.data.dismissedDebits ??= []
    app.data.dismissedDebits.push(paymentKey(c))
    save('Hinweis ausgeblendet')
  }
}
export function compareDialog(index) {
  const pair = app.contractPairs[index]
  modal(
    'Verträge vergleichen',
    '<p>' +
      esc(pair[0].name === pair[1].name ? pair[0].name : pair.map((c) => c.name).join(' / ')) +
      ' · je ' +
      fmt(pair[0].amount) +
      '</p><div class="seriesCompare">' +
      pair
        .map(
          (c, i) =>
            '<div><strong>Reihe ' +
            (i + 1) +
            '</strong><small>' +
            esc(account(c.account).name) +
            ' · ' +
            periods[c.interval] +
            '</small><small>Nächster Termin<br>' +
            fullDate(c.next) +
            '</small>' +
            confidence(c, true) +
            '<b>' +
            c.rows.length +
            ' Buchungen</b>' +
            c.rows
              .slice(0, 6)
              .map((r) => '<small>' + fullDate(r.date) + '<br>' + fmt(r.amount) + '</small>')
              .join('') +
            '</div>',
        )
        .join('') +
      '</div>' +
      (distinctBillingDays(...pair)
        ? '<p>Die regelmäßig versetzten Termine sprechen für zwei eigenständige Abos.</p>'
        : '') +
      btn('keepSeparate', 'Beides eigenständige Verträge') +
      '<label>Zahlungsreihe' +
      pick(
        'chosen',
        Object.fromEntries(pair.map((c, i) => [i, 'Reihe ' + (i + 1) + ' · ' + fullDate(c.next)])),
        0,
      ) +
      '</label>' +
      '<p>Beim Zusammenführen gilt nur der Terminplan der gewählten Reihe. „Vertrag beendet“ betrifft nur die gewählte Reihe. Alle Buchungen bleiben erhalten.</p>' +
      pair
        .map((c, i) =>
          c.manual ? '' : btn('rejectPair' + i, 'Reihe ' + (i + 1) + ' · Kein Vertrag', 'danger'),
        )
        .join('') +
      btn('finishPlan', 'Vertrag beendet'),
    (f) => {
      const i = +f.chosen
      decidePair(app.data, pair[i], pair[1 - i], true)
      return save('Verträge zusammengeführt')
    },
    'Zusammenführen',
  )
  pair.forEach((c, i) => {
    if (!c.manual) $('[data-act="rejectPair' + i + '"]').onclick = () => rejectContract(c)
  })
  $('[data-act="finishPlan"]').onclick = () => endDialog(pair[+$('#chosen').value])
  $('[data-act="keepSeparate"]').onclick = () => {
    modal(
      'Eigenständige Verträge',
      '<p>Die Namen und Kategorien gelten je Vertrag. Zahlungspartner, gebuchte Umsätze und Termine bleiben erhalten.</p>' +
        pair
          .map((c, i) => {
            const plan = app.data.plans[c.id] || {}
            return (
              '<div class="seriesDetails"><strong>Reihe ' +
              (i + 1) +
              ' · ' +
              fmt(c.amount) +
              '</strong><small>' +
              esc(account(c.account).name) +
              ' · Nächster Termin ' +
              fullDate(c.next) +
              '</small>' +
              field('Vertragsname', 'title' + i, c.name, 'required maxlength="200"') +
              contractCategory(plan.cat, c.rows[0], 'planCat' + i) +
              '</div>'
            )
          })
          .join('') +
        btn('backCompare', 'Zurück zum Vergleich', 'link'),
      (f) => {
        decidePair(
          app.data,
          ...pair,
          false,
          pair.map((c, i) => ({ title: f['title' + i], cat: f['planCat' + i] })),
        )
        return save('Als eigenständige Verträge gespeichert')
      },
      'Beide getrennt speichern',
    )
    $('[data-act="backCompare"]').onclick = () => compareDialog(index)
  }
}

// The review page lists suggestions and automatically recognised contracts.
function reviewPage(automatic, done) {
  return (
    alerts() +
    '<section><h2>Erkannte Verträge</h2><p>Tippe auf eine Zahlung zum Bestätigen, Ändern oder Ablehnen. Vorschläge zählen erst nach Bestätigung.</p>' +
    (app.suggestions.length
      ? '<h3>Vorschläge · noch nicht eingeplant</h3>' +
        app.suggestions.map(reviewSuggestion).join('')
      : '') +
    (automatic.length
      ? '<h3>Automatisch erkannt · bereits berücksichtigt</h3>' +
        automatic.map(contractLine).join('')
      : '') +
    (done ? '<p>Alle Verträge geprüft.</p>' : '') +
    '</section>'
  )
}
function calendarPage() {
  const schedule = scheduledPayments(app.data, app.today, day(app.today, 90), app.active)
  const days = new Map()
  for (const item of schedule) {
    if (!days.has(item.date)) days.set(item.date, [])
    days.get(item.date).push(item)
  }
  return (
    '<section><h2>Offene Termine und nächste 90 Tage</h2>' +
    ([...days]
      .map(
        ([due, items]) =>
          '<h3>' +
          date(due, { weekday: 'long', day: 'numeric', month: 'long' }) +
          '</h3>' +
          paymentRows(items, false),
      )
      .join('') || '<p>Keine Termine.</p>') +
    '</section>'
  )
}
const summaryRow = (target, symbol, title, hint, value = '') =>
  btn(
    'goto-' + target,
    '<span class="badge">' +
      icon(symbol) +
      '</span><span>' +
      title +
      '<small>' +
      hint +
      '</small></span>' +
      value +
      icon('right'),
    'row',
  )
// Leads to the review page and says what is waiting there.
function reviewRow(pending, duplicates, parallelCount) {
  const warnings = duplicates + app.missing.length
  if (!pending.length && !warnings && !parallelCount) return ''
  return summaryRow(
    'review',
    'shield',
    warnings
      ? warnings + (warnings === 1 ? ' Hinweis prüfen' : ' Hinweise prüfen')
      : parallelCount
        ? 'Parallele Abos prüfen'
        : pending.length + (pending.length === 1 ? ' Vertrag' : ' Verträge') + ' zu prüfen',
    warnings
      ? [duplicates && 'Mögliche Doppelverträge', app.missing.length && 'Ausbleibende Abbuchungen']
          .filter(Boolean)
          .join(' · ')
      : parallelCount
        ? 'Namen und Kategorien zuordnen'
        : pending
            .slice(0, 3)
            .map((c) => esc(c.name))
            .join(' · '),
  )
}
function calendarRow() {
  const upcoming = scheduledPayments(app.data, app.today, day(app.today, 90), app.active)
    .filter((c) => !c.excluded)
    .map((c) => c.date)
  if (!upcoming.length && !app.active.some((c) => c.next)) return ''
  return summaryRow(
    'calendar',
    'calendar',
    'Vertragskalender',
    !upcoming.length
      ? 'Nächste 90 Tage'
      : (upcoming[0] < app.today ? 'Überfällig seit ' : 'Nächster Termin am ') + date(upcoming[0]),
  )
}
const matchesFilter = (c) =>
  app.contractFilter === 'all' ||
  (app.contractFilter === 'cancelled'
    ? c.end
    : app.contractFilter === 'confirmed'
      ? c.manual
      : app.contractFilter === 'increase'
        ? c.next && c.increase
        : !c.manual)
// Income, saving and expenses, each grouped by interval or in one list in the chosen order.
function contractList(items) {
  return [-1, 0, 1]
    .map((sign) => {
      const list = items.filter(
        (c) => (c.amount < 0 && c.cat === special.savings ? 0 : Math.sign(c.amount)) === sign,
      )
      if (!list.length) return ''
      const group = (title, part) =>
        '<div class="flex groupTitle"><b>' +
        title +
        ' (' +
        part.length +
        ')</b>' +
        (app.contractOrder === 'interval' ? '<b>' + fmt(Math.abs(sum(part))) + '</b>' : '') +
        '</div><section>' +
        part.map(contractLine).join('') +
        '</section>'
      if (app.contractOrder !== 'date')
        list.sort((a, b) =>
          app.contractOrder === 'name'
            ? a.name.localeCompare(b.name, 'de')
            : Math.abs(b.amount) - Math.abs(a.amount),
        )
      return (
        '<h2 class="subhead">' +
        (sign === 1 ? 'Einnahmen' : sign === 0 ? 'Sparen & Anlegen' : 'Ausgaben') +
        '</h2>' +
        (app.contractOrder === 'interval'
          ? Object.entries(periods)
              .map(([n, t]) => {
                const part = list.filter((c) => c.interval === +n)
                return part.length ? group(t, part) : ''
              })
              .join('')
          : group('Verträge', list))
      )
    })
    .join('')
}
export function contractPanel() {
  app.contractPairs = duplicateContracts(app.data, app.active)
  app.missing = missingDebits(app.data, app.today)
  const duplicates = app.contractPairs.filter((pair) => !distinctBillingDays(...pair)).length
  const parallelCount = app.contractPairs.length - duplicates
  app.suggestions = irregular(app.data, app.today, app.active)
  const automatic = app.active.filter((c) => !c.manual)
  const pending = [
    ...app.suggestions.filter((c) => c.possibleOwner),
    ...app.suggestions.filter((c) => !c.possibleOwner),
    ...automatic,
  ]
  if (app.page === 'review')
    return reviewPage(
      automatic,
      !pending.length && !duplicates && !app.missing.length && !parallelCount,
    )
  if (app.page === 'calendar') return calendarPage()
  const costs = app.active
    .filter((c) => c.next && c.amount < 0)
    .reduce((v, c) => v - c.amount / c.interval, 0)
  const shown = app.active.filter(matchesFilter)
  const archived = shown.filter((c) => !c.next).sort((a, b) => b.end.localeCompare(a.end))
  const archive = archived.length
    ? '<h2 class="subhead">Keine weiteren Zahlungen</h2><section>' +
      archived.map(contractLine).join('') +
      '</section>'
    : ''
  return (
    '<section class="compact">' +
    reviewRow(pending, duplicates, parallelCount) +
    summaryRow(
      'analysis',
      'repeat',
      'Ausgaben für Verträge',
      'Durchschnitt pro Monat',
      '<b>' + fmt(Math.round(costs)) + '</b>',
    ) +
    calendarRow() +
    '</section>' +
    '<div class="flex search sort">' +
    pick(
      'contractOrder',
      { interval: 'Nach Turnus', date: 'Nach Termin', name: 'Nach Name', amount: 'Nach Betrag' },
      app.contractOrder,
    ) +
    pick('contractFilter', contractFilters, app.contractFilter) +
    '</div>' +
    (contractList(shown.filter((c) => c.next)) + archive ||
      '<section>Keine passenden Verträge.</section>')
  )
}

// Names the category that applies without a manual choice.
function contractCategory(cat, payment, id = 'planCat') {
  const detected = payment && category(payment, app.data)
  const automatic = 'Automatisch' + (detected ? ' · ' + labelText(detected) : '')
  return (
    '<label>Vertragskategorie' +
    categoryField(id, cat || '', automatic, { auto: detected || '' }) +
    '</label>'
  )
}

function endField(plan) {
  return (
    field(
      'Vertragsende (optional)',
      'end',
      plan.end || '',
      'type="date" min="1900-01-01" max="9998-12-31"',
    ) +
    '<small>Letzter Vertragstag einschließlich, auch in der Vergangenheit. Ohne Datum läuft der Vertrag weiter.</small>' +
    (plan.end ? btn('clearEnd', 'Kündigung zurücknehmen', 'link') : '')
  )
}

export function manualForm(c) {
  if (!app.data.accounts.length) return notice('Bitte zuerst unter Konten eine Bank verbinden.')
  const plan = c ? app.data.plans[c.id] : {},
    source = plan.source
  modal(
    c ? 'Vertrag bearbeiten' : 'Vertrag hinzufügen',
    field('Zahlungspartner', 'partner', source?.name || '', 'required maxlength="120"') +
      field('Anzeigename (optional)', 'title', plan.title || '', 'maxlength="120"') +
      '<label>Konto' +
      pick('account', options(app.data.accounts), source?.account) +
      '</label>' +
      '<label>Zahlungsrichtung' +
      pick('direction', { out: 'Ausgabe', in: 'Einnahme' }, source?.amount > 0 ? 'in' : 'out') +
      '</label>' +
      field(
        'Betrag in €',
        'planned',
        source ? (plan.amount / 100).toFixed(2).replace('.', ',') : '',
        'required inputmode="decimal"',
      ) +
      field(
        'Erster Zahlungstermin',
        'start',
        plan.start || day(app.today, 1),
        'required type="date" min="1900-01-01" max="9998-12-31"',
      ) +
      '<label>Intervall' +
      pick('interval', periods, c?.interval || 1) +
      '</label>' +
      contractCategory(plan.cat, c?.rows[0] || source) +
      endField(plan) +
      '<p>Buchungen mit gleichem Partner, Konto und gleicher Richtung zählen zu dieser Serie. Der Kontostand bleibt unverändert.</p>' +
      (c ? btn('removePlan', 'Vertrag löschen', 'danger') : ''),
    (f) => {
      const amount = cents(f.planned)
      if (amount <= 0) throw Error('Bitte einen positiven Betrag angeben.')
      const record = {
        name: f.partner,
        account: f.account,
        amount: f.direction === 'in' ? amount : -amount,
        start: f.start,
        end: f.end,
        interval: +f.interval,
        cat: f.planCat,
        title: f.title.trim(),
      }
      setContract(app.data, c?.id, record)
      save('Vertrag gespeichert')
    },
  )
  if (c)
    $('[data-act="removePlan"]').onclick = () =>
      modal(
        'Vertrag löschen?',
        '<p>Die Planung entfällt. Alle bisherigen Buchungen bleiben erhalten.</p>',
        () => {
          for (const r of app.data.rows) if (r.contractId === c.id) delete r.contractId
          delete app.data.plans[c.id]
          if (c.rows.length) app.data.cycles[c.id] = 0
          else delete app.data.cycles[c.id]
          save('Vertrag gelöscht')
        },
        'Löschen',
      )
}

// One booking in the contract dialog. The date opens the booking, the side button changes
// whether it belongs to the contract. Changes apply only when the dialog is saved.
function paymentLine(r, state, showAccount, owner) {
  const i = app.data.rows.indexOf(r)
  const action =
    state === 'removed'
      ? ['restore', 'Wieder zuordnen', 'plus']
      : state === 'candidate'
        ? ['take', 'Diesem Vertrag zuordnen', 'plus']
        : ['drop', 'Aus dem Vertrag entfernen', 'close']
  const note = { added: 'Wird zugeordnet', removed: 'Wird entfernt' }[state]
  // Candidates name partner, account and the contract they belong to so far on one line.
  const details = [
    state === 'candidate' && owner !== r.name && r.name,
    showAccount && account(r.account).name,
    owner && 'Vertrag ' + owner,
  ].filter(Boolean)
  return (
    '<div class="contractPayment" data-state="' +
    state +
    '">' +
    // No data-act: the contract dialog opens the booking itself, so it can lead back.
    '<button type="button" class="row" data-pay="open-' +
    i +
    '">' +
    '<span>' +
    date(r.date, { dateStyle: 'medium' }) +
    (details.length ? '<small>' + esc(details.join(' · ')) + '</small>' : '') +
    (note ? '<small class="paymentNote">' + note + '</small>' : '') +
    '</span><b>' +
    fmt(r.amount) +
    '</b></button>' +
    '<button type="button" class="gear" data-pay="' +
    action[0] +
    '-' +
    i +
    '" aria-label="' +
    action[1] +
    '" title="' +
    action[1] +
    '">' +
    icon(action[2]) +
    '</button></div>'
  )
}

// Bookings that could join the contract: same direction, not yet part of it.
function paymentCandidates(c, taken, query) {
  const owners = new Map()
  for (const x of [...app.active, ...app.suggestions])
    if (x !== c) for (const r of x.rows) owners.set(r, x.name)
  const partner = c.rows[0]?.name.toLowerCase()
  const list = app.data.rows.filter(
    (r) =>
      r.amount &&
      Math.sign(r.amount) === Math.sign(c.amount) &&
      !r.transfer &&
      r.date <= app.today &&
      !taken.has(r) &&
      (!query || matchesSearch(r, [r.name, r.note || '', r.memo || ''].join(' '), query)),
  )
  // Without a search the closest amounts of the same partner come first.
  const score = (r) =>
    (r.name.toLowerCase() === partner ? 0 : 1) * 1e9 +
    Math.abs(Math.abs(r.amount) - Math.abs(c.amount))
  list.sort(query ? (a, b) => b.date.localeCompare(a.date) : (a, b) => score(a) - score(b))
  return list.slice(0, query ? 20 : 6).map((r) => [r, owners.get(r)])
}

// The bookings section of the contract dialog with its pending changes.
function paymentEditor(c, pending = {}) {
  // Rows can be replaced while a booking is open. Only changes to rows that still exist remain.
  const current = (list = []) => list.filter((r) => app.data.rows.includes(r))
  const removed = new Set(current(pending.removed)),
    added = current(pending.added)
  const draw = () => {
    const box = $('.contractPayments')
    const list = [...c.rows, ...added].sort((a, b) => b.date.localeCompare(a.date))
    const showAccount = list.some((r) => r.account !== c.account)
    box.innerHTML = list
      .map((r) =>
        paymentLine(
          r,
          added.includes(r) ? 'added' : removed.has(r) ? 'removed' : 'kept',
          showAccount,
        ),
      )
      .join('')
    $('.contractCount').textContent = list.length - removed.size
    const query = $('#contractSearch').value.trim()
    const found = paymentCandidates(c, new Set(list), query)
    $('.contractCandidates').innerHTML = found.length
      ? found.map(([r, owner]) => paymentLine(r, 'candidate', true, owner)).join('')
      : '<p class="hint">Keine passende Buchung gefunden.</p>'
  }
  dialog.querySelector('form').onclick = (e) => {
    const target = e.target.closest('[data-pay]')
    if (!target) return
    const [act, index] = target.dataset.pay.split('-')
    const r = app.data.rows[+index]
    if (act === 'open')
      return edit(+index, {
        label: 'Zurück zum Vertrag',
        open: () =>
          planForm([...app.active, ...app.suggestions].find((x) => x.id === c.id) || c, {
            removed: [...removed],
            added,
          }),
      })
    if (act === 'take') added.push(r)
    else if (act === 'restore') removed.delete(r)
    else if (added.includes(r)) added.splice(added.indexOf(r), 1)
    else removed.add(r)
    draw()
  }
  $('#contractSearch').oninput = draw
  draw()
  return {
    count: () => c.rows.length + added.length - removed.size,
    apply() {
      // A booking taken from another partner goes back there, any other one leaves the series.
      for (const r of removed) {
        const own = cycleKey({ ...r, name: partnerName(r, app.data) })
        if (r.contractId === c.id && !c.id.startsWith(own)) delete r.contractId
        else r.contractId = 'none'
      }
      for (const r of added) r.contractId = c.id
    },
  }
}

export function planForm(c, pending) {
  const plan = app.data.plans[c.id] || {}
  if (plan.source) return manualForm(c)
  const { level, reason } = recognitionInfo(c)
  modal(
    c.uncertain ? 'Vertrag prüfen' : 'Vertrag bearbeiten',
    '<div class="contractHead"><div><strong>' +
      esc(c.rows[0].name) +
      '</strong><small>' +
      esc(account(c.account).name) +
      '</small></div><strong class="confidenceLevel" data-level="' +
      level +
      '">' +
      level +
      '</strong><p>' +
      esc(reason) +
      (c.uncertain ? ' Erst nach Bestätigung eingeplant.' : '') +
      (c.recognition ? ' ' + esc(c.recognition) : '') +
      (c.possibleOwner
        ? ' Mögliche Eigenzahlung. Mit „Kein Vertrag“ lehnst du den Vorschlag ab.'
        : '') +
      '</p></div>' +
      '<h3 class="contractSection">Buchungen (<span class="contractCount"></span>)</h3>' +
      '<div class="contractPayments"></div>' +
      '<details class="contractAdd"><summary>' +
      icon('plus') +
      'Buchung hinzufügen</summary>' +
      '<input id="contractSearch" type="search" autocomplete="off" placeholder="Name, Betrag, Datum …" aria-label="Buchungen zum Hinzufügen suchen">' +
      '<div class="contractCandidates"></div></details>' +
      '<h3 class="contractSection">Planung</h3>' +
      field('Anzeigename', 'title', c.name, 'required maxlength="200"') +
      contractCategory(plan.cat, c.rows[0]) +
      '<div class="contractGrid"><label>Intervall' +
      pick('interval', periods, c.interval) +
      '</label>' +
      field(
        'Tag im Monat',
        'dom',
        plan.dom || '',
        'type="number" min="1" max="31" placeholder="automatisch"',
      ) +
      '</div>' +
      field(
        'Planbetrag in €',
        'planned',
        plan.amount ? (plan.amount / 100).toFixed(2).replace('.', ',') : '',
        'inputmode="decimal" placeholder="automatisch · ' + fmt(Math.abs(c.amount)) + '"',
      ) +
      endField(plan) +
      btn('rejectPlan', 'Kein Vertrag', 'danger'),
    (f) => {
      const amount = f.planned ? Math.abs(cents(f.planned)) : 0
      if (f.planned && !amount)
        throw Error('Bitte einen Betrag größer als null angeben oder das Feld leeren.')
      if (!f.title.trim()) throw Error('Bitte einen Anzeigenamen angeben.')
      if (!payments.count())
        throw Error(
          'Ein Vertrag braucht mindestens eine Buchung. Mit „Kein Vertrag“ lehnst du ihn ab.',
        )
      payments.apply()
      app.data.plans[c.id] = {
        amount,
        end: f.end,
        dom: +f.dom,
        title: f.title.trim(),
        cat: f.planCat,
      }
      app.data.cycles[c.id] = +f.interval
      save('Vertrag gespeichert')
    },
    c.manual ? 'Speichern' : 'Speichern und Vertrag bestätigen',
  )
  const payments = paymentEditor(c, pending)
  $('[data-act="rejectPlan"]').onclick = () => rejectContract(c)
}
