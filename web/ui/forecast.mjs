// The forecast page: expected balance, daily course, payments and how well it fits.
import {
  accuracy,
  containsPending,
  coverage,
  day,
  forecast,
  openAccounts,
  paymentStart,
  projected,
  review,
} from '../../shared/engine.mjs'
import { chart, dayItems } from './chart.mjs'
import { date, fmt, options, pick, signed } from './dom.mjs'
import { fold, plural, stepper } from './figures.mjs'
import { listButton, resetLists } from './insights.mjs'
import { app } from './state.mjs'
import { paymentRows, rows } from './transactions.mjs'

export function forecastPage() {
  resetLists()
  const data = projected(app.data, app.scope)
  if (data === app.data) app.scope = ''
  const result = forecast(data, app.today, app.horizon, app.mode, paymentStart(app.data, app.today))
  const { points, days, spread } = result
  const { low, first } = coverage(data.balance, points)
  const label = first
    ? first.date
      ? 'Unter null ab ' + date(first.date)
      : 'Heute unter null'
    : 'Bleibt im Plus'
  const salary = points.find((p) => p.events.some((e) => e.salary))
  const scenarios = Object.entries({ fixed: 'Fixkosten', real: 'Realistisch', safe: 'Vorsichtig' })
    .map(
      ([v, name]) =>
        '<button type="button" aria-pressed="' +
        (v === app.mode) +
        '" data-act="mode-' +
        v +
        '">' +
        name +
        '</button>',
    )
    .join('')
  const range = Math.round(spread * 100)
  const about = {
    fixed: 'Nur Verträge und bekannte Termine, ohne tägliche Ausgaben',
    real: 'Mit täglichen Ausgaben wie in den letzten ' + days + ' Tagen',
    safe: 'Mit ' + range + ' % höheren täglichen Ausgaben',
  }
  const everyday = 0 - points.reduce((v, p) => v + p.variable, 0)
  const included = data.accounts.some((a) => a.pending?.length && containsPending(a))
  const explanation =
    '<p>Die Prognose beginnt mit deinem Kontostand von ' +
    fmt(data.balance) +
    ' und rechnet alle erwarteten regelmäßigen Zahlungen und Vormerkungen ein. Interne Umbuchungen bleiben außen vor.' +
    (points[0].events.some((r) => r.date <= app.today)
      ? ' Überfällige und heute fällige Zahlungen stehen am ersten Tag.'
      : '') +
    (included
      ? ' Bei verfügbarem oder erwartetem Kontostand sind Vormerkungen vermutlich schon enthalten.'
      : '') +
    '</p>' +
    (app.mode === 'fixed'
      ? ''
      : '<p>Dazu kommen geschätzte Alltagsausgaben von zusammen ' +
        fmt(everyday) +
        ', abgeleitet aus ' +
        days +
        ' Tagen' +
        (app.mode === 'safe' ? ' und um ' + range + ' % erhöht' : '') +
        '. Die Schattierung zeigt die Spanne, falls sie um ' +
        range +
        ' % höher oder niedriger ausfallen.</p>')
  const events = points.flatMap((p) => p.events)
  const start = app.calendarPage * 7,
    week = points.slice(start, start + 7)
  const calendar = week
    .map(
      (p) =>
        '<details class="dayrow"><summary><span>' +
        date(p.date, { weekday: 'short', day: 'numeric', month: 'short' }) +
        dayHint(p) +
        '</span><b>' +
        fmt(p.balance) +
        '</b></summary>' +
        dayItems(p) +
        '</details>',
    )
    .join('')
  const controls = stepper(
    date(week[0].date) + ' – ' + date(week.at(-1).date),
    ['prevWeek', 'Vorherige Woche', !start],
    ['nextWeek', 'Nächste Woche', start + 7 >= app.horizon],
  )
  return (
    '<section><div class="pickPair">' +
    pick('scope', { '': 'Alle Konten', ...options(openAccounts(app.data)) }, app.scope) +
    pick('horizon', { 30: '30 Tage', 60: '60 Tage', 90: '90 Tage' }, app.horizon) +
    '</div><div class="segments">' +
    scenarios +
    '</div><p class="hint modeHint">' +
    about[app.mode] +
    '</p><div class="muted">Erwartet am ' +
    date(points.at(-1).date) +
    '</div><div class="amount">' +
    fmt(points.at(-1).balance) +
    '</div>' +
    chart(app.horizon, data, points) +
    '<div class="plotkey"><span>Ausgabe</span><span>Einnahme</span><span>Tiefster Stand</span>' +
    (salary
      ? '<span>Gehalt am ' + date(salary.events.find((e) => e.salary).date) + '</span>'
      : '') +
    '</div><div class="cover"><b>' +
    label +
    '</b><p>Tiefster Stand ' +
    fmt(low.balance) +
    ' · ' +
    (low.date ? date(low.date) : 'heute') +
    '</p></div>' +
    fold('forecast', 'Wie wird gerechnet?', explanation) +
    '</section><section class="folds">' +
    fold('days', 'Tag für Tag', controls + calendar, 'Erwarteter Kontostand am Ende jedes Tages') +
    fold(
      'payments',
      'Erwartete Zahlungen',
      paymentRows(events) || '<p>Keine Termine.</p>',
      plural(events.length, 'Zahlung', 'Zahlungen') + ' bis ' + date(points.at(-1).date),
    ) +
    (app.scope
      ? ''
      : fold(
          'accuracy',
          'Wie gut passt die Prognose?',
          accuracyPanel(),
          'Vergleich mit früheren Schätzungen',
        )) +
    '</section>'
  )
}

