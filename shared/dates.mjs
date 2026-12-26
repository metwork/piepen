// Calendar dates as ISO strings in UTC, plus euro amounts in cents.
import { decimalSign, t } from './language.mjs'

// How far back the bookings of an account are fetched.
export const historyRanges = () => ({
  '90d': t('90 days'),
  '180d': t('180 days'),
  '1y': t('1 year'),
  '2y': t('2 years'),
  '3y': t('3 years'),
  '5y': t('5 years'),
})
// How often the server fetches on its own. Many banks allow only four such fetches a day.
export const syncIntervals = () => ({
  '6h': t('Every 6 hours'),
  '8h': t('Every 8 hours'),
  '12h': t('Every 12 hours'),
  '24h': t('Every 24 hours'),
})
export const dayMs = 86400000
export const iso = (d) => d.toISOString().slice(0, 10)
export const day = (date, n) => iso(new Date(Date.parse(date) + dayMs * n))
// Today on this device.
export function localDay() {
  const now = new Date()
  return iso(new Date(+now - now.getTimezoneOffset() * 60000))
}
// Today where the banks are, wherever the server stands.
export const berlinDay = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
export const validDate = (d) =>
  typeof d === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) &&
  iso(new Date(d)) === d
// The same day n months later, or the last one of a shorter month. Grouping the bookings asks for
// this tens of thousands of times, so it does without date objects.
export function month(date, n, dom = Number(date.slice(-2))) {
  const months = 12 * Number(date.slice(0, 4)) + Number(date.slice(5, 7)) - 1 + n
  const year = Math.floor(months / 12),
    index = months - 12 * year
  const leap = !(year % 4) && (year % 100 || !(year % 400))
  const last = index === 1 ? (leap ? 29 : 28) : [3, 5, 8, 10].includes(index) ? 30 : 31
  const two = (value) => String(value).padStart(2, '0')
  return year + '-' + two(index + 1) + '-' + two(Math.min(dom, last))
}
export const sum = (rows) => rows.reduce((n, r) => n + r.amount, 0)
// TARGET closing days, including Good Friday and Easter Monday.
export function bankDay(d, direction) {
  if (!direction) return d
  for (; ; d = day(d, direction)) {
    const year = +d.slice(0, 4)
    const century = Math.floor(year / 100),
      gold = year % 19
    const h =
      (19 * gold + century - Math.floor(century / 4) - Math.floor((8 * century + 13) / 25) + 15) %
      30
    const i = h - Math.floor(h / 28) * (1 - Math.floor(29 / (h + 1)) * Math.floor((21 - gold) / 11))
    const j = (year + Math.floor(year / 4) + i + 2 - century + Math.floor(century / 4)) % 7
    const easter = day(year + '-03-28', i - j)
    if (
      ![0, 6].includes(new Date(d).getUTCDay()) &&
      !['01-01', '05-01', '12-25', '12-26'].includes(d.slice(5)) &&
      d !== day(easter, -2) &&
      d !== day(easter, 1)
    )
      return d
  }
}
export function dueDate(nominal, shift, direction) {
  return bankDay(day(nominal, shift), direction)
}
// Calendar months between two dates, whatever their days are.
export const monthsBetween = (from, to) =>
  12 * (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) +
  Number(to.slice(5, 7)) -
  Number(from.slice(5, 7))
export const distance = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / dayMs)
// Reads "1.234,56" and "1,234.56" alike: the last separator starts the cents. "12,50" holds cents as
// well, but where a comma splits thousands, "1,234" does not.
export function cents(v) {
  const text = String(v).replace(/[\s€]|EUR/gi, '')
  const thousands = decimalSign() === '.' && /^[+-]?\d{1,3}(,\d{3})+$/.test(text)
  const a =
    thousands || text.lastIndexOf('.') > text.lastIndexOf(',')
      ? text.replace(/,/g, '')
      : text.replace(/\./g, '').replace(',', '.')
  if (!/^[+-]?\d+(\.\d{0,2})?$/.test(a) || Math.abs(+a) > 1e10) throw Error(t('Invalid amount'))
  return Math.round(+a * 100)
}
