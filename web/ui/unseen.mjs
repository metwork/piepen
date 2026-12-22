// Bookings that arrived since somebody last looked: a number on each account and a dot on each
// booking. The server keeps them, so all devices show the same.
import { bookingKey } from '../../shared/engine.mjs'
import { kindKey } from './account-order.mjs'
import { plural } from './figures.mjs'
import { account, app } from './state.mjs'
import { api } from './sync.mjs'

const seen = new Set() // Seen on this device. An answer still on its way does not bring them back.
const listed = new Set() // Seen in the open list, where their dots stay until it is left.

// Takes over what the server knows and tells whether that changes anything.
export function updateUnseen(keys = []) {
  const next = new Set(keys.filter((key) => !seen.has(key)))
  const changed = next.size !== app.unseen.size || [...next].some((key) => !app.unseen.has(key))
  app.unseen = next
  return changed
}

export function markSeen(rows) {
  if (!app.unseen.size) return
  const keys = rows.map(bookingKey).filter((key) => app.unseen.has(key))
  if (!keys.length) return
  for (const key of keys) {
    app.unseen.delete(key)
    seen.add(key)
    if (app.page === 'transactions') listed.add(key)
  }
  // Without a connection the next check brings them back, so they are not lost.
  api('seen', { bookings: keys }).catch(() => keys.forEach((key) => seen.delete(key)))
}
export const leaveList = () => listed.clear()

const circle = (label, text = '') =>
  '<b class="' +
  (text ? 'newCount' : 'newDot') +
  '" role="img" aria-label="' +
  label +
  '" title="' +
  label +
  '">' +
  text +
  '</b>'
// How many there are per account and per kind of account.
export function newCounts() {
  const counts = {}
  if (app.unseen.size)
    for (const r of app.data.rows)
      if (app.unseen.has(bookingKey(r)))
        for (const id of [r.account, kindKey(account(r.account))])
          counts[id] = (counts[id] || 0) + 1
  return counts
}
export const countCircle = (n) =>
  n ? circle(plural(n, 'neue Buchung', 'neue Buchungen'), n > 99 ? '99+' : n) : ''
export function newDot(r) {
  const key = bookingKey(r)
  return app.unseen.has(key) || listed.has(key) ? circle('Neue Buchung') : ''
}
export const withCircle = (symbol, mark) =>
  mark ? '<span class="marked">' + symbol + mark + '</span>' : symbol

// Brings the circles behind a dialog up to date without rendering the page again.
export function refreshCircles() {
  const counts = newCounts()
  for (const mark of document.querySelectorAll('main .marked > b')) {
    const { act } = mark.closest('[data-act]').dataset
    const id = act.slice(act.indexOf('-') + 1)
    mark.outerHTML = act.startsWith('ledger-') ? countCircle(counts[id]) : newDot(app.data.rows[id])
  }
}
