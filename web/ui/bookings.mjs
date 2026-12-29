// How bookings are described, in lists as well as in windows about one of them.
import { categoryInfo, pendingRows } from '../../shared/engine.mjs'
import { t } from '../../shared/language.mjs'
import { budgetDate } from '../../shared/purchases.mjs'
import { dot, labelText } from './category-look.mjs'
import { amountTag, btn, date, esc, icon } from './dom.mjs'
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

// One line of a list. The note follows the category, the mark the name.
export const bookingRow = (act, r, cat, { fresh = '', mark = '', note = '', day = '' }) =>
  btn(
    act,
    shopLine(r, fresh) +
      mark +
      '<small>' +
      dot(cat) +
      esc(labelText(cat)) +
      note +
      '</small></span>' +
      (day && '<time>' + (day === app.today ? t('Today') : date(day)) + '</time>') +
      amountTag(r.amount),
    'row',
  )
export function rows(list, showDate = true) {
  const row = (r) =>
    bookingRow(
      r.pending ? pendingAction(r) : 'edit-' + app.data.rows.indexOf(r),
      r,
      bookingCategory(r),
      {
        fresh: r.pending ? '' : newDot(r),
        mark: app.active.some((c) => c.rows.includes(r)) ? icon('repeat') : '',
        note:
          (r.pending ? ' · ' + t('Pending') : '') +
          (app.page === 'transactions' ? ' · ' + esc(account(r.account).name) : ''),
        day: !showDate ? '' : r.pending ? budgetDate(r) : r.date,
      },
    )
  return list.map(row).join('') || '<p>' + t('No matching transactions.') + '</p>'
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
    amountTag(r.amount) +
    '</div>'
  )
}
