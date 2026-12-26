// The pages behind the evaluation overview. Each one answers a single question.
import { categoryName } from '../../shared/category-names.mjs'
import {
  budgetStatus,
  categoryComparison,
  categoryTrend,
  cents,
  emergencyFund,
  fixedCosts,
  insightBase,
  openAccounts,
  reserveMonths,
  savingsHistory,
  unusual,
  yearReview,
} from '../../shared/engine.mjs'
import { plural, t } from '../../shared/language.mjs'
import { accountBadge } from './bank-icons.mjs'
import { rows } from './bookings.mjs'
import { labelText } from './category-look.mjs'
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
  plainMoney,
  scaleMoney,
} from './dom.mjs'
import {
  columns,
  dot,
  euros,
  fold,
  gauge,
  percent,
  periodStepper,
  periodTitle,
  shortPeriod,
  stepper,
  usualBar,
} from './figures.mjs'
import { shopTitle } from './shops.mjs'
import { app } from './state.mjs'
import { save } from './sync.mjs'
import { openSelection } from './transactions.mjs'

// Every render replaces app.active, so the shared data is read once per screen.
const bases = new WeakMap()
export function base() {
  if (!bases.has(app.active)) bases.set(app.active, insightBase(app.data, app.today, app.active))
  return bases.get(app.active)
}

// Buttons that open a list of bookings. The list is worked out again after every edit.
let lists = []
export function resetLists() {
  lists = []
}
export function listButton(title, note, find, content, style) {
  lists.push({ title, note, find, back: app.page })
  return btn('entries-' + (lists.length - 1), content, style)
}
export function openList(index) {
  if (!lists[index]) return
  dialog.close()
  openSelection(lists[index])
}

// Differences worth a word: at least 10 € and a tenth of the usual amount.
const notable = ({ delta, usual }) => Math.abs(delta) >= Math.max(1000, usual * 0.1)
export function difference(g) {
  if (!notable(g)) return ''
  const amount = { amount: euros(Math.abs(g.delta)) }
  return g.delta > 0
    ? '<em class="more">' + t('{amount} more', amount) + '</em>'
    : '<em class="less">' + t('{amount} less', amount) + '</em>'
}
// One sentence on the spending of a period. A single period before it is no measure.
export function verdict({ total, periods }) {
  if (periods < 2) return ''
  const past = app.monthOffset
  const changed = notable(total) && { difference: difference(total) }
  const text = changed
    ? past
      ? t('{difference} than usual', changed)
      : t('{difference} than usual so far', changed)
    : past
      ? t('About as much as usual')
      : t('About as much as usual so far')
  return '<p class="verdict">' + text + '</p>'
}
const usually = (amount) => t('Usually {amount}', { amount: euros(amount) })
const unevenNote = () =>
  '<p>' +
  t('Some accounts go back less far than others. The usual value can therefore be too low.') +
  '</p>'

