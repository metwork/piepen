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
import { plural, t } from '../../shared/language.mjs'
import { rows } from './bookings.mjs'
import { dot, labelText, paint } from './category-look.mjs'
import { sparkline } from './chart.mjs'
import { $, btn, date, esc, fmt, icon } from './dom.mjs'
import { base, difference, verdict } from './evaluations.mjs'
import {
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
import { pages } from './pages.mjs'
import { paymentRows } from './payments.mjs'
import { app } from './state.mjs'

// The name of what is left. Only the current period can still be planned with.
const restTitle = (p) => (p.now ? t('Available') : t('Left over'))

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
      line(t('Income'), p.income) +
        line(t('Spending'), 0 - p.spent) +
        (p.saved ? line(t('Saved|money'), 0 - p.saved) : '') +
        line(restTitle(p), p.left, 'rest' + (p.left < 0 && !app.hidden ? ' negative' : '')),
      'sumLines',
    ) +
    '<div class="flex"><p class="hint">' +
    (!b.known(app.monthOffset)
      ? incomplete(b)
      : p.expected
        ? t('Including all payments expected until {day}', { day: date(p.end) })
        : '') +
    '</p>' +
    btn('goto-statistics', t('In detail') + ' ' + icon('right'), 'link') +
    '</div></section>'
  )
}

const shownCategories = 5
function spendingCard() {
  const comparison = categoryComparison(base(), app.monthOffset)
  const { groups, periods } = comparison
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
    '<section class="spendingCard"><div class="flex"><h2>' +
    t('Spending in {month}', { month: periodTitle(comparison, { month: 'long' }) }) +
    '</h2>' +
    btn('goto-spending', t('Show all') + ' ' + icon('right'), 'link') +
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
                t('{n} more', { n: others.length }) +
                '</span><b>' +
                euros(sum(others)) +
                '</b>',
              'row amountRow',
            )
          : '')
      : '<p>' + t('No spending in this period.') + '</p>') +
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
      t('Forecast') +
      '</span><strong>' +
      euros(points.at(-1).balance) +
      '</strong><small>' +
      t('in {days} days, {amount} today', { days: forecastDays, amount: euros(app.data.balance) }) +
      '</small>' +
      sparkline(app.data, forecastDays / 2, points) +
      (first
        ? '<small class="more">' +
          (first.date
            ? t('Below zero from {day}', { day: date(first.date) })
            : t('Below zero today')) +
          '</small>'
        : '<small>' +
          (low.date
            ? t('Lowest balance {amount} on {day}', {
                amount: euros(low.balance),
                day: date(low.date),
              })
            : t('Lowest balance {amount} today', { amount: euros(low.balance) })) +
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
        pages()[page] +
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
            ? t('{saved} of {target}', { saved: euros(fund.saved), target: euros(fund.target) })
            : t('Target of {target} reached', { target: euros(fund.target) }),
          gauge(fund.share, fund.missing ? '' : 'full'),
        )
      : tile('reserve', 'shield', '–', t('No income recognized yet'))) +
    tile(
      'savings',
      'in',
      rate === null ? '–' : percent(rate),
      rate === null ? t('No full period yet') : t('usually left over'),
    ) +
    tile('fixed', 'repeat', euros(fixedCosts(b).total), t('per month for contracts')) +
    (budgets.length
      ? tile(
          'budgets',
          'tag',
          t('{n} of {all}', { n: over || budgets.length, all: budgets.length }),
          over ? t('exceeded') : t('within the limit'),
        )
      : tile('budgets', 'tag', '–', t('None set yet'))) +
    tile('unusual', 'eye', found || t('None'), t('in the last 30 days')) +
    tile('year', 'calendar', euros(yearReview(b, year).spent), t('spent in {year}', { year })) +
    '</div>'
  )
}

export function analysisPage() {
  return '<div class="hub">' + periodCard() + spendingCard() + forecastCard() + tiles() + '</div>'
}

