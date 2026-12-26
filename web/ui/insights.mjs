// The evaluations of the fixed costs, of unusual bookings and of a year.
import { categoryName } from '../../shared/category-names.mjs'
import { fixedCosts, unusual, yearReview } from '../../shared/engine.mjs'
import { plural, t } from '../../shared/language.mjs'
import { rows } from './bookings.mjs'
import { dot, labelText } from './category-look.mjs'
import { btn, date, esc, fmt, icon, scaleMoney } from './dom.mjs'
import { base, difference, listButton, resetLists } from './evaluations.mjs'
import { columns, euros, fold, gauge, percent, stepper } from './figures.mjs'
import { shopTitle } from './shops.mjs'
import { app } from './state.mjs'

export function fixedPage() {
  const f = fixedCosts(base())
  const plan = (c) => 'plan-' + app.active.findIndex((x) => x.id === c.id)
  const raised = (r) =>
    btn(
      plan(r.contract),
      '<span>' +
        esc(shopTitle(r.contract)) +
        '<small>' +
        t('{before} → {after} since {month}', {
          before: fmt(r.before),
          after: fmt(r.after),
          month: date(r.since, { month: 'short', year: 'numeric' }),
        }) +
        '</small></span><b>' +
        euros(r.yearly) +
        '<em class="more">' +
        t('more a year') +
        '</em></b>',
      'row compareRow',
    )
  return (
    '<section><div class="bigValue"><strong>' +
    fmt(f.total) +
    '</strong><span>' +
    plural(f.count, 'per month for {n} contract', 'per month for {n} contracts') +
    '</span></div>' +
    (f.share === null
      ? ''
      : gauge(f.share) +
        '<p>' +
        (f.savings
          ? t('{percent} of your usual income, {amount} of it for savings plans', {
              percent: percent(f.share),
              amount: euros(f.savings),
            })
          : t('{percent} of your usual income', { percent: percent(f.share) })) +
        '</p>') +
    (f.months.length > 1
      ? columns(
          f.months.map((m) => ({
            value: m.total,
            label: date(m.start, { month: 'short' }).slice(0, 3),
            detail:
              date(m.start, { month: 'long', year: 'numeric' }) +
              ': ' +
              t('{amount} per month', { amount: fmt(m.total) }),
          })),
          euros,
        )
      : '') +
    '<p class="hint">' +
    t('That makes {amount} a year. Quarterly and yearly payments are spread over the months.', {
      amount: euros(f.yearly),
    }) +
    '</p>' +
    btn('goto-contracts', t('View contracts') + ' ' + icon('right'), 'link') +
    '</section><section><h2>' +
    t('Now more expensive') +
    '</h2>' +
    (f.raised.map(raised).join('') ||
      '<p>' + t('No contract in the last twelve months.') + '</p>') +
    '</section>'
  )
}

export function unusualPage() {
  resetLists()
  const u = unusual(base())
  const fresh = (f) =>
    listButton(
      shopTitle(f.rows[0]),
      t('new'),
      () => unusual(base()).fresh.find((x) => x.name === f.name)?.rows || [],
      '<span>' +
        esc(shopTitle(f.rows[0])) +
        '<small>' +
        plural(f.rows.length, '{n} transaction', '{n} transactions') +
        '</small></span><b>' +
        fmt(f.total) +
        '</b>',
      'row compareRow',
    )
  const nothing = !u.doubled.length && !u.high.length
  return (
    (nothing
      ? '<section><h2>' +
        t('Nothing unusual') +
        '</h2><p>' +
        t(
          'Since {day} there have been neither possible double charges nor unusually high amounts.',
          {
            day: date(u.from, { day: 'numeric', month: 'long' }),
          },
        ) +
        '</p></section>'
      : '') +
    (u.doubled.length
      ? '<section><h2>' +
        t('Possibly charged twice') +
        '</h2><p>' +
        t('Same amount to the same recipient within three days') +
        '</p>' +
        u.doubled.map((pair) => '<div class="pairList">' + rows(pair) + '</div>').join('') +
        '</section>'
      : '') +
    (u.high.length
      ? '<section><h2>' +
        t('Unusually high') +
        '</h2>' +
        u.high
          .map(
            (h) =>
              '<div class="highEntry">' +
              rows([h.r]) +
              '<p class="hint">' +
              (h.partner
                ? t('Usually about {amount} at this merchant', { amount: euros(h.typical) })
                : t('Usually about {amount} in this category', { amount: euros(h.typical) })) +
              '</p></div>',
          )
          .join('') +
        '</section>'
      : '') +
    (u.fresh.length
      ? '<section class="folds">' +
        fold(
          'fresh',
          t('New merchants'),
          u.fresh.map(fresh).join(''),
          plural(
            u.fresh.length,
            '{n} first-time merchant, {amount} or more',
            '{n} first-time merchants, {amount} or more',
            { amount: scaleMoney(2000) },
          ),
        ) +
        '</section>'
      : '')
  )
}