export function spendingPage() {
  resetLists()
  const comparison = categoryComparison(base(), app.monthOffset)
  const { groups, total, periods, uneven } = comparison
  app.comparison = groups
  const known = periods > 1
  const spent = groups.filter((g) => g.amount)
  const most = Math.max(1, ...spent.map((g) => Math.max(g.amount, known ? g.pace : 0)))
  const line = (g) =>
    btn(
      'compareCategory-' + groups.indexOf(g),
      '<span class="flex"><span>' +
        dot(g.name) +
        esc(labelText(g.name)) +
        '</span><b>' +
        fmt(g.amount) +
        '</b></span>' +
        usualBar(g.name, g.amount / most, known && g.pace / most) +
        (known
          ? '<small>' +
            (g.pace ? usually(g.pace) : t('Usually nothing')) +
            (notable(g) ? ' · ' + difference(g) : '') +
            '</small>'
          : ''),
      'figureRow',
    )
  const others = groups.filter((g) => !g.amount)
  return (
    '<section>' +
    periodStepper(base()) +
    '<div class="bigValue"><strong>' +
    fmt(total.amount) +
    '</strong></div>' +
    verdict(comparison) +
    (total.due
      ? '<p class="hint">' +
        t('Includes {amount} for contracts still to be charged', { amount: euros(total.due) }) +
        '</p>'
      : '') +
    (known && spent.length && !app.hidden
      ? '<p class="hint usualKey"><b></b>' +
        (app.monthOffset ? t('usually') : t('usually by the same day')) +
        '</p>'
      : '') +
    (spent.map(line).join('') || '<p>' + t('No spending in this period.') + '</p>') +
    (known && others.length
      ? fold(
          'unused',
          t('Nothing spent this time'),
          others.map(line).join(''),
          others.map((g) => esc(categoryName(g.name))).join(', '),
        )
      : '') +
    fold(
      'comparison',
      t('How is this compared?'),
      (known
        ? '<p>' +
          t(
            '“Usually” is the median of the {n} periods before. A single big purchase does not shift it. In the current period only what is usually spent by the same day counts. Contracts are compared with their last price.',
            { n: periods },
          ) +
          '</p>' +
          (uneven ? unevenNote() : '')
        : '<p>' +
          t('For a comparison, Piepen needs at least two complete periods before.') +
          '</p>') +
        '<p>' +
        t(
          'Contracts count even before they are charged. Transfers and savings are not part of the spending.',
        ) +
        '</p>',
    ) +
    '</section>'
  )
}

export function categoryDialog(index) {
  const g = app.comparison?.[index]
  if (!g) return
  const offset = app.monthOffset
  const { start } = base().at(offset)
  const trend = categoryTrend(base(), g.name, offset)
  const find = (name) => () => categoryTrend(base(), name, offset, 1)[0].entries.map((e) => e.r)
  const part = (c) =>
    listButton(
      categoryName(c.name),
      periodTitle(start),
      find(c.name),
      dot(c.name) +
        '<span>' +
        esc(labelText(c.name)) +
        (c.pace ? '<small>' + usually(c.pace) + '</small>' : '') +
        '</span><b>' +
        fmt(c.amount) +
        '</b>',
      'row compareRow',
    )
  const budget = app.data.budgets?.[g.name]
  modal(
    esc(labelText(g.name)),
    columns(
      trend.map((p) => ({
        value: p.total,
        label: shortPeriod(p.start),
        detail:
          periodTitle(p.start) +
          ': ' +
          fmt(p.total) +
          (p.due
            ? ' · ' + t('{amount} of it still expected', { amount: fmt(p.due) })
            : ' · ' + plural(p.entries.length, '{n} transaction', '{n} transactions')),
      })),
      euros,
    ) +
      (g.children.length ? '<div>' + g.children.map(part).join('') + '</div>' : '') +
      (g.entries.length
        ? listButton(
            categoryName(g.name),
            periodTitle(start),
            find(g.name),
            t('Show all transactions ({n})', { n: g.entries.length }),
            'link',
          )
        : '') +
      btn(
        'budget-' + esc(g.name),
        budget ? t('Change budget ({amount})', { amount: fmt(budget) }) : t('Set budget'),
        'link',
      ),
  )
}

