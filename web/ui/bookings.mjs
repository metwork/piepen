// How bookings are described, in lists as well as in windows about one of them.
import { categoryInfo, pendingRows } from '../../shared/engine.mjs'
import { t } from '../../shared/language.mjs'
import { budgetDate } from '../../shared/purchases.mjs'
import { labelText, paint } from './category-look.mjs'
import { btn, date, esc, fmt, icon, signed } from './dom.mjs'
import { bookingBadge, shopLine, shopTitle } from './shops.mjs'
import { account, app, contractIdOf } from './state.mjs'
import { newDot } from './unseen.mjs'

// What Piepen knows about the category of a booking, including the one of its contract.
export const bookingInfo = (r) => categoryInfo(r, app.data, contractIdOf(r))
export const bookingCategory = (r) => bookingInfo(r).cat

// Where the category comes from without a choice for this booking.
export const automaticInfo = (r, contractId) =>
  categoryInfo({ ...r, cat: '', transfer: false }, app.data, contractId)

export const longDate = (d) => date(d, { day: 'numeric', month: 'short', year: 'numeric' })
export const signedAmount = (r) => (app.hidden ? fmt(0) : signed(r.amount))
// The purpose without the long reference number some banks put in front, such as
// "1234567890123/PP.1234.PP/.". Dates, invoice and customer numbers stay.
export function shortPurpose(note) {
  const words = (note || '')
    .replace(/^(?:mandatereference:.*?,\s*creditorid:.*?,\s*)?remittanceinformation:\s*/is, '')
    .trim()
    .split(/\s+/)
  const first = words.findIndex((word) => !/\d{12}/.test(word))
  const text = words.slice(Math.max(first, 0)).join(' ')
  // PayPal can leave out the shop. The words around it say nothing alone.
  return /[^\s\p{P}]/u.test(text.replace(/\bihr einkauf bei\b|\bpp\.\d+\.pp\b/gi, '')) ? text : ''
}

// A skipped occurrence is reversible and never edits the underlying contract.
export function pendingAction(r) {
  return (
    'hold-' +
    pendingRows(app.data, app.today).findIndex(
      (p) =>
        p.account === r.account &&
        p.bankId === r.bankId &&
        p.date === (r.originalDate || r.date) &&
        p.amount === r.amount &&
        p.name === r.name &&
        p.note === r.note,
    )
  )
}

export function rows(list, showDate = true) {
  return (
    list
      .map((r) => {
        const cat = bookingCategory(r)
        return btn(
          r.pending ? pendingAction(r) : 'edit-' + app.data.rows.indexOf(r),
          shopLine(r, r.pending ? '' : newDot(r)) +
            (app.active.some((c) => c.rows.includes(r)) ? icon('repeat') : '') +
            '<small><i class="catdot" style="background:' +
            paint(cat) +
            '"></i>' +
            esc(labelText(cat)) +
            (r.pending ? ' · ' + t('Pending') : '') +
            (app.page === 'transactions' ? ' · ' + esc(account(r.account).name) : '') +
            '</small></span>' +
            (showDate
              ? '<time>' +
                (r.date === app.today ? t('Today') : date(r.pending ? budgetDate(r) : r.date)) +
                '</time>'
              : '') +
            '<b class="' +
            (r.amount > 0 ? 'green' : '') +
            '">' +
            signedAmount(r) +
            '</b>',
          'row',
        )
      })
      .join('') || '<p>' + t('No matching transactions.') + '</p>'
  )
}
// The top of a window about one booking, payment or contract.
export function itemHeader(r, note, title = shopTitle(r)) {
  return (
    '<div class="txSummary">' +
    bookingBadge(r, title) +
    '<div><strong>' +
    esc(title) +
    '</strong><small>' +
    note +
    '</small></div>' +
    '<b class="' +
    (r.amount > 0 ? 'green' : '') +
    '">' +
    signedAmount(r) +
    '</b></div>'
  )
}
