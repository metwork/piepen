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
  day,
  monthlyCosts,
  scheduledPayments,
  paymentKey,
  irregular,
  sum,
} from '../../shared/engine.mjs'
import { labelText, shopLine } from './categories.mjs'
import { categoryField } from './category-picker.mjs'
import { dueState, endState, planForm, rejectContract } from './contract-dialog.mjs'
import { $, btn, date, esc, field, fmt, icon, modal, pick } from './dom.mjs'
import { account, app } from './state.mjs'
import { save } from './sync.mjs'
import { paymentRows } from './transactions.mjs'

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
  const status = c.end
    ? '<small class="endDate">' + endState(c) + date(c.end, { dateStyle: 'medium' }) + '</small>'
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
            ? ' · ' + dueState(c) + date(c.next)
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
              contractCategory('planCat' + i, plan.cat, c.rows[0]) +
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
      'fixed',
      'repeat',
      'Ausgaben für Verträge',
      'Durchschnitt pro Monat',
      '<b>' + fmt(monthlyCosts(app.active)) + '</b>',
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
function contractCategory(id, cat, payment) {
  const detected = payment && category(payment, app.data)
  const automatic = 'Automatisch' + (detected ? ' · ' + labelText(detected) : '')
  return (
    '<label>Vertragskategorie' +
    categoryField(id, cat || '', automatic, { auto: detected || '' }) +
    '</label>'
  )
}
