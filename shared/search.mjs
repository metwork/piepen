// Booking search. Every word of the query has to match, each in one of three ways:
// the text (payee, purpose, note), also without the marks of its letters ("malpka" for "Małpka"),
// the amount ("29,50", "1.234,50", "1,234.50", "-12", "1234")
// or the date ("17.05.", "17.05.2026", "17.5.26", "17/05/2026", "05.2026", "2026-05-17").
import { latin } from './letters.mjs'

// One or two digits at the end are cents. Before them, separators split groups of three digits.
const amountPattern = /^([+-]?)(\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?:,\d{3})+)(?:[.,](\d\d?))?$/
// Cents for "1.234,50", "1234.50", "€29.50" or "-29,50 €"; whole euros keep exact = false.
function parseAmount(term) {
  const parts = term.replace('€', '').match(amountPattern)
  if (!parts) return null
  const [, sign, whole, decimals = ''] = parts
  return {
    cents: Number(whole.replace(/\D/g, '') + decimals.padEnd(2, '0')),
    exact: !!decimals,
    sign: { '-': -1, '+': 1 }[sign] || 0,
  }
}

function amountMatches(r, amount) {
  if (amount.sign && Math.sign(r.amount) !== amount.sign) return false
  const value = Math.abs(r.amount)
  return amount.exact ? value === amount.cents : Math.trunc(value / 100) === amount.cents / 100
}

const year = (y) => (y.length === 2 ? '20' + y : y)
const two = (n) => n.padStart(2, '0')

// Returns a test for an ISO date, or null when the word is no date.
function parseDate(word) {
  const term = word.replaceAll('/', '.')
  let m = term.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/)
  if (m) return (d) => d.startsWith(m[0])
  m = term.match(/^(\d{1,2})\.(\d{4})$/)
  if (m && +m[1] >= 1 && +m[1] <= 12) return (d) => d.startsWith(m[2] + '-' + two(m[1]))
  m = term.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})?$/) || term.match(/^(\d{1,2})\.(\d{1,2})$/)
  if (!m || +m[1] < 1 || +m[1] > 31 || +m[2] < 1 || +m[2] > 12) return null
  const tail = '-' + two(m[2]) + '-' + two(m[1])
  return m[3] ? (d) => d === year(m[3]) + tail : (d) => d.endsWith(tail)
}

export function matchesSearch(r, text, query) {
  const haystack = text.toLowerCase()
  const plain = latin(haystack)
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((term) => {
      if (haystack.includes(term) || plain.includes(latin(term))) return true
      const amount = parseAmount(term)
      if (amount && amountMatches(r, amount)) return true
      const date = parseDate(term)
      return !!date && [r.date, r.purchaseDate, r.reservedOn].some((d) => d && date(d))
    })
}

// The filter by amount next to it: whether money left ("out") or came in ("in"), and limits in cents
// without a sign. What is not set lets every amount through.
const withinLimits = {
  exact: (value, { from }) => value === from,
  between: (value, { from, to }) => value >= from && value <= to,
  above: (value, { from }) => value > from,
  below: (value, { from }) => value < from,
}
export function matchesAmount(amount, filter) {
  const { direction, kind } = filter
  if (direction && Math.sign(amount) !== { in: 1, out: -1 }[direction]) return false
  return !kind || withinLimits[kind](Math.abs(amount), filter)
}
