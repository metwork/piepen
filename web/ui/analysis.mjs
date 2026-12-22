import { budgetDate } from '../../shared/purchases.mjs'
import {
  accuracy,
  available,
  pastPeriod,
  salaryStarts,
  freeShare,
  coverage,
  day,
  scheduledPayments,
  pendingRows,
  paymentStart,
  forecast,
  month,
  statementGroups,
  projected,
  review,
  sum,
} from '../../shared/engine.mjs'
import { chart, dayItems } from './chart.mjs'
import { btn, date, esc, fmt, icon, options, panel, pick, signed } from './dom.mjs'
import { app } from './state.mjs'
import { accountBadge } from './bank-icons.mjs'
import { byKind, kindKey, rows, paymentRows } from './transactions.mjs'

export function overview() {
  const kinds = new Set(app.data.accounts.map(kindKey))
  const groups = Object.entries(byKind)
    .map(([id, title]) => {
      const list = app.data.accounts.filter((a) => kindKey(a) === id)
      if (!list.length) return ''
      const line = (key, name, balance, symbol, item) =>
        btn(
          'ledger-' + key,
          ((item && accountBadge(item.id)) || '<span class="badge">' + icon(symbol) + '</span>') +
            '<span>' +
            esc(name) +
            (item?.partial ? '<small style="display:block">Teilweise synchronisiert</small>' : '') +
            '</span><b class="' +
            (balance >= 0 ? 'green' : 'negative') +
            '">' +
            (item?.balanceAt === null ? '–' : fmt(balance)) +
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
        list.map((a) => line(a.id, a.name, a.balance, 'accounts', a)).join('') +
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
          'goto-transactions',
          'Gesamtsumme<b>' + fmt(app.data.balance) + '</b>' + icon('right'),
          'row',
        ) +
        '</section>'
      : '') +
    '<div class="manageBar">' +
    btn('goto-accounts', 'Konten verwalten', 'link') +
    (app.bankReady && app.links.length
      ? btn('connect', icon('plus') + 'Konto hinzufügen', 'link')
      : '') +
    '</div></div>' +
    '<div>' +
    panel('Letzte Buchungen', 'transactions', rows(app.data.rows.slice(0, 5))) +
    panel(
      'Anstehende Zahlungen',
      'calendar',
      paymentRows(
        scheduledPayments(app.data, app.today, day(app.today, 90), app.active)
          .filter((c) => !c.excluded && c.amount < 0)
          .slice(0, 5),
      ) || '<p>Keine anstehenden Abbuchungen in den nächsten 90 Tagen.</p>',
    ) +
    '</div></div>'
  )
}

