// Calendar dates as ISO strings in UTC, plus euro amounts in cents.

export const historyRanges = {
  '90d': '90 Tage',
  '180d': '180 Tage',
  '1y': '1 Jahr',
  '2y': '2 Jahre',
  '3y': '3 Jahre',
  '5y': '5 Jahre',
}
// How often the server fetches on its own. Many banks allow only four such fetches a day.
export const syncIntervals = {
  '6h': 'Alle 6 Stunden',
  '8h': 'Alle 8 Stunden',
  '12h': 'Alle 12 Stunden',
  '24h': 'Alle 24 Stunden',
}
export const dayMs = 86400000
export const iso = (d) => d.toISOString().slice(0, 10)
export const day = (date, n) => iso(new Date(Date.parse(date) + dayMs * n))
export const validDate = (d) =>
  typeof d === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) &&
  iso(new Date(d)) === d
export function month(date, n, dom = Number(date.slice(-2))) {
  const t = new Date(date)
  t.setUTCDate(1)
  t.setUTCMonth(t.getUTCMonth() + n)
  const last = new Date(t)
  last.setUTCMonth(last.getUTCMonth() + 1, 0)
  t.setUTCDate(Math.min(dom, last.getUTCDate()))
  return iso(t)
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
export function cents(v) {
  let a = String(v).replace(/[\s€]/g, '').replace(/EUR/gi, '')
  if (a.includes(',')) a = a.replace(/\./g, '').replace(',', '.')
  if (!/^[+-]?\d+(\.\d{0,2})?$/.test(a) || Math.abs(+a) > 1e10) throw Error('Ungültiger Betrag')
  return Math.round(+a * 100)
}
