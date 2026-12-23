// The evaluation overview: one period with its categories, the forecast and a figure for
// every page behind it. Below it the page with the full statement of a period.
import {
  budgetStatus,
  categoryComparison,
  coverage,
  emergencyFund,
  fixedCosts,
  forecast,
  periodStatement,
  savingsHistory,
  sum,
  unusual,
  yearReview,
} from '../../shared/engine.mjs'
import { labelText, paint } from './categories.mjs'
import { sparkline } from './chart.mjs'
import { btn, date, esc, fmt, icon } from './dom.mjs'
import {
  dot,
  euros,
  gauge,
  incomplete,
  percent,
  periodStepper,
  periodTitle,
  restColor,
  restDot,
  splitBar,
} from './figures.mjs'
import { missingSalarySection } from './home.mjs'
import { base, difference, verdict } from './insights.mjs'
import { pages } from './render.mjs'
import { app } from './state.mjs'
import { paymentRows, rows } from './transactions.mjs'

// The name of what is left. Only the current period can still be planned with.
const restTitle = (p) => (p.now ? 'Frei verfügbar' : 'Übrig')

function periodCard() {
  const b = base()
  const p = periodStatement(b, app.monthOffset)
  const line = (label, amount, style = '') =>
    '<span class="' + style + '">' + label + '<b>' + fmt(amount) + '</b></span>'
  return (
    '<section class="periodCard">' +
    periodStepper(b) +
    btn(
      'goto-statistics',
      line('Einnahmen', p.income) +
        line('Ausgaben', 0 - p.spent) +
        (p.saved ? line('Gespart', 0 - p.saved) : '') +
        line(restTitle(p), p.left, 'rest' + (p.left < 0 && !app.hidden ? ' negative' : '')),
      'sumLines',
    ) +
    '<div class="flex"><p class="hint">' +
    (!b.known(app.monthOffset)
      ? incomplete(b)
      : p.expected
        ? 'Mit allen bis ' + date(p.end) + ' erwarteten Zahlungen'
        : '') +
    '</p>' +
    btn('goto-statistics', 'Im Detail ' + icon('right'), 'link') +
    '</div></section>'
  )
}

const shownCategories = 5
function spendingCard() {
  const comparison = categoryComparison(base(), app.monthOffset)
  const { groups, periods, start } = comparison
  app.comparison = groups
  const spent = groups.filter((g) => g.amount)
  // A single category more is shown rather than summed up.
  const top = spent.length > shownCategories + 1 ? spent.slice(0, shownCategories) : spent
  const others = spent.slice(top.length)
  const parts = top.map((g) => [paint(g.name), g.amount])
  if (others.length) parts.push([restColor, sum(others)])
  const row = (g) =>
    btn(
      'compareCategory-' + groups.indexOf(g),
      dot(g.name) +
        '<span>' +
        esc(labelText(g.name)) +
        '</span>' +
        (periods > 1 ? difference(g) : '') +
        '<b>' +
        euros(g.amount) +
        '</b>',
      'row amountRow',
    )
  return (
    '<section class="spendingCard"><div class="flex"><h2>Ausgaben im ' +
    periodTitle(start, { month: 'long' }) +
    '</h2>' +
    btn('goto-spending', 'Alle anzeigen ' + icon('right'), 'link') +
    '</div>' +
    (spent.length
      ? verdict(comparison) +
        splitBar(parts) +
        top.map(row).join('') +
        (others.length
          ? btn(
              'goto-spending',
              restDot +
                '<span>' +
                others.length +
                ' weitere</span><b>' +
                euros(sum(others)) +
                '</b>',
              'row amountRow',
            )
          : '')
      : '<p>Keine Ausgaben im Zeitraum.</p>') +
    '</section>'
  )
}

const forecastDays = 30
function forecastCard() {
  const { points } = forecast(app.data, app.today, forecastDays)
  const { low, first } = coverage(app.data.balance, points)
  return btn(
    'goto-forecast',
    '<span class="tileName">' +
      icon('forecast') +
      'Prognose</span><strong>' +
      euros(points.at(-1).balance) +
      '</strong><small>in ' +
      forecastDays +
      ' Tagen, heute ' +
      euros(app.data.balance) +
      '</small>' +
      sparkline(app.data, forecastDays / 2, points) +
      (first
        ? '<small class="more">' +
          (first.date ? 'Unter null ab ' + date(first.date) : 'Heute unter null') +
          '</small>'
        : '<small>Tiefster Stand ' +
          euros(low.balance) +
          (low.date ? ' am ' + date(low.date) : ' heute') +
          '</small>'),
    'tile forecastTile',
  )
}

