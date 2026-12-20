import {
  accuracy,
  available,
  coverage,
  day,
  payments,
  paymentStart,
  forecast,
  month,
  monthlyGroups,
  projected,
  review,
  sum,
} from '../../shared/engine.mjs'
import { chart, dayItems } from './chart.mjs'
import { btn, date, esc, fmt, icon, options, panel, pick, signed } from './dom.mjs'
import { app } from './state.mjs'
import { byKind, kindKey, rows, paymentRows } from './transactions.mjs'

export function overview() {
  const kinds = new Set(app.data.accounts.map(kindKey))
  const groups = Object.entries(byKind)
    .map(([id, title]) => {
      const list = app.data.accounts.filter((a) => kindKey(a) === id)
      if (!list.length) return ''
      const line = (key, name, balance, symbol) =>
        btn(
          'ledger-' + key,
          '<span class="badge">' +
            icon(symbol) +
            '</span><span>' +
            esc(name) +
            '</span><b class="' +
            (balance >= 0 ? 'green' : 'negative') +
            '">' +
            fmt(balance) +
            '</b>',
          'row',
        )
      return (
        '<details class="accounts" open><summary>' +
        title +
        icon('down') +
        '</summary><section>' +
        (list.length > 1
          ? line(
              id,
              id === '@saving' ? 'Alle Sparkonten' : 'Alle täglichen Konten',
              list.reduce((v, a) => v + a.balance, 0),
              'list',
            )
          : '') +
        list.map((a) => line(a.id, a.name, a.balance, 'Konten')).join('') +
        '</section></details>'
      )
    })
    .join('')
  return (
    summary() +
    '<div class="homeGrid"><div>' +
    groups +
    (kinds.size > 1
      ? '<section class="totals">' +
        btn(
          'goto-Buchungen',
          'Gesamtsumme<b>' + fmt(app.data.balance) + '</b>' + icon('right'),
          'row',
        ) +
        '</section>'
      : '') +
    '<div class="manageBar">' +
    btn('goto-Konten', 'Konten verwalten', 'link') +
    (app.bankReady && app.links.length
      ? btn('connect', icon('plus') + 'Konto hinzufügen', 'link')
      : '') +
    '</div></div>' +
    '<div>' +
    panel('Letzte Buchungen', 'Buchungen', rows(app.data.rows.slice(0, 5))) +
    panel(
      'Anstehende Zahlungen',
      'Kalender',
      paymentRows(
        payments(app.data, app.today, day(app.today, 90), app.active)
          .filter((c) => !c.excluded && c.amount < 0)
          .slice(0, 5),
      ) || '<p>Keine anstehenden Abbuchungen in den nächsten 90 Tagen.</p>',
    ) +
    '</div></div>'
  )
}

export function statistic() {
  const start = month(app.today, app.monthOffset, 1),
    end = day(month(start, 1), -1)
  const groups = monthlyGroups(app.data.rows, app.active, start, end)
  const expected =
    app.monthOffset === 0
      ? payments(app.data, app.today, end, app.active).filter(
          (r) => r.amount > 0 && !r.excluded && r.date >= start,
        )
      : []
  const income = sum(groups[0]),
    spent = -sum(groups[1]) - sum(groups[2])
  const max = Math.max(income, spent, 1)
  const bar = (title, v, cl) =>
    '<div class="bar ' +
    cl +
    '"><i style="width:' +
    (app.hidden ? 100 : (v / max) * 100) +
    '%"></i>' +
    title +
    '<b>' +
    fmt(Math.abs(v)) +
    '</b></div>'
  const names = ['Einnahmen', 'Verträge', 'Sonstige Ausgaben', 'Umbuchungen']
  const choice =
    btn('older', '‹') +
    '<b>' +
    date(start, { month: 'long', year: 'numeric' }) +
    '</b><button data-act="newer" ' +
    (app.monthOffset === 0 ? 'disabled' : '') +
    '>›</button>'
  return (
    (app.monthOffset === 0 ? summary(true) : '') +
    '<section><div class="flex calendarNav">' +
    choice +
    '</div>' +
    bar('Einnahmen', income, 'green') +
    bar('Ausgaben', spent, 'negative') +
    '<div class="flex net">Monatssaldo<strong>' +
    fmt(income - spent) +
    '</strong></div></section><h2 class="subhead">Im Detail</h2><section>' +
    groups
      .map((list, i) =>
        btn(
          'detail-' + i,
          (i === 0 && expected.length
            ? '<span>' +
              names[i] +
              '<small>Noch erwartet: ' +
              fmt(sum(expected)) +
              '</small></span>'
            : names[i]) +
            '<b>' +
            (i === 3 ? list.length + ' ausgeschlossen' : fmt(sum(list))) +
            '</b>' +
            icon('right'),
          'row',
        ),
      )
      .join('') +
    '</section>' +
    (app.detail !== ''
      ? '<section><h2>' +
        names[app.detail] +
        '</h2>' +
        (Number(app.detail) === 0 && expected.length
          ? '<h3 class="dayHead"><span>Erwartet</span></h3>' +
            paymentRows(expected) +
            '<h3 class="dayHead"><span>Gebucht</span></h3>'
          : '') +
        rows(groups[app.detail]) +
        '</section>'
      : '') +
    '<p>Der Monatssaldo umfasst nur gebuchte Umsätze ohne interne Umbuchungen. Erwartete Einnahmen sind nicht enthalten.</p>'
  )
}

