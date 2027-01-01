// Refunds keep their bank date and amount. Only the link to the purchase is derived.
import { special } from './category-names.mjs'
import { distance } from './dates.mjs'
import { findShop } from './merchants.mjs'
import { payee } from './payees.mjs'
import { isCardPayment } from './purchases.mjs'
import { merchant, unnamed, withoutVisa } from './rows.mjs'

const returned = /erstattung|retoure|storno|refund|reversal|r(?:ü|ue)ck(?:zahlung|gabe|buchung)/i
function reference(r) {
  const text = (r.name + ' ' + (r.note || '')).toLowerCase()
  return (
    text.match(/\b\d{3}-\d{7}-\d{7}\b/)?.[0] ||
    text.match(
      /\b(?:bestell(?:ung|nummer|nr)?|order|referenz|reference)(?:\s*(?:id|nr|number))?[\s.:#-]+([\da-z-]{5,})\b/,
    )?.[1]
  )
}

export function linkRefunds(s, protectedRow) {
  const refunds = new Map()
  const purchases = new Map()
  // Process earlier credits first, even when the bank sends the rows in reverse order.
  const rows = s.rows
    .filter((r) => r.amount && r.date && !r.transfer)
    .sort((a, b) => a.date.localeCompare(b.date) || a.amount - b.amount)
  for (const r of rows) {
    if (r.amount > 0 && (protectedRow(r) || r.fileCat || r.noRule)) continue
    const name = payee(r, s)
    if (!name || name === unnamed) continue
    const shop = findShop(r, s)
    if (shop?.cat === special.savings || r.cat === special.savings || r.fileCat === special.savings)
      continue
    const partner = shop?.id || withoutVisa(merchant({ name }))
    const key = JSON.stringify([r.account, partner])
    const ref = reference(r)
    if (r.amount < 0) {
      if (!purchases.has(key)) purchases.set(key, [])
      purchases.get(key).push({ r, ref, left: -r.amount })
      continue
    }
    const explicit = returned.test(r.name + ' ' + (r.note || ''))
    const matches = []
    let hasReference = false
    const past = purchases.get(key) || []
    for (let i = past.length - 1; i >= 0; i--) {
      const item = past[i]
      if (distance(r.date, item.r.date) > 120) break
      if (ref && item.ref && ref !== item.ref) continue
      const linked = ref && ref === item.ref
      if (linked) hasReference = true
      if (item.left < r.amount) continue
      // A private repayment can also say "Erstattung". Require purchase evidence.
      if (!linked) {
        if (!shop && !isCardPayment(item.r) && !/\b(?:gmbh|ltd|inc|kg|ug)\b/i.test(item.r.name))
          continue
        if (!explicit && item.left !== r.amount) continue
      }
      matches.push({ item, linked })
    }
    const candidates = hasReference ? matches.filter((m) => m.linked) : matches
    if (candidates.length !== 1) continue
    const { item } = candidates[0]
    item.left -= r.amount
    refunds.set(r, item.r)
  }
  Object.defineProperty(s, 'refunds', { configurable: true, value: refunds })
}
