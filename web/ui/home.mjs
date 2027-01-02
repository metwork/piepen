// The start page: available income, news, accounts, latest bookings and upcoming payments.
import { freeShare, openAccounts, pendingRows, sum } from '../../shared/engine.mjs'
import { plural, t } from '../../shared/language.mjs'
import { byKind, kindKey } from './account-order.mjs'
import { accountBadge } from './bank-icons.mjs'
import { dataState, missingBalance } from './bank-status.mjs'
import { rows } from './bookings.mjs'
import { contractPayments } from './contracts.mjs'
import { btn, esc, fmt, icon, panel, signed } from './dom.mjs'
import { base } from './evaluations.mjs'
import { foldState } from './figures.mjs'
import { newsPanel } from './news.mjs'
import { paymentRows } from './payments.mjs'
import { app, isListed } from './state.mjs'
import { countCircle, newCounts, withCircle } from './unseen.mjs'

// Reservations of the bank take one line, so the next debits stay in sight.
function reservations() {
  const held = pendingRows(app.data, app.today).filter(isListed)
  if (!held.length) return ''
  const total = sum(held)
  return (
    '<div class="paymentItem">' +
    btn(
      'goto-transactions',
      '<span class="badge round">' +
        icon('clock') +
        '</span><span>' +
        plural(held.length, '{n} pending transaction', '{n} pending transactions') +
        '<small>' +
        t('Not booked yet') +
        '</small></span><b class="' +
        (total > 0 ? 'green' : '') +
        '">' +
        signed(total) +
        '</b>' +
        icon('right'),
      'row paymentLink',
    ) +
    '</div>'
  )
}

export function overview() {
  const fresh = newCounts()
  const accounts = openAccounts(app.data)
  const kinds = new Set(accounts.map(kindKey))
  const groups = Object.entries(byKind())
    .map(([id, title]) => {
      const list = accounts.filter((a) => kindKey(a) === id)
      if (!list.length) return ''
      const line = (key, name, balance, symbol, item) =>
        btn(
          'ledger-' + key,
          withCircle(
            (item && accountBadge(item.id)) || '<span class="badge">' + icon(symbol) + '</span>',
            countCircle(key, fresh),
          ) +
            '<span>' +
            esc(name) +
            (item?.partial
              ? '<small style="display:block">' + t('Partly synchronized') + '</small>'
              : '') +
            '</span><b class="' +
            (balance >= 0 ? 'green' : 'negative') +
            '">' +
            (item?.balanceAt === null ? '–' : fmt(balance)) +
            '</b>',
          'row',
        )
      return (
        '<details class="accounts"' +
        foldState(id) +
        '><summary>' +
        title +
        countCircle(id, fresh) +
        icon('down') +
        '</summary><section>' +
        (list.length > 1
          ? line(
              id,
              id === '@saving' ? t('All savings accounts') : t('All everyday accounts'),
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
    dataState() +
    missingBalance() +
    summary() +
    newsPanel() +
    '<div class="homeGrid"><div>' +
    groups +
    (kinds.size > 1
      ? '<section class="totals">' +
        btn(
          'goto-transactions',
          t('Total') + '<b>' + fmt(app.data.balance) + '</b>' + icon('right'),
          'row',
        ) +
        '</section>'
      : '') +
    '<div class="manageBar">' +
    btn('goto-accounts', t('Manage accounts'), 'link') +
    (app.bankReady && app.links.length
      ? btn('connect', icon('plus') + t('Add account'), 'link')
      : '') +
    '</div></div>' +
    '<div>' +
    panel(
      t('Latest transactions'),
      'transactions',
      rows(app.data.rows.filter(isListed).slice(0, 5)),
    ) +
    panel(
      t('Upcoming payments'),
      'calendar',
      reservations() +
        (paymentRows(
          contractPayments()
            .filter((c) => !c.excluded && c.amount < 0)
            .slice(0, 5),
        ) || '<p>' + t('No upcoming payments in the next 90 days.') + '</p>'),
    ) +
    '</div></div>'
  )
}

// The money left in the current period, or why it cannot be named.
const missingSalary = () =>
  t(
    'No salary payment found. Choose the calendar month in the settings or assign the category Salary to a transaction.',
  )
export const missingSalarySection = () =>
  '<section><h2>' +
  t('Available until payday') +
  '</h2><p>' +
  missingSalary() +
  '</p>' +
  btn('settings', t('Change period'), 'link') +
  '</section>'
function summary() {
  const v = base().now
  const title =
    app.data.availableUntil === 'month'
      ? t('Available until the end of the month')
      : t('Available until payday')
  const remaining = !v
    ? t('Choose a period')
    : !v.days
      ? t('Salary outstanding')
      : plural(v.days, '{n} day', '{n} days')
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
        (app.hidden ? 0 : 100 * freeShare(app.data, app.active, v, app.contractOf)) +
        '%"></i></span>'
      : '<small>' + missingSalary() + '</small>')
  return btn('goto-statistics', content, 'summaryCard')
}