export function projection() {
  const data = projected(app.data, app.scope)
  if (data === app.data) app.scope = ''
  const result = forecast(data, app.today, app.horizon, app.mode, paymentStart(app.data, app.today))
  const { points, days, spread } = result
  const { low, first } = coverage(data.balance, points)
  const label = first
    ? first.date
      ? 'Unter null ab ' + date(first.date)
      : 'Heute unter null'
    : 'Durchgehend gedeckt'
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
  const explanation =
    app.mode === 'fixed'
      ? 'Nur regelmäßige Einnahmen und Ausgaben.'
      : (app.mode === 'safe'
          ? 'Geschätzte Ausgaben um ' + Math.round(spread * 100) + ' % erhöht. '
          : '') +
        'Die Schattierung zeigt die Spanne bei ±' +
        Math.round(spread * 100) +
        ' % Alltagskosten. Sie ist eine Orientierung, kein Konfidenzintervall. ' +
        days +
        ' Tage Datenbasis.'
  const start = app.calendarPage * 7,
    week = points.slice(start, start + 7)
  const calendar = week
    .map(
      (p) =>
        '<details class="dayrow" ' +
        (p.events.length ? 'open' : '') +
        '><summary><span>' +
        date(p.date, { weekday: 'short', day: 'numeric', month: 'short' }) +
        (p.events.some((e) => e.salary) ? ' · Gehalt' : '') +
        '</span><b>' +
        fmt(p.balance) +
        '</b></summary>' +
        dayItems(p) +
        '</details>',
    )
    .join('')
  const controls =
    '<div class="flex calendarNav"><button data-act="prevWeek" aria-label="Vorherige Woche" ' +
    (!start ? 'disabled' : '') +
    '>‹</button><b>' +
    date(week[0].date) +
    ' – ' +
    date(week.at(-1).date) +
    '</b><button data-act="nextWeek" aria-label="Nächste Woche" ' +
    (start + 7 >= app.horizon ? 'disabled' : '') +
    '>›</button></div>'
  return (
    '<section><div class="flex search">' +
    pick('scope', { '': 'Gesamtvermögen', ...options(app.data.accounts) }, app.scope) +
    pick('horizon', { 30: '30 Tage', 60: '60 Tage', 90: '90 Tage' }, app.horizon) +
    '</div><div class="segments">' +
    scenarios +
    '</div><div class="muted">Erwartet am ' +
    date(points.at(-1).date) +
    '</div><div class="amount">' +
    fmt(points.at(-1).balance) +
    '</div>' +
    '<div class="plotkey"><span>Ausgabe</span><span>Einnahme</span><span>Tiefster Stand</span>' +
    (salary
      ? '<span>Gehalt am ' + date(salary.events.find((e) => e.salary).date) + '</span>'
      : '') +
    '</div>' +
    chart(app.horizon, true, data, result) +
    '<div class="cover"><b>' +
    label +
    '</b><p>Tiefster Stand ' +
    fmt(low.balance) +
    ' · ' +
    (low.date ? date(low.date) : 'heute') +
    '</p></div>' +
    '<p>Startsaldo ' +
    fmt(data.balance) +
    ' · Alltag insgesamt ' +
    fmt(Math.abs(points.reduce((v, p) => v + p.variable, 0))) +
    '. ' +
    explanation +
    ' Interne Umbuchungen sind nicht eingeplant.</p></section>' +
    (points[0].events.some((r) => r.date <= app.today)
      ? '<p>Der erste Prognosetag enthält auch überfällige und heute fällige Zahlungen.</p>'
      : '') +
    '<section><h2>Zahlungskalender</h2><p>Tippe auf einen Tag für die Einzelposten. Rechts steht der erwartete Tagesendsaldo.</p>' +
    controls +
    calendar +
    '</section>' +
    '<section><h2>Regelmäßige Buchungen</h2>' +
    (paymentRows(points.flatMap((p) => p.events)) || '<p>Keine Termine.</p>') +
    '</section>' +
    (!app.scope ? reviewPanel() : '')
  )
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

function reviewPanel() {
  const { count, open, comparison: c } = review(app.data, app.today)
  const unknown = open.sort((a, b) => a.amount - b.amount)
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
          ' erwarteten regelmäßigen Zahlungen wurden beim gleichen Partner innerhalb von vier Tagen gebucht.'
        : 'Keine abschließend prüfbaren regelmäßigen Zahlungen.') +
      '</p><p>Rückrechnung mit heutigen Regeln, ' +
      c.days +
      ' Tagen Vorgeschichte und dem aus den Umsätzen rekonstruierten Startsaldo. Die letzten vier Tage bleiben beim Terminvergleich offen. Fehlende Umsätze können das Ergebnis verzerren.</p>'
    : '<p>Für den Prognosevergleich braucht Piepen mindestens 30 Tage Vorgeschichte vor dem Prüfzeitraum.</p>'
  return (
    '<section class="review"><div class="flex"><h2>Prognosevergleich</h2>' +
    btn('goto-Verträge', 'Verträge prüfen ' + icon('right'), 'link') +
    '</div><p>' +
    (count
      ? count -
        open.length +
        ' von ' +
        count +
        ' Ausgaben der letzten 30 Tage haben eine konkrete Kategorie.'
      : 'Keine Ausgaben in diesem Zeitraum.') +
    '</p>' +
    (unknown.length
      ? '<h3>Sonstiges · ' +
        fmt(-sum(open)) +
        '</h3><p>Wähle eine Buchung aus, um die Kategorie zu ändern. Die höchsten Beträge stehen oben.</p>' +
        rows(unknown)
      : '') +
    savedAccuracy() +
    audit +
    '</section>'
  )
}