// The days the budgets count, which follow the setting for the available income.
function budgetPeriod() {
  const { at, now } = base()
  const { start, end } = at(0)
  const remaining =
    now && (now.days ? plural(now.days, '{n} day left', '{n} days left') : t('Salary outstanding'))
  return (
    '<div class="flex budgetPeriod"><b>' +
    date(start) +
    ' – ' +
    date(end) +
    '</b><span>' +
    (remaining || '') +
    '</span></div>'
  )
}
export function budgetsPage() {
  const line = (b) => {
    const left = b.limit - b.spent
    const state = left < 0 ? 'over' : b.until ? 'tight' : ''
    return btn(
      'budget-' + esc(b.name),
      '<span class="flex"><span>' +
        dot(b.name) +
        esc(labelText(b.name)) +
        '</span><b>' +
        (left < 0
          ? t('{amount} over', { amount: fmt(-left) })
          : t('{amount} left', { amount: fmt(left) })) +
        '</b></span>' +
        gauge(b.spent / b.limit, state) +
        '<small>' +
        t('{amount} of {total}', { amount: euros(b.spent), total: euros(b.limit) }) +
        (b.until ? ' · ' + t('lasts until {day} at this pace', { day: date(b.until) }) : '') +
        '</small>',
      'figureRow',
    )
  }
  const list = budgetStatus(base())
  return (
    '<section>' +
    (list.length ? budgetPeriod() : '') +
    (list.map(line).join('') ||
      '<p>' +
        t(
          'A budget is an upper limit for a category. Piepen shows how much of it is left and whether it lasts until the end of the period.',
        ) +
        '</p>') +
    btn('newBudget', icon('plus') + t('Set budget'), list.length ? 'link' : 'primary') +
    (list.length
      ? fold(
          'budgets',
          t('How is this calculated?'),
          '<p>' +
            t(
              'Subcategories count as well. Contracts still to be charged are already deducted. From the fifth day on, Piepen estimates the pace from your other spending.',
            ) +
            '</p>',
        )
      : '') +
    '</section>'
  )
}

export function budgetForm(name = '') {
  const budgets = app.data.budgets || {}
  const limit = budgets[name]
  modal(
    limit ? t('Change budget') : t('Set budget'),
    '<label>' +
      t('Category') +
      categoryField('budgetCat', name, t('Choose a category|budget')) +
      '</label>' +
      field(
        t('Limit per period in €'),
        'limit',
        limit ? plainMoney(limit) : '',
        'required inputmode="decimal"',
      ) +
      '<p id="budgetHint"></p>' +
      '<p>' +
      t('Subcategories count as well. The period follows your setting for “Available”.') +
      '</p>' +
      (limit ? btn('removeBudget', t('Remove budget'), 'danger') : ''),
    (f) => {
      if (!f.budgetCat) throw Error(t('Please choose a category.'))
      const value = cents(f.limit)
      if (value <= 0) throw Error(t('The limit must be greater than zero.'))
      const next = { ...app.data.budgets }
      if (name && name !== f.budgetCat) delete next[name]
      next[f.budgetCat] = value
      app.data.budgets = next
      return save(t('Budget saved'))
    },
  )
  // The usual spending is the best starting point for a limit.
  const suggest = () => {
    const chosen = $('#budgetCat').value
    const past = chosen ? categoryTrend(base(), chosen, 0, 7).slice(0, -1) : []
    const average = past.reduce((n, p) => n + p.total, 0) / past.length
    if (!average) return ($('#budgetHint').innerHTML = '')
    const value = Math.ceil(average / 500) * 5
    $('#budgetHint').innerHTML =
      t('So far you have spent {amount} here on average.', { amount: euros(average) }) +
      ' ' +
      btn(
        'useAverage',
        app.hidden ? t('Use|amount') : t('Use {amount}', { amount: euros(100 * value) }),
        'link',
      )
    $('[data-act=useAverage]').onclick = () => (dialog.querySelector('[name=limit]').value = value)
  }
  $('#budgetCat').onchange = suggest
  suggest()
  if (limit)
    $('[data-act=removeBudget]').onclick = () => {
      const { [name]: _, ...rest } = app.data.budgets
      app.data.budgets = rest
      save(t('Budget removed'))
    }
}

