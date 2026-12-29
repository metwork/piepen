// Expected payments of contracts: their lines and the window of a single one.
import { payments, setPaymentExcluded } from '../../shared/engine.mjs'
import { t } from '../../shared/language.mjs'
import { budgetDate } from '../../shared/purchases.mjs'
import { bookingRow, itemHeader, pendingAction } from './bookings.mjs'
import { periods } from './contract-lines.mjs'
import {
  $,
  amountTag,
  backLink,
  btn,
  date,
  esc,
  icon,
  modal,
  offerSaving,
  saveButton,
  toggle,
} from './dom.mjs'
import { shopLine } from './shops.mjs'
import { account, app } from './state.mjs'
import { save } from './sync.mjs'

const paymentAction = (r) => 'payment-' + app.active.findIndex((c) => c.id === r.id) + '-' + r.date
// The payments of contracts in a list that also holds bookings.
export const expectedRows = (items) =>
  items
    .map((r) =>
      bookingRow(paymentAction(r), r, r.cat, {
        mark: icon('repeat'),
        note:
          r.overdue && !r.excluded
            ? ' · <span class="latePayment">' + t('Overdue') + '</span>'
            : '',
        day: r.date,
      }),
    )
    .join('')
// Only what is special about a payment is named. The day of the week helps where the list is a
// calendar.
export function paymentRows(items, { weekday = false } = {}) {
  const format = { ...(weekday && { weekday: 'short' }), day: 'numeric', month: 'short' }
  return items
    .map((r) => {
      const due = r.pending ? budgetDate(r) : r.date
      const state = r.pending
        ? t('Pending')
        : r.excluded
          ? t('Excluded')
          : r.overdue && t('Overdue')
      return (
        '<div class="paymentItem">' +
        btn(
          r.pending ? pendingAction(r) : paymentAction(r),
          shopLine(r) +
            '<small class="' +
            (r.overdue && !r.excluded ? 'latePayment' : '') +
            '">' +
            (state ? state + ' · ' : '') +
            (due === app.today ? t('Today') : date(due, format)) +
            '</small></span>' +
            amountTag(r.amount) +
            icon('right'),
          'row paymentLink',
        ) +
        '</div>'
      )
    })
    .join('')
}
// With back, the window was opened from another one and leads there again, also after saving.
export function paymentDialog(arg, back) {
  const split = arg.indexOf('-'),
    index = Number(arg.slice(0, split)),
    due = arg.slice(split + 1)
  const c = app.active[index]
  if (!c) return
  const event = payments(app.data, app.today, due, [c]).find((r) => r.date === due)
  if (!event) return
  const effect = (planned) =>
    planned
      ? t('Counts toward “Available” and the forecast')
      : t('Does not count. The contract continues.')
  const last = c.rows[0]
  const form = modal(
    event.overdue && !event.excluded ? t('Overdue payment') : t('Expected payment'),
    (back ? backLink('paymentBack', back.label) : '') +
      itemHeader(c, date(due, { weekday: 'long', day: 'numeric', month: 'long' })) +
      '<div class="txBox"><div class="txRow"><span>' +
      t('Account') +
      '</span><b>' +
      esc(account(c.account).name) +
      '</b></div><div class="txPair">' +
      btn(
        'plan-' + index,
        '<span>' +
          t('Contract') +
          '</span><span><b>' +
          periods()[c.interval] +
          '</b><small>' +
          (last ? t('Last on {day}', { day: date(last.date) }) : t('No transaction yet')) +
          '</small></span>' +
          icon('right'),
        'txRow',
      ) +
      '</div>' +
      toggle(
        'planned',
        !event.excluded,
        '<span>' +
          t('Include this payment') +
          '<small aria-live="polite">' +
          effect(!event.excluded) +
          '</small></span>',
      ) +
      '</div>',
    async ({ planned }) => {
      setPaymentExcluded(app.data, event, !planned)
      await save(planned ? t('Payment included') : t('Payment left out'))
      back?.open(true)
    },
  )
  if (back) $('[data-act="paymentBack"]').onclick = () => back.open()
  saveButton(form).hidden = true
  form.elements.planned.onchange = ({ target }) => {
    form.querySelector('.txToggle small').textContent = effect(target.checked)
    offerSaving(target)
  }
}
