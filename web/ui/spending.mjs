// The evaluations of the spending: by category, with the window of one category, and the budgets.
import { categoryName } from '../../shared/category-names.mjs'
import { budgetStatus, categoryComparison, categoryTrend, cents } from '../../shared/engine.mjs'
import { plural, t } from '../../shared/language.mjs'
import { dot, labelText } from './category-look.mjs'
import { categoryField } from './category-picker.mjs'
import { $, btn, date, dialog, esc, field, fmt, icon, modal, plainMoney } from './dom.mjs'
import {
  base,
  difference,
  listButton,
  notable,
  resetLists,
  unevenNote,
  usually,
  verdict,
} from './evaluations.mjs'
import {
  columns,
  euros,
  fold,
  gauge,
  periodStepper,
  periodTitle,
  shortPeriod,
  usualBar,
} from './figures.mjs'
import { app } from './state.mjs'
import { save } from './sync.mjs'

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