// Names what makes a day stand out in the list.
function dayHint({ events }) {
  const salary = events.some((e) => e.salary)
  const others = events.length - (salary ? 1 : 0)
  return [salary && 'Gehalt', others && plural(others, 'Zahlung', 'Zahlungen')]
    .filter(Boolean)
    .map((text) => '<small> · ' + text + '</small>')
    .join('')
}

function savedAccuracy() {
  const comparisons = accuracy(app.data, app.today)
  if (!comparisons.length)
    return '<p>Sobald eine gespeicherte Prognose für heute vorliegt, siehst du hier den Vergleich.</p>'
  return (
    '<h3>Gespeicherte Prognosen · Realistisch</h3><p>Aktueller Saldo ' +
    fmt(app.data.balance) +
    ' · Differenz gegenüber der damaligen Schätzung</p>' +
    comparisons
      .map(
        (a) =>
          '<div class="dayitem"><span>Vor ' +
          a.n +
          (a.n === 1 ? ' Tag' : ' Tagen') +
          ' · ' +
          fmt(a.estimate) +
          '</span><b>' +
          (app.hidden ? fmt(0) : signed(a.error)) +
          '</b></div>',
      )
      .join('')
  )
}

// How earlier estimates compare with today, and what makes them less reliable.
function accuracyPanel() {
  const { count, open, comparison: c } = review(app.data, app.today, app.contractOf)
  const audit = c
    ? '<h3>Rückrechnung · 30 Tage</h3><p>Vor 30 Tagen hätte Piepen mit ' +
      fmt(c.estimate) +
      ' gerechnet. Tatsächlich sind es ' +
      fmt(app.data.balance) +
      '. Abweichung: ' +
      fmt(Math.abs(app.data.balance - c.estimate)) +
      ' ' +
      (app.data.balance === c.estimate ? '' : app.data.balance > c.estimate ? 'mehr' : 'weniger') +
      '.</p><p>' +
      (c.due
        ? c.hits +
          ' von ' +
          c.due +
          ' erwarteten regelmäßigen Zahlungen wurden beim gleichen Partner innerhalb von vier Tagen gebucht.' +
          (c.hits
            ? ' Mittlere absolute Abweichung pro Treffer ' +
              fmt(Math.round(c.amountError / c.hits)) +
              '.'
            : '')
        : 'Keine abschließend prüfbaren regelmäßigen Zahlungen.') +
      '</p><p>Rückrechnung mit heutigen Regeln, ' +
      c.days +
      ' Tagen Vorgeschichte und dem aus den Umsätzen rekonstruierten Startsaldo. Die letzten vier Tage bleiben beim Terminvergleich offen. Fehlende Umsätze können das Ergebnis verzerren.</p>'
    : '<p>Für den Prognosevergleich braucht Piepen mindestens 30 Tage Vorgeschichte vor dem Prüfzeitraum.</p>'
  return (
    savedAccuracy() +
    audit +
    '<h3>Kategorien</h3><p>' +
    (count
      ? count -
        open.length +
        ' von ' +
        count +
        ' Ausgaben der letzten 30 Tage haben eine konkrete Kategorie.'
      : 'Keine Ausgaben in diesem Zeitraum.') +
    ' Je mehr davon, desto genauer die Schätzung.</p>' +
    (open.length
      ? rows([...open].sort((a, b) => a.amount - b.amount).slice(0, 5)) +
        listButton(
          'Sonstiges',
          'letzte 30 Tage',
          () => review(app.data, app.today, app.contractOf).open,
          'Alle ohne Kategorie anzeigen (' + open.length + ')',
          'link',
        )
      : '')
  )
}
