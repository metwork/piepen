// The forecast page: expected balance, daily course, payments and how well it fits.
import {
  accuracy,
  containsPending,
  coverage,
  forecast,
  openAccounts,
  paymentStart,
  projected,
  review,
} from '../../shared/engine.mjs'
import { locale, plural, t } from '../../shared/language.mjs'
import { rows } from './bookings.mjs'
import { chart, dayItems } from './chart.mjs'
import { date, fmt, options, pick, signed } from './dom.mjs'
import { fold, stepper } from './figures.mjs'
import { listButton, resetLists } from './insights.mjs'
import { paymentRows } from './payments.mjs'
import { app } from './state.mjs'

const horizons = () => Object.fromEntries([30, 60, 90].map((n) => [n, t('{n} days', { n })]))

export function forecastPage() {
  resetLists()
  const data = projected(app.data, app.scope)
  if (data === app.data) app.scope = ''
  const result = forecast(data, app.today, app.horizon, app.mode, paymentStart(app.data, app.today))
  const { points, days, spread } = result
  const { low, first } = coverage(data.balance, points)
  const label = first
    ? first.date
      ? t('Below zero from {day}', { day: date(first.date) })
      : t('Below zero today')
    : t('Stays above zero')
  const salary = points.find((p) => p.events.some((e) => e.salary))
  const scenarios = Object.entries({
    fixed: t('Fixed costs'),
    real: t('Realistic'),
    safe: t('Cautious'),
  })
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
  const percent = spread.toLocaleString(locale, { style: 'percent' })
  const about = {
    fixed: t('Only contracts and known dates, without everyday spending'),
    real: t('With everyday spending as in the last {n} days', { n: days }),
    safe: t('With everyday spending {percent} higher', { percent }),
  }
  const everyday = 0 - points.reduce((v, p) => v + p.variable, 0)
  const included = data.accounts.some((a) => a.pending?.length && containsPending(a))
  const estimate = { amount: fmt(everyday), n: days, percent }
  const explanation =
    '<p>' +
    t(
      'The forecast starts with your balance of {amount} and includes all expected regular payments and pending transactions. Transfers between your own accounts are left out.',
      { amount: fmt(data.balance) },
    ) +
    (points[0].events.some((r) => r.date <= app.today)
      ? ' ' + t('Overdue payments and those due today are on the first day.')
      : '') +
    (included
      ? ' ' + t('An available or expected balance probably includes pending transactions already.')
      : '') +
    '</p>' +
    (app.mode === 'fixed'
      ? ''
      : '<p>' +
        (app.mode === 'safe'
          ? t(
              'On top of that come estimated everyday expenses of {amount} in total, derived from {n} days and increased by {percent}. The shading shows the range if they turn out {percent} higher or lower.',
              estimate,
            )
          : t(
              'On top of that come estimated everyday expenses of {amount} in total, derived from {n} days. The shading shows the range if they turn out {percent} higher or lower.',
              estimate,
            )) +
        '</p>')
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
    ['prevWeek', t('Previous week'), !start],
    ['nextWeek', t('Next week'), start + 7 >= app.horizon],
  )
  return (
    '<section><div class="pickPair">' +
    pick('scope', { '': t('All accounts'), ...options(openAccounts(app.data)) }, app.scope) +
    pick('horizon', horizons(), app.horizon) +
    '</div><div class="segments">' +
    scenarios +
    '</div><p class="hint modeHint">' +
    about[app.mode] +
    '</p><div class="muted">' +
    t('Expected on {day}', { day: date(points.at(-1).date) }) +
    '</div><div class="amount">' +
    fmt(points.at(-1).balance) +
    '</div>' +
    chart(app.horizon, data, points) +
    '<div class="plotkey"><span>' +
    t('Expense') +
    '</span><span>' +
    t('Income|one payment') +
    '</span><span>' +
    t('Lowest balance') +
    '</span>' +
    (salary
      ? '<span>' +
        t('Salary on {day}', { day: date(salary.events.find((e) => e.salary).date) }) +
        '</span>'
      : '') +
    '</div><div class="cover"><b>' +
    label +
    '</b><p>' +
    t('Lowest balance {amount}', { amount: fmt(low.balance) }) +
    ' · ' +
    (low.date ? date(low.date) : t('today')) +
    '</p></div>' +
    fold('forecast', t('How is this calculated?'), explanation) +
    '</section><section class="folds">' +
    fold(
      'days',
      t('Day by day'),
      controls + calendar,
      t('Expected balance at the end of each day'),
    ) +
    fold(
      'payments',
      t('Expected payments'),
      paymentRows(events) || '<p>' + t('No payments due.') + '</p>',
      plural(events.length, '{n} payment until {day}', '{n} payments until {day}', {
        day: date(points.at(-1).date),
      }),
    ) +
    (app.scope
      ? ''
      : fold(
          'accuracy',
          t('How accurate is the forecast?'),
          accuracyPanel(),
          t('Comparison with earlier estimates'),
        )) +
    '</section>'
  )
}