export function reservePage() {
  const fund = emergencyFund(base())
  const { income, target, saved, missing, monthly, monthsLeft } = fund
  if (!target)
    return (
      '<section><p>' +
      t(
        'The emergency fund depends on your monthly income. None has been found yet. Assign the category Salary to your salary payment.',
      ) +
      '</p></section>'
    )
  const text = missing
    ? t('{amount} still missing.', { amount: euros(missing) }) +
      (monthsLeft
        ? ' ' +
          plural(
            monthsLeft,
            'You usually add {amount} per month. At that rate you will reach the goal in about {n} month.',
            'You usually add {amount} per month. At that rate you will reach the goal in about {n} months.',
            { amount: euros(monthly) },
          )
        : '')
    : t('Goal reached.') +
      (saved > target ? ' ' + t('You have {amount} more.', { amount: euros(saved - target) }) : '')
  const line = (a) =>
    '<div class="row">' +
    (accountBadge(a.id) || '<span class="badge">' + icon('accounts') + '</span>') +
    '<span>' +
    esc(a.name) +
    '</span><b>' +
    fmt(a.balance || 0) +
    '</b></div>'
  return (
    '<section><div class="bigValue"><strong>' +
    euros(saved) +
    '</strong><span>' +
    t('of {amount}', { amount: euros(target) }) +
    '</span></div>' +
    gauge(fund.share, missing ? '' : 'full') +
    '<p>' +
    text +
    '</p>' +
    fold(
      'reserve',
      t('How is the goal calculated?'),
      '<p>' +
        t(
          '{n} × {income} of usual monthly income make {total}, rounded up to {target}. One-off income such as a bonus does not count.',
          {
            n: reserveMonths,
            income: fmt(income),
            total: fmt(income * reserveMonths),
            target: euros(target),
          },
        ) +
        '</p>',
    ) +
    '</section><section><div class="flex"><h2>' +
    (fund.selected ? t('Chosen accounts') : t('All accounts count')) +
    '</h2>' +
    btn('reserve', t('Change'), 'link') +
    '</div>' +
    fund.accounts.map(line).join('') +
    (fund.selected
      ? ''
      : '<p class="hint">' +
        t(
          'This includes the money for the current month. If your emergency fund is in an account of its own, choose only that one.',
        ) +
        '</p>') +
    '</section>'
  )
}
export function reserveForm() {
  const open = openAccounts(app.data)
  const used = new Set(emergencyFund(base()).accounts.map((a) => a.id))
  modal(
    t('Emergency fund'),
    '<p>' +
      t('Which accounts belong to the emergency fund?') +
      '</p>' +
      open
        .map(
          (a) =>
            '<label class="check accountCheck"><input type="checkbox" name="account-' +
            esc(a.id) +
            '"' +
            (used.has(a.id) ? ' checked' : '') +
            '><span>' +
            esc(a.name) +
            '</span><b>' +
            fmt(a.balance || 0) +
            '</b></label>',
        )
        .join(''),
    (values) => {
      const accounts = open.map((a) => a.id).filter((id) => values['account-' + id])
      if (!accounts.length) throw Error(t('Please choose at least one account.'))
      // Without a selection accounts added later count as well.
      app.data.reserve = accounts.length < open.length ? { accounts } : {}
      return save(t('Emergency fund saved'))
    },
  )
}

export function savingsPage() {
  const { periods, rate, uneven } = savingsHistory(base())
  if (rate === null)
    return (
      '<section><p>' +
      t('The savings rate needs at least one complete period with income.') +
      '</p></section>'
    )
  return (
    '<section><div class="bigValue"><strong>' +
    percent(rate) +
    '</strong><span>' +
    t('of your income is usually left over') +
    '</span></div>' +
    columns(
      periods
        .filter((p) => p.rate !== null)
        .map((p) => ({
          value: 100 * p.rate,
          label: shortPeriod(p.start),
          detail:
            periodTitle(p.start) +
            ': ' +
            percent(p.rate) +
            ' · ' +
            t('{amount} of {total}', { amount: fmt(p.kept), total: fmt(p.income) }),
        })),
      (v) => percent(v / 100),
    ) +
    fold(
      'savings',
      t('How is this calculated?'),
      '<p>' +
        t(
          'The rate is the part of your income that you have not spent. Savings plans and transfers to your own accounts count as saved.',
        ) +
        '</p>' +
        '<p>' +
        plural(
          periods.length,
          'The figure at the top is the median of {n} period. A single big purchase or a bonus does not shift it.',
          'The figure at the top is the median of {n} periods. A single big purchase or a bonus does not shift it.',
        ) +
        '</p>' +
        (uneven ? unevenNote() : ''),
    ) +
    '</section>'
  )
}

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
