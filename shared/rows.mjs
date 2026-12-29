// Identities of transactions and their grouping for lists.
import { sum } from './dates.mjs'

// The name of a booking for which the bank gives neither a counterparty nor a purpose.
export const unnamed = 'Bankbuchung'
export const key = (r) => r.name.trim().toLowerCase().replace(/\s+/g, ' ')
// Groups sorted rows by day. The limit never splits a day, so daily totals stay complete.
export function dayGroups(rows, limit = Infinity) {
  const groups = []
  let shown = 0
  for (const r of rows) {
    let group = groups.at(-1)
    if (group?.date !== r.date) {
      if (shown >= limit) break
      group = { date: r.date, rows: [] }
      groups.push(group)
    }
    group.rows.push(r)
    shown++
  }
  for (const group of groups) {
    const counted = group.rows.filter((r) => !r.transfer)
    group.total = counted.length ? sum(counted) : null
  }
  return { groups, remaining: rows.length - shown }
}
// Leaves out the number of a branch or an order and all that follows.
export const withoutNumber = (name) =>
  name.replace(/\s+(?:filiale\s*)?#?\d{3,}.*$/i, '').trim() || name
export const merchant = (r) => withoutNumber(key(r))
// Some banks only write "VISA" before the name of a shop once the payment is booked.
export const withoutVisa = (name) => name.replace(/^visa\s+/i, '')
export const cycleKey = (r) =>
  (r.account && r.account !== 'main' ? r.account + ':' : '') +
  merchant(r) +
  '|' +
  Math.sign(r.amount)
