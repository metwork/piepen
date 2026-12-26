// Expected payments of contracts: their lines and the window of a single one.
import { payments, setPaymentExcluded } from '../../shared/engine.mjs'
import { t } from '../../shared/language.mjs'
import { budgetDate } from '../../shared/purchases.mjs'
import { itemHeader, pendingAction } from './bookings.mjs'
import { periods } from './contract-lines.mjs'
import { btn, date, esc, fmt, icon, modal, offerSaving, signed, toggle } from './dom.mjs'
import { shopLine } from './shops.mjs'
import { account, app } from './state.mjs'
import { save } from './sync.mjs'

// Only what is special about a payment is named. The day of the week helps where the list is a
// calendar.
export function paymentRows(items, { weekday = false } = {}) {
  const format = { ...(weekday && { weekday: 'short' }), day: 'numeric', month: 'short' }
  return items
    .map((r) => {
      const index = app.active.findIndex((c) => c.id === r.id)
      const due = r.pending ? budgetDate(r) : r.date
      const state = r.pending
        ? t('Pending')
        : r.excluded
          ? t('Excluded')
          : r.overdue && t('Overdue')
      return (
        '<div class="paymentItem">' +
        btn(
          r.pending ? pendingAction(r) : 'payment-' + index + '-' + r.date,
          shopLine(r) +
            '<small class="' +
            (r.overdue && !r.excluded ? 'latePayment' : '') +
            '">' +
            (state ? state + ' · ' : '') +
            (due === app.today ? t('Today') : date(due, format)) +
            '</small></span><b class="' +
            (r.amount > 0 ? 'green' : '') +
            '">' +
            (app.hidden ? fmt(0) : signed(r.amount)) +
            '</b>' +
            icon('right'),
          'row paymentLink',
        ) +
        '</div>'
      )
    })
    .join('')
}
export function paymentDialog(arg) {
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
    ({ planned }) => {
      setPaymentExcluded(app.data, event, !planned)
      return save(planned ? t('Payment included') : t('Payment left out'))
    },
  )
  form.querySelector(':scope > .primary').hidden = true
  form.elements.planned.onchange = ({ target }) => {
    form.querySelector('.txToggle small').textContent = effect(target.checked)
    offerSaving(target)
  }
}