export function statistic() {
  const s = app.data,
    current = app.monthOffset === 0
  const now = available(s, app.today)
  const v = current ? now : null
  // The current period and the ones before it follow the "Verfügbar" setting.
  const starts = salaryStarts(s, app.today)
  const period = (offset) => {
    if (offset) return pastPeriod(starts, app.today, offset)
    if (!now) return { start: month(app.today, 0, 1), end: app.today }
    return { start: now.start, end: now.days ? day(now.date, -1) : app.today }
  }
  // A period is named after the month most of it falls in.
  const title = (start) => date(day(start, 14), { month: 'long', year: 'numeric' })
  const salaryPeriods = !!starts
  const { start, end } = period(app.monthOffset)
  const posted = s.rows.filter(
    (r) => budgetDate(r) >= start && budgetDate(r) <= end && budgetDate(r) <= app.today,
  )
  const history = Array.from({ length: 6 }, (_, i) => {
    const { start: from, end: to } = period(app.monthOffset + i - 5)
    const d = day(from, 14)
    const items = s.rows.filter(
      (r) =>
        !r.transfer && budgetDate(r) >= from && budgetDate(r) <= to && budgetDate(r) <= app.today,
    )
    const n = sum(items)
    return (
      '<button data-act="historyMonth-' +
      (5 - i) +
      '" class="' +
      (n < 0 ? 'negative' : 'green') +
      '"><small>' +
      date(d, { month: 'short' }) +
      '</small><b>' +
      (items.length ? fmt(n) : '–') +
      '</b></button>'
    )
  }).join('')
  const nav =
    '<div class="flex calendarNav">' +
    btn('older', '‹') +
    '<b>' +
    title(start) +
    '</b><button data-act="newer" ' +
    (current ? 'disabled' : '') +
    '>›</button></div>'
  const pastHolds = current
    ? []
    : pendingRows(s, app.today).filter(
        (r) => (r.purchaseDate || r.reservedOn) && budgetDate(r) >= start && budgetDate(r) <= end,
      )
  const groups = statementGroups(s, app.active, posted, v?.expected || pastHolds, v?.excluded || [])
  const income = sum(groups[0].booked) + sum(groups[0].expected) + sum(groups[0].pending)
  const spent = groups
    .slice(1, 4)
    .reduce((n, g) => n - sum(g.booked) - sum(g.expected) - sum(g.pending), 0)
  const bar = (label, n, cl) =>
    '<div class="bar ' +
    cl +
    '"><i style="width:' +
    (app.hidden ? 100 : (100 * n) / Math.max(1, income, spent)) +
    '%"></i>' +
    label +
    '<b>' +
    fmt(n) +
    '</b></div>'
  const section = (label, items, planned) =>
    items.length
      ? '<details class="bookingStatus"><summary><span>' +
        label +
        '</span><b>' +
        fmt(sum(items)) +
        '</b>' +
        icon('down') +
        '</summary>' +
        (planned ? paymentRows(items) : rows(items)) +
        '</details>'
      : ''
  const detail = groups
    .map(({ name, booked, pending, expected }, i) => {
      const count = booked.length + pending.length + expected.length
      const label =
        i === 4 ? count + ' ausgeschlossen' : fmt(sum(booked) + sum(pending) + sum(expected))
      const title = '<span>' + name + '</span><b>' + label + '</b>'
      if (!count) return '<div class="periodEmpty">' + title + '</div>'
      return (
        '<details class="periodBreakdown"><summary>' +
        title +
        icon('down') +
        '</summary>' +
        section(i === 4 ? 'Interne Umbuchungen' : 'Bereits gebucht', booked, false) +
        section('Vorgemerkt', pending, true) +
        section(i === 4 ? 'Ausgeschlossene Termine' : 'Noch erwartet', expected, true) +
        '</details>'
      )
    })
    .join('')
  return (
    (current && !v ? summary(true) : '') +
    '<section>' +
    nav +
    '<p>' +
    date(start) +
    ' – ' +
    date(end) +
    (v && !v.days ? ' · Gehalt ausstehend' : '') +
    '</p>' +
    bar('Einnahmen', income, 'green') +
    bar('Ausgaben', spent, 'negative') +
    '<div class="flex net">' +
    (v ? 'Frei verfügbar' : pastHolds.length ? 'Saldo inkl. Vormerkungen' : 'Gebuchter Saldo') +
    '<strong class="' +
    (income < spent ? 'negative' : 'green') +
    '">' +
    fmt(income - spent) +
    '</strong></div>' +
    (v?.days
      ? '<p>Ø ' +
        fmt(Math.round(v.free / v.days)) +
        ' pro Tag · ' +
        v.days +
        ' Tage einschließlich heute</p>'
      : '') +
    (v ? btn('settings', 'Zeitraum ändern', 'link') : '') +
    '</section><section><h2>Im Detail</h2>' +
    detail +
    '</section><section><h2>Monatlicher Verlauf</h2><p>Gebuchter Saldo je ' +
    (salaryPeriods ? 'Gehaltszeitraum' : 'Kalendermonat') +
    ' ohne Umbuchungen</p><div class="monthTrail">' +
    history +
    '</div></section>'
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
      ? 'Regelmäßige Zahlungen und Vormerkungen.'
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
    (data.accounts.some(
      (a) => a.pending?.length && ['ITAV', 'CLAV', 'XPCD'].includes(a.balanceType),
    )
      ? ' Bei verfügbarem oder erwartetem Kontostand geht die Prognose davon aus, dass Vormerkungen bereits enthalten sind.'
      : '') +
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
    '<section class="review"><div class="flex"><h2>Prognosevergleich</h2>' +
    btn('goto-contracts', 'Verträge prüfen ' + icon('right'), 'link') +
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
    Object.entries({ analysis: 'Überblick', statistics: 'Statistik', forecast: 'Prognose' })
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
        (app.hidden ? 0 : 100 * freeShare(app.data, app.active, v)) +
        '%"></i></span>'
      : '<small>' + missing + '</small>')
  if (!expanded) return btn('goto-statistics', content, 'summaryCard')
  return (
    '<section><h2>' +
    title +
    '</h2><p>' +
    missing +
    '</p>' +
    btn('settings', 'Zeitraum ändern', 'link') +
    '</section>'
  )
}