// Names what makes a day stand out in the list.
function dayHint({ events }) {
  const salary = events.some((e) => e.salary)
  const others = events.length - (salary ? 1 : 0)
  return [salary && t('salary'), others && plural(others, '{n} payment', '{n} payments')]
    .filter(Boolean)
    .map((text) => '<small> · ' + text + '</small>')
    .join('')
}

function savedAccuracy() {
  const comparisons = accuracy(app.data, app.today)
  if (!comparisons.length)
    return (
      '<p>' +
      t('As soon as there is a saved forecast for today, you will see the comparison here.') +
      '</p>'
    )
  return (
    '<h3>' +
    t('Saved forecasts · Realistic') +
    '</h3><p>' +
    t('Current balance {amount} · Difference to the estimate at that time', {
      amount: fmt(app.data.balance),
    }) +
    '</p>' +
    comparisons
      .map(
        (a) =>
          '<div class="dayitem"><span>' +
          plural(a.n, '{n} day ago', '{n} days ago') +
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
  const missed = c && { amount: fmt(Math.abs(app.data.balance - c.estimate)) }
  const audit = c
    ? '<h3>' +
      t('Backtest · 30 days') +
      '</h3><p>' +
      t('30 days ago Piepen would have expected {estimate}. In fact it is {balance}.', {
        estimate: fmt(c.estimate),
        balance: fmt(app.data.balance),
      }) +
      ' ' +
      (app.data.balance === c.estimate
        ? t('Difference: {amount}.', missed)
        : app.data.balance > c.estimate
          ? t('Difference: {amount} more.', missed)
          : t('Difference: {amount} less.', missed)) +
      '</p><p>' +
      (c.due
        ? t(
            '{hits} of {due} expected regular payments were booked with the same partner within four days.',
            c,
          ) +
          (c.hits
            ? ' ' +
              t('Mean absolute difference per match {amount}.', {
                amount: fmt(Math.round(c.amountError / c.hits)),
              })
            : '')
        : t('No regular payments that can be checked conclusively.')) +
      '</p><p>' +
      t(
        'Backtest with today’s rules, {n} days of history and the starting balance worked out from the transactions. The last four days stay open when dates are compared. Missing transactions can distort the result.',
        { n: c.days },
      ) +
      '</p>'
    : '<p>' +
      t(
        'To compare forecasts, Piepen needs at least 30 days of history before the period it checks.',
      ) +
      '</p>'
  return (
    savedAccuracy() +
    audit +
    '<h3>' +
    t('Categories') +
    '</h3><p>' +
    (count
      ? t('{n} of {count} expenses of the last 30 days have a specific category.', {
          n: count - open.length,
          count,
        })
      : t('No expenses in this period.')) +
    ' ' +
    t('The more of them, the more accurate the estimate.') +
    '</p>' +
    (open.length
      ? rows([...open].sort((a, b) => a.amount - b.amount).slice(0, 5)) +
        listButton(
          t('Other'),
          t('last 30 days'),
          () => review(app.data, app.today, app.contractOf).open,
          t('Show all without a category ({n})', { n: open.length }),
          'link',
        )
      : '')
  )
}
