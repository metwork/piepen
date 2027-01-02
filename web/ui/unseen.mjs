// Bookings that arrived since somebody last looked: a number on each account and on the tab of
// the bookings, and a dot on each booking. The server keeps them, so all devices show the same.
import { bookingKey } from '../../shared/engine.mjs'
import { plural, t } from '../../shared/language.mjs'
import { kindKey } from './account-order.mjs'
import { api } from './api.mjs'
import { esc } from './dom.mjs'
import { account, app, isListed } from './state.mjs'

const seen = new Set() // Seen on this device. An answer still on its way does not bring them back.
const listed = new Set() // Seen in the open list, where their dots stay until it is left.
let waiting = [] // New in the open list, but nobody has used it since they appeared.

// Takes over what the server knows and tells whether that changes anything.
export function updateUnseen(keys = []) {
  const next = new Set(keys.filter((key) => !seen.has(key)))
  const changed = next.size !== app.unseen.size || [...next].some((key) => !app.unseen.has(key))
  app.unseen = next
  return changed
}

// Removes the marks on all devices.
function settle(keys) {
  for (const key of keys) {
    app.unseen.delete(key)
    seen.add(key)
  }
  refreshCircles()
  // Without a connection the next check brings them back, so they are not lost.
  api('seen', { bookings: keys }).catch(() => keys.forEach((key) => seen.delete(key)))
}
const unseenKeys = (rows) =>
  app.unseen.size ? rows.map(bookingKey).filter((key) => app.unseen.has(key)) : []

// Opening a single booking is enough for that one.
export function markSeen(r) {
  const keys = unseenKeys([r])
  if (keys.length) settle(keys)
}

// A list that is merely open somewhere says nothing about whether anybody looks at it. What is
// new in it waits until somebody opens, touches or scrolls it.
export function showList(rows) {
  waiting = unseenKeys(rows)
}
export function useList() {
  if (!waiting.length) return
  for (const key of waiting) listed.add(key)
  settle(waiting)
  waiting = []
}
export function leaveList() {
  listed.clear()
  waiting = []
  app.newOnly = false
}

const isMarked = (key) => app.unseen.has(key) || listed.has(key)
export const isNew = (r) => (app.unseen.size || listed.size) > 0 && isMarked(bookingKey(r))

// The key names what a mark stands for: a booking, an account, a kind of account or all of them.
const circle = (key, label, text = '') =>
  '<b class="' +
  (text ? 'newCount' : 'newDot') +
  '" data-new="' +
  esc(key) +
  '" role="img" aria-label="' +
  label +
  '" title="' +
  label +
  '">' +
  text +
  '</b>'
export function newCounts() {
  const counts = {}
  if (app.unseen.size)
    for (const r of app.data.rows)
      if (isListed(r) && app.unseen.has(bookingKey(r)))
        for (const key of [r.account, kindKey(account(r.account)), '@all'])
          counts[key] = (counts[key] || 0) + 1
  return counts
}
export function countCircle(key, counts) {
  const n = counts[key]
  return n
    ? circle(key, plural(n, '{n} new transaction', '{n} new transactions'), n > 99 ? '99+' : n)
    : ''
}
export const newDot = (r) => (isNew(r) ? circle(bookingKey(r), t('New transaction')) : '')
export const withCircle = (symbol, mark) =>
  mark ? '<span class="marked">' + symbol + mark + '</span>' : symbol

// Brings the marks on screen up to date without rendering the page again.
function refreshCircles() {
  const counts = newCounts()
  for (const mark of document.querySelectorAll('[data-new]')) {
    const key = mark.dataset.new
    if (mark.matches('.newCount')) mark.outerHTML = countCircle(key, counts)
    else if (!isMarked(key)) mark.remove()
  }
}