// What was left of the periods that are over: of the last ones, or of whole years with the newest
// first as soon as the history goes further back.
const lastPeriods = 6
function historySection(b) {
  const yearOf = (at) => b.at(at).month.slice(0, 4)
  let back = Math.max(lastPeriods, app.historyBack, -app.monthOffset)
  const wholeYears = back > lastPeriods
  while (wholeYears && b.known(-back - 1) && yearOf(-back - 1) === yearOf(-back)) back++
  const past = Array.from({ length: back }, (_, i) => i - back)
  if (!past.some(b.known)) return ''
  const tile = (at) => {
    const p = periodStatement(b, at)
    const known = b.known(at)
    return (
      '<button type="button" data-act="historyMonth-' +
      -at +
      '" class="' +
      (!known ? '' : p.left < 0 ? 'negative' : 'green') +
      '"' +
      (at === app.monthOffset ? ' aria-current="true"' : '') +
      (known ? '' : ' disabled') +
      '><small>' +
      periodTitle(p, { month: 'short' }) +
      '</small><b>' +
      (known ? fmt(p.left) : '–') +
      '</b></button>'
    )
  }
  const trail = (list) => '<div class="monthTrail">' + list.map(tile).join('') + '</div>'
  const ofYear = (year) => '<h3>' + year + '</h3>' + trail(past.filter((at) => yearOf(at) === year))
  const years = [...new Set(past.map(yearOf))].reverse()
  return (
    '<section class="history"><h2>' +
    t('History') +
    '</h2><p>' +
    (b.salary
      ? t('What was left over in each pay cycle')
      : t('What was left over in each calendar month')) +
    '</p>' +
    (wholeYears ? years.map(ofYear).join('') : trail(past)) +
    (b.known(-back - 1) ? btn('history-' + (back + 1), t('Show older'), 'link') : '') +
    '</section>'
  )
}
// Only the history is drawn again, so what is unfolded above it stays open.
export function extendHistory(back) {
  app.historyBack = back
  $('.history').outerHTML = historySection(base())
  $('.history > div:last-of-type button').focus({ preventScroll: true })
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
  const detail = Object.values(p.groups)
    .map((group) => {
      const { name, booked, pending, expected } = group
      const ignored = group === p.groups.ignored
      const all = [...booked, ...pending, ...expected]
      const title = '<span>' + name + '</span><b>' + (ignored ? all.length : fmt(sum(all))) + '</b>'
      if (!all.length) return '<div class="periodEmpty">' + title + '</div>'
      return (
        '<details class="periodBreakdown"><summary>' +
        title +
        icon('down') +
        '</summary>' +
        part(ignored ? t('Internal transfers') : t('Already booked'), booked, false) +
        part(t('Pending'), pending, true) +
        part(ignored ? t('Excluded dates') : t('Still expected'), expected, true) +
        '</details>'
      )
    })
    .join('')
  return (
    (!offset && !now ? missingSalarySection() : '') +
    '<section>' +
    periodStepper(b) +
    '<p>' +
    date(p.start) +
    ' – ' +
    date(p.end) +
    (now && !now.days ? ' · ' + t('Salary outstanding') : '') +
    (b.known(offset) ? '' : ' · ' + incomplete(b)) +
    '</p>' +
    bar(t('Income'), p.income, 'green') +
    bar(t('Spending'), p.spent, 'negative') +
    (p.saved ? bar(t('Saved|money'), p.saved, 'saved') : '') +
    '<div class="flex net">' +
    restTitle(p) +
    '<strong class="' +
    (p.left < 0 ? 'negative' : 'green') +
    '">' +
    fmt(p.left) +
    '</strong></div>' +
    (now?.days
      ? '<p>' +
        plural(
          now.days,
          'Ø {amount} per day · {n} day including today',
          'Ø {amount} per day · {n} days including today',
          {
            amount: fmt(Math.round(now.free / now.days)),
          },
        ) +
        '</p>'
      : '') +
    (now ? btn('settings', t('Change period'), 'link') : '') +
    '</section><section><h2>' +
    t('In detail') +
    '</h2>' +
    detail +
    '</section>' +
    historySection(b)
  )
}
