// The day of a purchase, which for a card is earlier than the day the bank books it.
import { distance, validDate } from './dates.mjs'

const card =
  /kaufumsatz|kartenzahlung|karteneinsatz|kartenumsatz|card payment|visa\b|mastercard|apple pay|google pay/i
export const isCardPayment = (r) => !!r.mcc || card.test((r.name || '') + ' ' + (r.note || ''))

// Only use a labelled purchase date. Invoice dates and transfer references are not purchases.
export function purchaseDate(r, today, transactionDate, cardDetails = false) {
  if (r.amount >= 0 || r.transfer) return
  if (validDate(r.purchaseDate)) return r.purchaseDate
  if (!cardDetails && !isCardPayment(r)) return
  const plausible = (d) =>
    validDate(d) && d <= today && (!validDate(r.date) || Math.abs(distance(r.date, d)) <= 45)
  if (plausible(transactionDate)) return transactionDate
  const match =
    /(?:datum|kauf(?:umsatz)?(?: am)?|kartenumsatz vom|kartenzahlung am|vom)\s*:?\s*(\d\d)\.(\d\d)\.(\d{4})(?!\d)/i.exec(
      r.note || '',
    )
  if (match) {
    const d = match[3] + '-' + match[2] + '-' + match[1]
    if (plausible(d)) return d
  }
  // Some card descriptions only include a day and month, even across New Year.
  const short = /KAUFUMSATZ\s+(\d\d)\.(\d\d)(?=\s|$)/i.exec(r.note || '')
  if (short && validDate(r.date)) {
    const year = +r.date.slice(0, 4)
    for (const y of [year, year - 1]) {
      const d = y + '-' + short[2] + '-' + short[1]
      if (plausible(d)) return d
    }
  }
}

// For display and matching only. Period totals follow the bank date.
export function cardDate(r) {
  return r.transfer ? r.date : r.purchaseDate || r.reservedOn || r.date
}
// The last day something is booked for, at least today. Around weekends and holidays the bank dates
// a booking on its next working day, while the balance already contains it.
export const bookedUntil = (s, today) =>
  s.rows.reduce((last, r) => (r.date > last ? r.date : last), today)

// Keep the first observation for matching, never as a claimed purchase date.
export function cardDates(r, today, transactionDate, cardDetails) {
  const purchase = purchaseDate(r, today, transactionDate, cardDetails)
  if (purchase) return { purchaseDate: purchase }
  if (r.pending && r.amount < 0 && (cardDetails || isCardPayment(r)))
    return { reservedOn: r.reservedOn || (r.date < today ? r.date : today) }
  return {}
}
