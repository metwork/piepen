// The line of a contract in every list, with its rhythm and its next payment.
import { categoryName } from '../../shared/category-names.mjs'
import { recognitionReason } from '../../shared/contracts.mjs'
import { category, paymentKey } from '../../shared/engine.mjs'
import { t } from '../../shared/language.mjs'
import { budgetDate } from '../../shared/purchases.mjs'
import { btn, date, esc, fmt } from './dom.mjs'
import { shopLine } from './shops.mjs'
import { app } from './state.mjs'

export const periods = () => ({
  1: t('Monthly'),
  2: t('Every two months'),
  3: t('Quarterly'),
  6: t('Half-yearly'),
  12: t('Yearly'),
})
// Buttons name a contract by its place among the planned ones and the suggestions after them.
const shownContracts = () => [...app.active, ...app.suggestions]
export const contractAt = (index) => shownContracts()[index]
export const placeOf = (c) => shownContracts().indexOf(c)

// The next date with what is special about it. If nothing is, "named" says that it is the next one.
// A payment that the bank has reserved is on its way, so it is not overdue.
export function dueState(c, { named, format = date, reserved = app.reserved } = {}) {
  const hold = reserved.get(paymentKey(c))
  if (hold) return t('Pending') + ' · ' + format(budgetDate(hold))
  const due = { day: format(c.next) }
  if (app.data.excludedPayments?.includes(paymentKey(c))) return t('Excluded on {day}', due)
  if (c.next < app.today) return t('Overdue since {day}', due)
  return named ? t('Next payment {day}', due) : due.day
}
export function endState(c, format) {
  const last = { day: format(c.end) }
  return c.end < app.today ? t('Ended on {day}', last) : t('Canceled, ends on {day}', last)
}

// While a contract is reviewed its line says why it may be one. In the other lists only those that
// nobody has confirmed are marked.
export function contractLine(c) {
  const reviewed = app.page === 'review'
  const about = [
    esc(categoryName(category(c, app.data))),
    // Confirming it confirms the rhythm as well, which the date alone does not tell.
    reviewed && (!c.next || c.interval !== 1) && periods()[c.interval],
    c.next && dueState(c),
    c.variable && t('variable'),
  ].filter(Boolean)
  return btn(
    'plan-' + placeOf(c),
    shopLine(c) +
      '<small>' +
      about.join(' · ') +
      '</small>' +
      (reviewed
        ? '<small class="reason">' + esc(recognitionReason(c)) + '</small>'
        : c.manual
          ? ''
          : '<small class="unconfirmed">' + t('Not confirmed') + '</small>') +
      (c.end
        ? '<small class="endDate">' +
          endState(c, (d) => date(d, { dateStyle: 'medium' })) +
          '</small>'
        : '') +
      (c.next && c.increase
        ? '<small class="increase">↗ ' +
          t('Up by {amount}', { amount: fmt(c.increase) }) +
          (c.foreign ? ' · ' + t('Foreign currency') : '') +
          '</small>'
        : '') +
      '</span><b class="' +
      (c.amount > 0 ? 'green' : '') +
      '">' +
      fmt(c.amount) +
      '</b>',
    'row contract',
  )
}
