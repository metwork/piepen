// The evaluations of what is left: the emergency fund and the savings rate.
import { emergencyFund, openAccounts, reserveMonths, savingsHistory } from '../../shared/engine.mjs'
import { plural, t } from '../../shared/language.mjs'
import { accountBadge } from './bank-icons.mjs'
import { btn, esc, fmt, icon, modal } from './dom.mjs'
import { base, unevenNote } from './evaluations.mjs'
import { columns, euros, fold, gauge, percent, periodTitle, shortPeriod } from './figures.mjs'
import { app } from './state.mjs'
import { save } from './sync.mjs'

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
