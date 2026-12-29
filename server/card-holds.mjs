// Reservations and the bookings they become. The day of the purchase moves on to the booking.
import { day, unnamed } from '../shared/engine.mjs'
import { cardDates } from '../shared/purchases.mjs'
import { key, withoutVisa } from '../shared/rows.mjs'

const merchant = (r) => withoutVisa(key(r))
const time = (r) => /Zeit\s*[: ]?\s*(\d{2}:\d{2})/i.exec(r.note || '')?.[1]

// Reconcile within this account only. Consume each posting at most once. Returns the reservations
// that are still open.
export function settleCards(rows, previous, pending, today) {
  const claimed = new Set()
  const old = previous.map((r) => ({ ...r, ...cardDates(r, today) }))
  const priorById = new Map(old.filter((r) => r.bankId).map((r) => [r.bankId, r]))
  if (!old.length && !pending.length) return pending
  // Reserve exact references first, even if a similar hold appears earlier in the response.
  for (const hold of [...old, ...pending]) {
    const posted = hold.bankId && rows.get(hold.bankId)
    if (posted) claimed.add(posted)
  }
  const cards = Map.groupBy(
    [...rows.values()].filter((r) => r.amount < 0),
    merchant,
  )
  function match(hold, allowMissingDate) {
    if (hold.bankId && rows.has(hold.bankId)) return rows.get(hold.bankId)
    if (!hold.purchaseDate || !merchant(hold) || hold.name === unnamed) return
    const candidates = (cards.get(merchant(hold)) || []).filter(
      (r) =>
        !claimed.has(r) &&
        r.amount === hold.amount &&
        (!time(r) || !time(hold) || time(r) === time(hold)) &&
        (r.purchaseDate
          ? r.purchaseDate === hold.purchaseDate
          : allowMissingDate &&
            r.date >= hold.purchaseDate &&
            r.date <= day(hold.purchaseDate, 21)),
    )
    if (candidates.length === 1) return candidates[0]
  }
  function settle(hold, posted) {
    claimed.add(posted)
    if (hold.purchaseDate) posted.purchaseDate = hold.purchaseDate
    else if (!posted.purchaseDate && hold.reservedOn) posted.reservedOn = hold.reservedOn
  }
  const remaining = []
  for (const hold of pending) {
    const prior = hold.bankId && priorById.get(hold.bankId)
    if (prior?.purchaseDate) hold.purchaseDate = prior.purchaseDate
    if (prior?.reservedOn && !hold.purchaseDate) hold.reservedOn = prior.reservedOn
    const posted = match(hold, false)
    if (posted) settle(hold, posted)
    else remaining.push(hold)
  }
  for (const hold of old) {
    if (hold.bankId && remaining.some((r) => r.bankId === hold.bankId)) continue
    const posted = match(hold, true)
    if (posted) settle(hold, posted)
  }
  return remaining
}