export function yearPage() {
  resetLists()
  const now = +app.today.slice(0, 4)
  const year = Math.min(now, app.year || now)
  const y = yearReview(base(), year)
  const first = +base().history.all.slice(0, 4)
  const change = (value, previous) => {
    if (previous === null || !y.comparable) return ''
    return difference({ delta: value - previous, usual: previous })
  }
  const fact = (label, value) => '<div>' + label + '<strong>' + value + '</strong></div>'
  const find = (part, name) => () =>
    yearReview(base(), year)
      [part].find((g) => g.name === name)
      ?.entries.map((e) => e.r) || []
  const line = (part) => (g) =>
    listButton(
      part === 'categories' ? categoryName(g.name) : shopTitle(g.entries[0].r),
      String(year),
      find(part, g.name),
      (part === 'categories' ? dot(g.name) : '') +
        '<span>' +
        esc(part === 'categories' ? labelText(g.name) : shopTitle(g.entries[0].r)) +
        '<small>' +
        plural(g.entries.length, '{n} transaction', '{n} transactions') +
        '</small></span><b>' +
        fmt(g.total) +
        (part === 'categories' ? change(g.total, g.previous) : '') +
        '</b>',
      'row compareRow',
    )
  const nothing = '<p>' + t('No spending in this year.') + '</p>'
  const categories = y.categories.map(line('categories'))
  const months = y.months.filter((m) => !y.from || m.end >= y.from)
  return (
    '<section>' +
    stepper(
      year,
      ['year-' + (year - 1), t('Previous year'), year <= first],
      ['year-' + (year + 1), t('Next year'), year >= now],
    ) +
    (y.from
      ? '<p>' +
        t('Transactions only go back to {day}', {
          day: date(y.from, { day: 'numeric', month: 'long', year: 'numeric' }),
        }) +
        '</p>'
      : y.comparable
        ? '<p>' +
          (year === now
            ? t('Compared with the same period last year')
            : t('Compared with {year}', { year: year - 1 })) +
          '</p>'
        : '') +
    '<div class="yearFacts">' +
    fact(t('Income'), euros(y.income)) +
    fact(t('Spending'), euros(y.spent)) +
    fact(t('Saved|money'), euros(y.saved)) +
    fact(t('Left over'), euros(y.income - y.spent - y.saved)) +
    '</div>' +
    (y.priciest
      ? '<h3>' +
        t('Monthly spending') +
        '</h3>' +
        columns(
          months.map((m) => ({
            value: m.total,
            label: date(m.start, { month: 'short' }).slice(0, 3),
            detail:
              date(m.start, { month: 'long' }) +
              ': ' +
              fmt(m.total) +
              (m === y.priciest ? ' · ' + t('most expensive month') : ''),
          })),
          euros,
          months.indexOf(y.priciest),
        )
      : '') +
    '</section><section><h2>' +
    t('Categories') +
    '</h2>' +
    (categories.slice(0, 5).join('') || nothing) +
    (categories.length > 5
      ? fold(
          'yearCategories',
          plural(categories.length - 5, '{n} more category', '{n} more categories'),
          categories.slice(5).join(''),
        )
      : '') +
    '</section>' +
    (y.largest.length
      ? '<section><h2>' +
        t('Biggest expenses') +
        '</h2><p>' +
        t('Without contracts') +
        '</p>' +
        rows(y.largest) +
        '</section><section><h2>' +
        t('Where you spent the most') +
        '</h2><p>' +
        t('Without contracts') +
        '</p>' +
        y.merchants.map(line('merchants')).join('') +
        '</section>'
      : '')
  )
}
export function showYear(year) {
  app.year = +year
}
