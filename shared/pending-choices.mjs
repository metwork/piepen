// The categories chosen for payments that the bank has only reserved. Every sync replaces the
// reservations, so the choices are kept apart from them until the bookings arrive.
import { distance } from './dates.mjs'
import { normalizeShop } from './merchants.mjs'
import { payeeOf } from './payee-in-text.mjs'
import { budgetDate } from './purchases.mjs'
import { withoutVisa } from './rows.mjs'

// One of the names can be cut off.
function sameShop(a, b) {
  const [one, other] = [a, b].map((r) => withoutVisa(normalizeShop(payeeOf(r))))
  return one.startsWith(other) || other.startsWith(one)
}
// So many days can pass until a payment is booked.
const longest = 21
// How many days a reservation or a booking is away from the payment that a choice was made for. The
// bank can change its reference and the day it expects, but not the day of a purchase. A fuel pump
// reserves more than it books, so with another amount it has to be the same day.
function gap(choice, r) {
  if (choice.account !== r.account) return Infinity
  if (choice.bankId && choice.bankId === r.bankId) return -1
  if (!sameShop(choice, r)) return Infinity
  const late = distance(budgetDate(r), budgetDate(choice))
  if (choice.amount !== r.amount) return late ? Infinity : longest + 1
  if (late && choice.purchaseDate && r.purchaseDate) return Infinity
  return late >= -5 && late <= longest ? Math.abs(late) : Infinity
}
// The payment itself. Several of the same shop, amount and day cannot be told apart.
function closest(choice, rows) {
  const gaps = rows.map((r) => gap(choice, r))
  const least = gaps.reduce((a, b) => Math.min(a, b), Infinity)
  return { gap: least, rows: rows.filter((r, i) => gaps[i] === least && least < Infinity) }
}
// Which choice a reservation got its category from.
const origins = new WeakMap()
// The reservations with the categories that were chosen for them.
export function withChoices(s, rows) {
  const found = new Map()
  for (const choice of s.pendingChoices || [])
    for (const r of closest(choice, rows).rows) found.set(r, choice)
  return rows.map((r) => {
    const choice = found.get(r)
    if (!choice) return r
    const chosen = { ...r, cat: choice.cat, noTraining: choice.noTraining }
    origins.set(chosen, choice)
    return chosen
  })
}
// Without a category Piepen decides again. A choice whose booking never came is forgotten after a
// while.
export function choosePending(s, r, cat, noTraining) {
  const others = (s.pendingChoices || []).filter(
    (choice) => choice !== origins.get(r) && distance(r.date, choice.date) < 60,
  )
  s.pendingChoices = cat ? [...others, { ...r, cat, noTraining }] : others
}
// Hands the choices on to the bookings that have just arrived. What the user chose also settles
// that a booking is no transfer. A choice stays while its reservation is still open. Until then a
// booking with another amount is another purchase.
export function settleChoices(s, arrived) {
  const pending = s.accounts.flatMap((a) => a.pending || [])
  s.pendingChoices &&= s.pendingChoices.filter((choice) => {
    const { gap, rows } = closest(choice, arrived)
    const open = closest(choice, pending).gap <= gap
    const { cat, noTraining } = choice
    if (!open || gap <= longest)
      for (const r of rows) Object.assign(r, { cat, noTraining, noTransfer: true })
    return open
  })
}