function tiles() {
  const b = base()
  const tile = (page, symbol, value, note, extra = '') =>
    btn(
      'goto-' + page,
      '<span class="tileName">' +
        icon(symbol) +
        pages[page] +
        '</span><strong>' +
        value +
        '</strong>' +
        extra +
        '<small>' +
        note +
        '</small>',
      'tile',
    )
  const fund = emergencyFund(b)
  const { rate } = savingsHistory(b)
  const budgets = budgetStatus(b)
  const over = budgets.filter((x) => x.spent > x.limit).length
  const { doubled, high } = unusual(b)
  const found = doubled.length + high.length
  const year = +app.today.slice(0, 4)
  return (
    '<div class="tiles">' +
    (fund.target
      ? tile(
          'reserve',
          'shield',
          // Rounding must not announce a target that is still missed.
          percent(Math.floor(100 * fund.share) / 100),
          fund.missing
            ? euros(fund.saved) + ' von ' + euros(fund.target)
            : 'Ziel ' + euros(fund.target) + ' erreicht',
          gauge(fund.share, fund.missing ? '' : 'full'),
        )
      : tile('reserve', 'shield', '–', 'Noch kein Einkommen erkannt')) +
    tile(
      'savings',
      'in',
      rate === null ? '–' : percent(rate),
      rate === null ? 'Noch kein voller Zeitraum' : 'bleiben üblicherweise übrig',
    ) +
    tile('fixed', 'repeat', euros(fixedCosts(b).total), 'pro Monat für Verträge') +
    (budgets.length
      ? tile(
          'budgets',
          'tag',
          (over || budgets.length) + ' von ' + budgets.length,
          over ? 'überschritten' : 'eingehalten',
        )
      : tile('budgets', 'tag', '–', 'Noch keins festgelegt')) +
    tile('unusual', 'eye', found || 'Keine', 'in den letzten 30 Tagen') +
    tile('year', 'calendar', euros(yearReview(b, year).spent), year + ' ausgegeben') +
    '</div>'
  )
}

export function analysisPage() {
  return '<div class="hub">' + periodCard() + spendingCard() + forecastCard() + tiles() + '</div>'
}

// The statement of one period with every booking behind it.
export function statementPage() {
  const b = base()
  const offset = app.monthOffset
  const p = periodStatement(b, offset)
  const { now } = p
  const whole = Math.max(1, p.income, p.spent, p.saved)
  const bar = (label, amount, style) =>
    '<div class="bar ' +
    style +
    '"><i style="width:' +
    (app.hidden ? 100 : (100 * amount) / whole) +
    '%"></i>' +
    label +
    '<b>' +
    fmt(amount) +
    '</b></div>'
  const part = (label, items, planned) =>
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
  const detail = p.groups
    .map(({ name, booked, pending, expected }, i) => {
      const ignored = i === 4
      const all = [...booked, ...pending, ...expected]
      const title =
        '<span>' +
        name +
        '</span><b>' +
        (ignored ? all.length + ' ausgeschlossen' : fmt(sum(all))) +
        '</b>'
      if (!all.length) return '<div class="periodEmpty">' + title + '</div>'
      return (
        '<details class="periodBreakdown"><summary>' +
        title +
        icon('down') +
        '</summary>' +
        part(ignored ? 'Interne Umbuchungen' : 'Bereits gebucht', booked, false) +
        part('Vorgemerkt', pending, true) +
        part(ignored ? 'Ausgeschlossene Termine' : 'Noch erwartet', expected, true) +
        '</details>'
      )
    })
    .join('')
  // The periods up to this one. The current one is not over, so nothing was left of it yet.
  const newest = Math.min(offset, -1)
  const past = Array.from({ length: 6 }, (_, i) => newest - 5 + i)
  const pastButton = (at) => {
    const { start, left } = periodStatement(b, at)
    const known = b.known(at)
    return (
      '<button type="button" data-act="historyMonth-' +
      (offset - at) +
      '" class="' +
      (!known ? '' : left < 0 ? 'negative' : 'green') +
      '"' +
      (known ? '' : ' disabled') +
      '><small>' +
      periodTitle(start, { month: 'short' }) +
      '</small><b>' +
      (known ? fmt(left) : '–') +
      '</b></button>'
    )
  }
  const trail = past.some(b.known) ? past.map(pastButton).join('') : ''
  return (
    (!offset && !now ? missingSalarySection() : '') +
    '<section>' +
    periodStepper(b) +
    '<p>' +
    date(p.start) +
    ' – ' +
    date(p.end) +
    (now && !now.days ? ' · Gehalt ausstehend' : '') +
    (b.known(offset) ? '' : ' · ' + incomplete(b)) +
    '</p>' +
    bar('Einnahmen', p.income, 'green') +
    bar('Ausgaben', p.spent, 'negative') +
    (p.saved ? bar('Gespart', p.saved, 'saved') : '') +
    '<div class="flex net">' +
    restTitle(p) +
    '<strong class="' +
    (p.left < 0 ? 'negative' : 'green') +
    '">' +
    fmt(p.left) +
    '</strong></div>' +
    (now?.days
      ? '<p>Ø ' +
        fmt(Math.round(now.free / now.days)) +
        ' pro Tag · ' +
        now.days +
        ' Tage einschließlich heute</p>'
      : '') +
    (now ? btn('settings', 'Zeitraum ändern', 'link') : '') +
    '</section><section><h2>Im Detail</h2>' +
    detail +
    '</section>' +
    (trail &&
      '<section><h2>Verlauf</h2><p>Was je ' +
        (b.salary ? 'Gehaltszeitraum' : 'Kalendermonat') +
        ' übrig war</p><div class="monthTrail">' +
        trail +
        '</div></section>')
  )
}