export function analysisTabs() {
  return (
    '<div class="segments" role="group" aria-label="Bereiche der Analysen">' +
    Object.entries({ Analysen: 'Überblick', Statistik: 'Statistik', Prognose: 'Prognose' })
      .map(
        ([page, title]) =>
          '<button type="button" data-act="goto-' +
          page +
          '"' +
          (page === app.page ? ' aria-current="page"' : '') +
          '>' +
          title +
          '</button>',
      )
      .join('') +
    '</div>'
  )
}

function summary(expanded = false) {
  const v = available(app.data, app.today)
  const until = app.data.availableUntil === 'month' ? 'Monatsende' : 'Gehalt'
  const title = 'Verfügbar bis ' + (until === 'Gehalt' ? 'zum Gehalt' : 'Monatsende')
  const missing =
    'Kein Gehaltseingang erkannt. Wähle in den Einstellungen den Kalendermonat oder ordne eine Buchung der Kategorie Gehalt zu.'
  const totalIncome = v ? v.income + v.incoming : 0
  const remaining = !v
    ? 'Zeitraum wählen'
    : !v.days
      ? 'Gehalt ausstehend'
      : v.days + ' ' + (v.days === 1 ? 'Tag' : 'Tage')
  const content =
    '<span class="flex"><b>' +
    title +
    '</b><span>' +
    remaining +
    icon('right') +
    '</span></span>' +
    '<span class="freeValue"><strong>' +
    (v ? fmt(v.free) : '–') +
    '</strong></span>' +
    (v
      ? '<span class="meter' +
        (!app.hidden && v.free < 0 ? ' deficit' : '') +
        '"><i style="width:' +
        (app.hidden || !totalIncome ? 0 : Math.max(0, (v.free / totalIncome) * 100)) +
        '%"></i></span>'
      : '<small>' + missing + '</small>')
  if (!expanded) return btn('goto-Statistik', content, 'summaryCard')
  const line = (label, items, planned = false) => {
    const total = '<span>' + label + '</span><b>' + fmt(sum(items)) + '</b>'
    if (!items.length) return '<div class="periodEmpty">' + total + '</div>'
    return (
      '<details class="periodBreakdown"><summary>' +
      total +
      icon('down') +
      '</summary>' +
      (planned ? paymentRows(items) : rows(items)) +
      '</details>'
    )
  }
  const breakdown = v
    ? [
        line(
          'Gebuchte Einnahmen',
          v.booked.filter((r) => r.amount > 0),
        ),
        line(
          'Erwartete Einnahmen',
          v.expected.filter((r) => r.amount > 0 && !r.overdue),
          true,
        ),
        ...(v.expected.some((r) => r.amount > 0 && r.overdue)
          ? [
              line(
                'Überfällige Einnahmen',
                v.expected.filter((r) => r.amount > 0 && r.overdue),
                true,
              ),
            ]
          : []),
        line(
          'Gebuchte Ausgaben',
          v.booked.filter((r) => r.amount < 0),
        ),
        line(
          'Ausstehende Abbuchungen',
          v.expected.filter((r) => r.amount < 0 && !r.overdue),
          true,
        ),
        line(
          'Überfällige Abbuchungen',
          v.expected.filter((r) => r.amount < 0 && r.overdue),
          true,
        ),
      ].join('')
    : ''
  return (
    '<section><h2>' +
    title +
    '</h2>' +
    (v
      ? '<p>' +
        date(v.start) +
        ' – ' +
        date(v.days ? day(v.date, -1) : app.today) +
        (until === 'Gehalt'
          ? v.days
            ? ' · bis zum erwarteten Gehalt'
            : ' · Gehalt ausstehend'
          : '') +
        '</p>' +
        breakdown +
        '<div class="flex net">Verfügbar<strong>' +
        fmt(v.free) +
        '</strong></div>' +
        (v.excluded.length
          ? '<details class="periodBreakdown"><summary><span>Ausgeschlossene Termine</span><b>' +
            v.excluded.length +
            '</b>' +
            icon('down') +
            '</summary>' +
            paymentRows(v.excluded) +
            '</details>'
          : '')
      : '<p>' + missing + '</p>') +
    btn('settings', 'Zeitraum ändern', 'link') +
    '</section>'
  )
}
