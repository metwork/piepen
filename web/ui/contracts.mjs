// The page with all contracts, the lines above them and the calendar of their payments.
import { recognitionReason } from '../../shared/contracts.mjs'
import { distinctBillingDays, duplicateContracts, missingDebits } from '../../shared/forecast.mjs'
import {
  category,
  day,
  irregular,
  monthlyCosts,
  scheduledPayments,
  special,
  sum,
} from '../../shared/engine.mjs'
import { shopLine, shopTitle } from './categories.mjs'
import { dueState, endState } from './contract-dialog.mjs'
import { reviewPage } from './contract-review.mjs'
import { btn, date, esc, fmt, icon, pick } from './dom.mjs'
import { app } from './state.mjs'
import { paymentRows } from './transactions.mjs'

export const periods = {
  1: 'Monatlich',
  2: 'Alle zwei Monate',
  3: 'Vierteljährlich',
  6: 'Halbjährlich',
  12: 'Jährlich',
}
// Buttons name a contract by its place among the planned ones and the suggestions after them.
const listed = () => [...app.active, ...app.suggestions]
export const contractAt = (index) => listed()[index]
export const placeOf = (c) => listed().indexOf(c)

// While a contract is reviewed its line says why it may be one. In the other lists only those that
// nobody has confirmed are marked.
export function contractLine(c) {
  const reviewed = app.page === 'review'
  const about = [
    esc(category(c, app.data)),
    // Confirming it confirms the rhythm as well, which the date alone does not tell.
    reviewed && (!c.next || c.interval !== 1) && periods[c.interval],
    c.next && dueState(c) + date(c.next),
    c.variable && 'variabel',
  ].filter(Boolean)
  return btn(
    'plan-' + placeOf(c),
    shopLine(c) +
      '<small>' +
      about.join(' · ') +
      '</small>' +
      (reviewed
        ? '<small class="reason">' + esc(recognitionReason(c)) + '</small>'
        : c.manual
          ? ''
          : '<small class="unconfirmed">Nicht bestätigt</small>') +
      (c.end
        ? '<small class="endDate">' +
          endState(c) +
          date(c.end, { dateStyle: 'medium' }) +
          '</small>'
        : '') +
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

// What the contracts bring in the next 90 days. Reservations of the bank belong to the bookings.
export const contractPayments = () =>
  scheduledPayments(app.data, app.today, day(app.today, 90), app.active).filter((r) => !r.pending)
function calendarPage() {
  const payments = contractPayments()
  const months = [...new Set(payments.map((r) => r.date.slice(0, 7)))]
  return (
    months
      .map(
        (month) =>
          '<section><h2>' +
          date(month + '-01', { month: 'long', year: 'numeric' }) +
          '</h2>' +
          paymentRows(
            payments.filter((r) => r.date.startsWith(month)),
            { weekday: true },
          ) +
          '</section>',
      )
      .join('') || '<section><p>In den nächsten 90 Tagen ist keine Zahlung geplant.</p></section>'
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
      ? [duplicates && 'Mögliche Doppelverträge', app.missing.length && 'Ausgebliebene Abbuchungen']
          .filter(Boolean)
          .join(' · ')
      : parallelCount
        ? 'Namen und Kategorien zuordnen'
        : pending
            .slice(0, 3)
            .map((c) => esc(shopTitle(c)))
            .join(' · '),
  )
}
function calendarRow() {
  const first = contractPayments().find((c) => !c.excluded)
  if (!first && !app.active.some((c) => c.next)) return ''
  return summaryRow(
    'calendar',
    'calendar',
    'Vertragskalender',
    first
      ? (first.date < app.today ? 'Überfällig seit ' : 'Nächste Zahlung ') +
          (first.date === app.today ? 'heute' : date(first.date)) +
          ' · ' +
          esc(shopTitle(first))
      : 'Nächste 90 Tage',
  )
}

const contractFilters = {
  all: 'Alle Verträge',
  confirmed: 'Bestätigt',
  auto: 'Nicht bestätigt',
  increase: 'Preiserhöhungen',
  cancelled: 'Gekündigt',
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
const lines = (list) => '<section class="compact">' + list.map(contractLine).join('') + '</section>'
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
        '</div>' +
        lines(part)
      if (app.contractOrder !== 'date')
        list.sort((a, b) =>
          app.contractOrder === 'name'
            ? shopTitle(a).localeCompare(shopTitle(b), 'de')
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
  app.suggestions = irregular(app.data, app.today, app.active)
  if (app.page === 'review') return reviewPage()
  if (app.page === 'calendar') return calendarPage()
  const duplicates = app.contractPairs.filter((pair) => !distinctBillingDays(...pair)).length
  const pending = [
    ...app.suggestions.filter((c) => c.possibleOwner),
    ...app.suggestions.filter((c) => !c.possibleOwner),
    ...app.active.filter((c) => !c.manual),
  ]
  const shown = app.active.filter(matchesFilter)
  const archived = shown.filter((c) => !c.next).sort((a, b) => b.end.localeCompare(a.end))
  return (
    '<section class="compact">' +
    reviewRow(pending, duplicates, app.contractPairs.length - duplicates) +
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
    (contractList(shown.filter((c) => c.next)) +
      (archived.length
        ? '<h2 class="subhead">Keine weiteren Zahlungen</h2>' + lines(archived)
        : '') || '<section>Keine passenden Verträge.</section>')
  )
}
