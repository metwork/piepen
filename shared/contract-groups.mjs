// Which payments belong together as one contract.
import { category, frequentShops, isEveryday } from './categories.mjs'
import { special } from './category-names.mjs'
import { day, dayMs, distance, month, monthsBetween, validDate } from './dates.mjs'
import { findShop } from './merchants.mjs'
import { paidTo } from './payees.mjs'
import { serviceOf, viaService } from './payment-services.mjs'
import { cycleKey, merchant } from './rows.mjs'

// Months between two payments of a contract.
export const intervals = [1, 2, 3, 6, 12]
// Relative change up to which two payments count as the same amount.
const sameAmount = 0.15
// Keep raw partner keys for existing plans. Only merge aliases with a strong identifier.
export function partnerName(r, s) {
  const name = merchant(r)
  if (/kontoführungspreis|kontofuehrungspreis/i.test(r.name + ' ' + (r.note || '')))
    return 'Kontoführung'
  if (/^(stok )?staatsoberkasse\b/.test(name)) return name.replace(/^stok /, '')
  const service = viaService(name)
  if (service && /\bapple (services|com\/bill)\b/i.test(r.note || '')) return 'Apple Services'
  const shop = findShop(r, s)
  if (
    shop &&
    (service ||
      [
        'Streaming',
        'KI-Abos',
        'Wohnen',
        'Strom & Gas',
        'Internet & Telefon',
        'Mobilfunk',
        'Hosting & Server',
      ].includes(shop.kind || shop.cat) ||
      shop.name === 'Vattenfall')
  )
    return shop.name
  return name.replace(/\s+(gmbh|ag|se|gmbh & co kg)$/, '')
}
// The partner in lists and analyses. Behind a payment service that is the shop. Contracts keep the
// service, because their ids contain it.
export function payeeName(r, s) {
  const name = partnerName(r, s)
  return serviceOf(name) ? partnerName(paidTo(r, s), s) : name
}
// Payments that a service collected for different shops are no contract. Beside three or more at one
// shop a single other one does not matter.
export function mixedShops(rows, s) {
  const names = rows
    .slice(0, 6)
    .map((r) => payeeName(r, s))
    .filter((name) => !serviceOf(name))
  const most = Math.max(0, ...names.map((name) => names.filter((x) => x === name).length))
  return names.length - most > (most > 2 ? 1 : 0)
}
// Bookings with the same key have the same partner, account and direction.
export const partnerKey = (r, s) => cycleKey({ ...r, name: partnerName(r, s) })
export function purpose(r) {
  const text = r.note || ''
  return (
    text.match(/\b(miete|strom|gas|nebenkosten|kaltmiete|warmmiete)\b/i)?.[0].toLowerCase() ||
    text.match(/mandatereference:\s*([^,\s]+)/i)?.[1] ||
    ''
  )
}
const byDate = (a, b) => a.date.localeCompare(b.date)
const byFirst = ([a], [b]) => byDate(a, b)
const dayOf = (date) => Date.parse(date) / dayMs
// How well a payment continues a series, by date and amount. Less is better.
function trackCost({ rows, due, source }, r, at, now) {
  // The nearest date. This runs very often with many payments.
  let gap = Infinity,
    i = 0
  for (let n = 0; n < due.length; n++) {
    const days = Math.abs(due[n] - at)
    if (days < gap) [gap, i] = [days, n]
  }
  if (gap > 5) return Infinity
  const prev = source || rows.at(-1)
  // While the usual payment can still come, less than half of it is something else.
  if (now <= due[i] + 5 && Math.abs(r.amount) * 2 < Math.abs(prev.amount)) return Infinity
  const diff = Math.abs(r.amount - prev.amount) / Math.abs(prev.amount)
  const a = purpose(r),
    b = purpose(prev)
  const other = a && b && a !== b
  if (other && diff > sameAmount) return Infinity
  const skipped = source ? 1 : intervals[i % intervals.length]
  return gap + Math.min(diff * 12, 8) + (other ? 6 : 0) + skipped
}
// Sorts the payments of one partner into series. Each continues the one it fits best, unless a
// payment a few days later fits that one better. Schedules entered by hand compete for the payments
// on their dates and come first in the result. The rule tells which payments are a salary.
export function trackRows(rows, today, schedules = [], rule = { isPay: () => false }) {
  const tracks = schedules.map(({ source, dates }) => ({ source, rows: [], due: dates.map(dayOf) }))
  const sorted = rows.slice().sort(byDate)
  const days = sorted.map((r) => dayOf(r.date))
  const now = dayOf(today)
  const search = (i, taken) => {
    let best = { cost: Infinity }
    for (const track of tracks) {
      const cost = taken?.has(track) ? Infinity : trackCost(track, sorted[i], days[i], now)
      if (cost < best.cost) best = { track, cost, size: track.rows.length }
    }
    return best
  }
  // A series that was just continued is not due for a while. So what was found for a payment
  // stays valid until its own series is taken.
  const found = []
  const nearest = (i) => {
    const last = found[i]
    return last && last.track?.rows.length === last.size ? last : (found[i] = search(i))
  }
  const waits = ({ track, cost }, i) => {
    for (let j = i + 1; j < sorted.length && days[j] - days[i] <= 10; j++) {
      const other = nearest(j)
      if (other.track === track && other.cost < cost) return true
    }
    return false
  }
  for (const [i, r] of sorted.entries()) {
    const taken = new Set()
    let best = nearest(i)
    while (best.track && waits(best, i)) best = search(i, taken.add(best.track))
    const track = best.track || { rows: [] }
    if (!best.track) tracks.push(track)
    track.rows.push(r)
    if (track.source) track.due = track.due.filter((d) => d > days[i] + 5)
    else {
      // A salary that was five days early or late can also go on from its usual day.
      const prev = rule.isPay(r) && track.rows.at(-2)
      const step = prev && intervals.find((n) => offset(prev, r, n) === 5)
      const dates = step ? [month(prev.date, step), r.date] : [r.date]
      track.due = dates.flatMap((date) => intervals.map((n) => dayOf(month(date, n))))
    }
  }
  const series = tracks.map((t) => withoutFalseStart(t.rows))
  return schedules.length ? series : withShifted(series, today, rule)
}
// Three payments are a series, or two with the same amount.
const recurs = (t) => t.length >= 3 || (t.length === 2 && t[0].amount === t[1].amount)
// Puts a salary that came up to two weeks early or late once back into the series that misses it.
// Without that it is in no series, begins another one or stands in one with another amount. Those
// of about the same amount go first.
function withShifted(tracks, today, { isPay, isApart }) {
  const pay = new Set(tracks.flat().filter(isPay))
  const salaries = tracks.filter((t) => recurs(t) && t.some((r) => pay.has(r)))
  if (!salaries.length) return tracks
  const moved = new Map()
  const odd = (t) =>
    t.filter((r, i) => i > 1 && closePrice(t[i - 1], t[i - 2]) && !closePrice(r, t[i - 1]))
  // A bonus can seem to begin a series.
  const begin = (t) => (t[2] && closePrice(t[1], t[2]) && !closePrice(t[0], t[1]) ? 1 : 0)
  const partsOf = (t, alike) =>
    recurs(t) ? [t.slice(begin(t)), ...(alike ? odd(t) : []).map((r) => [r])] : t.map((r) => [r])
  for (const alike of [true, false])
    for (const part of tracks.flatMap((t) => partsOf(t, alike)).sort(byFirst)) {
      const [r] = part
      if (moved.has(r)) continue
      // What has another category and amount is something else, such as a bonus.
      const fits = (x) =>
        (alike ? closePrice(r, x) : x.amount * 2 >= r.amount) &&
        (x.amount === r.amount || (pay.has(x) && pay.has(r)))
      const [best] = salaries
        .filter((t) => !t.includes(r) && !moved.has(t[0]))
        .flatMap((t) => shifted(t, t.filter(fits), part, alike, today) || [])
        .filter((x) => !isApart(x.last, r))
        .sort((a, b) => a.cost - b.cost)
      if (!best) continue
      for (const x of part) moved.set(x, best.track)
      best.track.splice(0, best.track.length, ...best.rows)
    }
  return tracks.map((t) => t.filter((r) => (moved.get(r) || t) === t)).filter((t) => t.length)
}
// The series together with a salary that it misses, which can be a single payment or the first one
// of a later series. Null if it does not go on from what is paid already. While the usual one can
// still come, another amount is something else.
function shifted(track, paid, part, alike, today) {
  const [r, ...others] = part
  const before = paid.filter((x) => x.date <= r.date).reverse()
  const next = paid.find((x) => x.date > r.date)
  const [last] = before
  if (!last || (next && others.length)) return null
  if (!before.slice(0, 3).some((x) => r.amount * 2 >= x.amount)) return null
  const rows = next ? [next, r, ...before] : [r, ...before]
  const interval = intervals.find(
    (n) =>
      (!next || offset(last, next, 2 * n) <= 5) &&
      (alike || next || today > day(month(last.date, n), 5) || offset(last, r, n) <= 5) &&
      salaryDay(rows, n),
  )
  if (!interval) return null
  // What came on the usual day instead is something else.
  const due = month(last.date, interval)
  const own = track.filter((x) => paid.includes(x) || Math.abs(distance(x.date, due)) > 5)
  // Exactly the same amount tells most. Else the one which is overdue came late rather than that
  // another one came early.
  const late = distance(r.date, due)
  const cost = (r.amount === last.amount ? 0 : 30) + (late < 0 ? 15 - late : late)
  return { track, last, cost, rows: [...own, ...part].sort(byDate) }
}
// Payments before a steady series with less than half or more than double its amount only
// happened to fit its dates.
function withoutFalseStart(rows) {
  const steady = (r, i) => rows[i + 2] && closePrice(rows[i + 1], r) && closePrice(rows[i + 2], r)
  const first = rows.findIndex(steady)
  const share = (r) => Math.abs(r.amount / rows[first].amount)
  const other = (r) => share(r) < 0.5 || share(r) > 2
  return first > 0 && rows.slice(0, first).every(other) ? rows.slice(first) : rows
}
// One screen or one save groups the same state several times. withGroupCache keeps the grouping for
// that pass only, so an edit afterwards can never see an outdated result.
let groupCache = null
export function withGroupCache(run) {
  const outer = groupCache
  groupCache ??= new WeakMap()
  try {
    return run()
  } finally {
    groupCache = outer
  }
}
export function contractGroups(s, today) {
  if (!groupCache) return groupRows(s, today)
  const byDay = groupCache.get(s) || new Map()
  groupCache.set(s, byDay)
  if (!byDay.has(today)) byDay.set(today, groupRows(s, today))
  // Callers sort and keep these lists, so each gets its own copies.
  return new Map([...byDay.get(today)].map(([id, rows]) => [id, rows.slice()]))
}
// A top-up funds a balance. Card purchases and prepaid plans alone are not evidence.
export function isTopUp(r) {
  if (r.amount >= 0) return false
  const text = (r.name + ' ' + (r.note || '')).toLowerCase().replace(/[-_./*]+/g, ' ')
  return (
    /\b(?:top\s*up|aufladung|aufladen|guthabenaufladung|guthabenaufladen|kartenaufladung|baraufladung|prepaidaufladung|walletaufladung|mensakartenaufladung)\b/.test(
      text,
    ) ||
    /\b(?:mensakarte|prepaid|wallet|guthaben)\b.{0,30}\b(?:reload|recharge|aufgeladen|nachladen)\b/.test(
      text,
    ) ||
    /\b(?:reload|recharge|add funds|load)\b.{0,30}\b(?:wallet|prepaid|balance)\b/.test(text)
  )
}
// Payments of one partner, plus the manual schedules whose first payment came from them.
function partnerBuckets(s, today, add) {
  const buckets = new Map()
  const bucket = (r) => {
    const id = partnerKey(r, s)
    if (!buckets.has(id)) buckets.set(id, { rows: [], manual: [] })
    return buckets.get(id)
  }
  for (const [id, p] of Object.entries(s.plans || {})) {
    if (p.source && s.accounts?.some((a) => a.id === p.source.account)) {
      bucket(p.source).manual.push([id, p])
      add(id)
    }
  }
  for (const r of s.rows) {
    if (!r.amount || r.transfer || s.refunds?.has(r)) continue
    if (r.contractId) {
      if (r.contractId !== 'none') add(r.contractId, r)
      continue
    }
    bucket(r).rows.push(r)
  }
  return buckets
}
// Days between a date and the closest one with this day of the month.
const dayGap = (date, dom) =>
  Math.min(...[-1, 0, 1].map((n) => Math.abs(distance(month(date, n, dom), date))))
// How far a payment is from a contract that has one on another date: in days and by amount. The
// same amount outweighs a few days. Above the limit the exact result does not matter.
function misfit(r, { date, amount }, interval, limit = Infinity) {
  const diff = Math.abs(r.amount - amount) / Math.abs(amount)
  const cost = diff && Math.min(5 + diff * 20, 15)
  if (cost > limit) return cost
  const n = Math.round(monthsBetween(date, r.date) / interval) * interval
  return cost + Math.min(...[n - interval, n, n + interval].map((k) => offset({ date }, r, k)))
}
// The dates of a schedule up to a day.
function plannedDates({ start, end }, interval, last) {
  const dates = []
  for (let n = 0, date = start; date <= last && !(end && date > end); date = month(start, n)) {
    dates.push(date)
    n += interval
  }
  return dates
}
// Tells whether a contract keeps a payment beside schedules. Its own ones at the usual distance to
// another are certain. Others stay if they fit it at least as well as a schedule, and one that is
// not among its own also needs a gap to fill.
function claim(own, interval, toSchedule) {
  const days = own.map((r) => dayOf(r.date))
  // Days to the closest other payment, for each month of the interval.
  const gap = (r) =>
    Math.min(...own.map((x, i) => (x === r ? Infinity : Math.abs(days[i] - dayOf(r.date))))) /
    interval
  const linked = own.filter((r) => gap(r) <= 40)
  const fits = (r) => {
    const others = (linked.length ? linked : own).filter((x) => x !== r)
    const limit = toSchedule(r)
    return !others.length || others.some((x) => misfit(r, x, interval, limit) <= limit)
  }
  return (r) => {
    const free = gap(r) >= 22
    if (own.includes(r)) return (free && gap(r) <= 40) || fits(r)
    return free && fits(r)
  }
}
// Contracts the user has confirmed keep their payments beside schedules entered by hand. Such a
// schedule only gets one payment for each of its dates and earlier ones out of the rhythm of a
// contract, and only what fits it better. Returns whether a payment stays where it is.
function keeper(rows, manual, s, today, divide) {
  // Joined contracts are one, with the settings of the chosen one. One whose payments are not among
  // these has nothing to keep.
  const chosen = (id) => s.mergedContracts?.[id] || id
  const confirmed = (list) =>
    divide(list)
      .map(([id, own]) => [chosen(id), own])
      .filter(([id, own]) => own.length && s.cycles[id] && !s.plans[id]?.source)
  const known = manual.length ? confirmed(rows) : []
  if (!known.length) return () => false
  // A payment that is booked for a later day needs its date as well.
  const latest = rows.reduce((last, r) => (r.date > last ? r.date : last), today)
  // The first payment of each contract is its own, whenever a schedule starts.
  const first = known
    .map(([, own]) => own.map((r) => r.date).sort()[0])
    .sort()
    .at(-1)
  const schedules = manual
    .map(([id, plan]) => ({ ...plan, id, interval: s.cycles[id] }))
    .filter((p) => validDate(p.start) && intervals.includes(p.interval))
    .filter((p) => !known.some(([id]) => id === chosen(p.id)))
    .map((p) => ({
      interval: p.interval,
      source: { ...p.source, date: p.start },
      dates: plannedDates(p, p.interval, day(latest, 5)).filter((d) => d > day(first, 5)),
    }))
  const planned = new Set(trackRows(rows, today, schedules).slice(0, schedules.length).flat())
  const toSchedule = (r) => Math.min(...schedules.map((p) => misfit(r, p.source, p.interval)))
  const contracts = confirmed(rows.filter((r) => !planned.has(r))).map(([id, own]) => {
    const { end } = s.plans[id] || {}
    const inTime = (r) => !end || r.date <= end
    const claims = claim(own.filter(inTime), s.cycles[id], toSchedule)
    return (r) => inTime(r) && (planned.has(r) || own.includes(r)) && claims(r)
  })
  // An identifier can name the payment its contract begins with.
  const named = (r) =>
    known.some(([id]) => (id + '|').includes('|' + r.date + '|' + r.amount + '|'))
  return (r) => named(r) || contracts.some((keeps) => keeps(r))
}
// Whether a payment fits a schedule entered by hand: with about its amount on any day, with up to
// half more or less only a few days from the due date.
export const fitsSchedule = (change, days) => change < 0.16 || (days <= 4 && change <= 0.5)
// Gives each payment to the closest manual schedule by date and amount. Returns the rest.
function assignManual(rows, manual, keeps, add) {
  const rest = []
  for (const r of rows) {
    let match,
      best = Infinity
    for (const [id, p] of manual) {
      const delta = dayGap(r.date, +p.start.slice(-2))
      const diff = Math.abs(Math.abs(r.amount) - p.amount) / p.amount
      const cost = delta + Math.min(diff * 20, 15)
      if (cost < best && fitsSchedule(diff, delta)) {
        match = id
        best = cost
      }
    }
    if (match && !keeps(r)) add(match, r)
    else rest.push(r)
  }
  return rest
}
// Payments with less than 19 days between some of them are more than one monthly series.
export function isCrowded(rows) {
  const sorted = rows.slice().sort(byDate)
  return sorted.some((r, i) => i && distance(r.date, sorted[i - 1].date) < 19)
}
// Several contracts with one partner, such as two insurance policies, form separate tracks.
function recurringTracks(rest, canonical, s, generic, today, starts) {
  const cat = category(rest[0], s)
  const canSplit = rest[0].amount > 0 || (!isEveryday(s, cat) && !frequentShops.includes(cat))
  const crowded = isCrowded(rest)
  const rule = salaryRule(s, [canonical, ...starts.map((x) => x.id)], starts)
  const tracks = canSplit && rest.length >= 3 && crowded ? trackRows(rest, today, [], rule) : []
  const recurring = tracks.filter(recurs)
  const split =
    (recurring.length >= 2 &&
      (rest[0].amount > 0 ||
        ((starts.length || recurring.length <= 6) &&
          recurring.some(
            (t) =>
              t.length >= 3 ||
              purpose(t[0]) ||
              t[0].amount !== recurring[0][0].amount ||
              canonical !== cycleKey(t[0]),
          )))) ||
    (recurring.length && (rest[0].amount > 0 || generic))
  // Payments that keep their distance are one series at most.
  const single = crowded ? recurring.length === 1 && recurring[0] : rest.slice().sort(byDate)
  return { recurring, split, single }
}
// Beside one series of always the same amount there can be other payments, for example to a
// person who gets the rent. They are none of its payments.
function withoutOthers(rest, recurring) {
  const [track] = recurring
  const recent = track?.slice(-3)
  if (recurring.length !== 1 || recent.some((r) => !closePrice(r, recent[0]))) return rest
  return rest.filter((r) => track.some((x) => x === r || closePrice(x, r)))
}
// Whether a series is a salary, by the category of the contract or of its last payment.
export const isSalarySeries = (s, id, last) =>
  last.amount > 0 && (s.plans?.[id]?.cat || category(last, s)) === special.salary
// For payments with one of these identifiers: which are a salary, and whether the user keeps one
// apart from an earlier one, by the end of the contract in between or by a decision about another
// contract that begins with it.
function salaryRule(s, ids, starts = []) {
  const plans = ids.flatMap((id) => s.plans?.[id] || [])
  const chosen = ids.find((id) => s.plans?.[id]?.cat === special.salary)
  return {
    isPay: (r) => r.amount > 0 && category(r, s, chosen) === special.salary,
    isApart: (last, r) =>
      starts.some((x) => begins(r, x)) ||
      plans.some((p) => p.end && last.date <= p.end && p.end < r.date),
  }
}
// The day on which the newest payment of a salary was due, null if the payments do not have this
// interval. One of them can come up to two weeks early or late, for example before Christmas. That
// takes three regular ones beside it, or two of about the same amount.
export function salaryDay([last, prev, older, prior], interval, confirmed) {
  const off = prev && offset(prev, last, interval)
  if (off <= 4) return last.date
  if (!older) return null
  const sure = (r) => confirmed || closePrice(r, older) || offset(prior || r, older, interval) <= 5
  const before = offset(older, prev, interval)
  const again = offset(older, last, 2 * interval)
  // The one before came at another time, and this one on the usual day again.
  if (before <= 15 && again <= 5 && (before > 4 || again < before))
    return sure(last) ? last.date : null
  return before <= 5 && off <= 15 && sure(prev) ? month(prev.date, interval) : null
}
// Whether a date of a contract entered by hand is paid: from four days before it until four days
// before the next one. A salary can come two weeks early if the one before it has come. Of two
// salaries each goes on with the one of its amount, else with the one at its time of the month.
export function isPaid(rows, date, { interval, dom }, salary) {
  const from = day(date, -4)
  const until = day(month(date, interval, dom), -4)
  if (rows.some((r) => r.date >= from && r.date < until)) return true
  if (!salary) return false
  const first = day(date, -15)
  const before = month(date, -interval, dom)
  const older = rows.filter((r) => r.date >= day(before, -20) && r.date < first)
  return rows.some((r) => {
    if (r.date < first || r.date >= from) return false
    const gap = (x, d) => Math.abs(distance(x.date, d))
    const sameTime = (x) => gap(x, month(r.date, -interval)) < Math.min(gap(x, before), 5)
    const change = (list) => Math.min(...list.map((x) => Math.abs(x.amount - r.amount)))
    const usual = older.filter((x) => !sameTime(x))
    return usual.length ? change(usual) < change(older.filter(sameTime)) : older.length === 1
  })
}
// The months between the payments of a series, newest first, if it is regular: as confirmed or
// with two equal amounts or three dates.
function steadyInterval(rows, confirmed, salary) {
  const [last, prev, older] = rows
  if (confirmed || !prev) return confirmed || 0
  // Only look closer at what can fit, there are many payments.
  const gap = monthsBetween(prev.date, last.date)
  const n = intervals.find((n) => Math.abs(n - gap) <= 1 && offset(prev, last, n) <= 5)
  if (n && (prev.amount === last.amount || (older && offset(older, prev, n) <= 5))) return n
  return (salary && intervals.find((n) => salaryDay(rows, n))) || 0
}
// Between two dates of a regular series, a payment with another amount is something else, such as
// a refund. Returns the date at which the usual one is still due then.
export function stillDue(s, id, rows, r) {
  const [last] = rows
  if (!last || closePrice(r, last)) return null
  const salary = isSalarySeries(s, id, last)
  const step = steadyInterval(rows, s.cycles[id], salary)
  if (!step) return null
  const from = (salary && salaryDay(rows, step, s.cycles[id])) || last.date
  let due = month(from, step)
  // At least half of the amount belongs to a date that is near or has passed. A salary with a
  // bonus can come two weeks early.
  const near = distance(due, r.date) <= (salary ? 15 : 5)
  if (near && Math.abs(r.amount) * 2 >= Math.abs(last.amount)) return null
  for (let n = 2; r.date > day(due, 5); n++) due = month(from, n * step)
  return due
}
// Near its date, what the provider of a subscription debits is the payment for it, however small.
// The price can have changed, or a balance with the payment service covered a part. This only
// holds if the provider debits nothing else.
export const paysSubscription = (r, due, s) =>
  Math.abs(distance(r.date, due)) <= 5 && !!subscription(r, s)
// Takes out what is something else. What the user assigned can be the usual payment as well.
function withoutExtras(s, today, id, rows, assigned = []) {
  if (s.cycles[id] === 0) return rows
  const sorted = [...rows, ...assigned].sort(byDate)
  const own = []
  for (const [i, r] of sorted.entries()) {
    const due = stillDue(s, id, own, r)
    // If the usual payment did not come, one near its date replaces it. One on another day does as
    // well once the next one keeps the interval to it. The usual amount can come two weeks late.
    const replaces = () => {
      const near = (x, days) => Math.abs(distance(x.date, due)) <= days
      const later = sorted.slice(i + 1)
      if (later.some((x) => near(x, closePrice(x, own[0]) ? 15 : 5))) return false
      const step = steadyInterval(own, s.cycles[id], isSalarySeries(s, id, own[0]))
      return near(r, 5) || later.some((x) => offset(r, x, step) <= 5)
    }
    const certain = () =>
      paysSubscription(r, due, s) &&
      sorted.slice(0, i).every((x) => own.includes(x) || assigned.includes(x))
    if (!due || ((today > day(due, 5) || certain()) && replaces())) own.unshift(r)
  }
  return rows.filter((r) => own.includes(r))
}
// Contract identifiers the user's settings refer to. Reusing them keeps those settings.
function savedContractIds(s) {
  return new Set([
    ...Object.keys(s.cycles),
    ...Object.keys(s.mergedContracts || {}),
    ...Object.values(s.mergedContracts || {}),
    ...(s.separateContracts || []).flat(),
    ...Object.keys(s.plans || {}),
    ...(s.excludedPayments || []).flatMap((value) => {
      try {
        return [JSON.parse(value)[0]]
      } catch {
        return []
      }
    }),
  ])
}
// Saved identifiers of single series. Each names the payment its series once began with, or the one
// with which the user began a contract outside of the others.
function savedStarts(s) {
  return [...savedContractIds(s)].sort().flatMap((id) => {
    const [, base, date, amount, own] = /^(.*)\|(\d{4}-\d\d-\d\d)\|(-?\d+)(\|own)?$/.exec(id) || []
    return base ? [{ id, base, date, amount: +amount, own: !!own }] : []
  })
}
export const datedId = (base, r) => base + '|' + r.date + '|' + r.amount
export const ownId = (base, r) => datedId(base, r) + '|own'
export const settled = (s, id) => s.cycles[id] != null || !!s.plans?.[id]
const begins = (r, start) => r.date === start.date && r.amount === start.amount
// The series a saved identifier belongs to: the one that begins with its payment or has it. If the
// payment was taken out since, the one that begins on the same day of another month with the same
// amount. The amount of a contract can differ after one of the usual intervals.
function seriesOf(s, start, series) {
  const same = (r) => begins(r, start)
  const goesOn = (r, i) =>
    closePrice(r, start) ||
    (!i && s.cycles[start.id] !== 0 && intervals.some((n) => offset(start, r, n) <= 5))
  const day = +start.date.slice(-2)
  const gap = (t) => Math.min(...t.filter(goesOn).map((r) => dayGap(r.date, day)))
  return (
    series.find(([r]) => same(r)) ||
    series.find((t) => t.some(same)) ||
    series.filter((t) => gap(t) <= 5).sort((x, y) => gap(x) - gap(y))[0]
  )
}
// Of several identifiers in one series the latest counts whose payment is still there. One that is
// no contract only counts if there is no other.
function savedId(s, starts, series, rows) {
  const own = starts.filter((x) => seriesOf(s, x, series) === rows)
  const present = own.filter((x) => rows.some((r) => begins(r, x)))
  const list = present.length ? present : own
  return (list.findLast((x) => s.cycles[x.id] !== 0) || list[0])?.id
}
// Divides payments of one partner into series and gives each its identifier.
function partnerSeries(s, today, saved, canonical, manual, rest) {
  if (!rest.length) return []
  const keys = [...new Set(rest.map(cycleKey))]
  // That a payment service is no contract says nothing about the shops Piepen knows behind it.
  const isService = (k) => rest.some((r) => cycleKey(r) === k && serviceOf(r.name))
  const decided = (k) => s.cycles[k] || (s.cycles[k] === 0 && !isService(k))
  const pinned = [...new Set([...keys, canonical])].filter(
    (k) => !s.plans?.[k]?.source && (s.plans?.[k] || decided(k)),
  )
  if (pinned.length > 1) return keys.map((k) => [k, rest.filter((r) => cycleKey(r) === k)])
  const base = pinned[0] || canonical
  const starts = saved.filter((x) => x.base === base && !x.own)
  // Without a contract with this partner, only those stay that the user confirmed one by one.
  const rejected = s.cycles[base] === 0
  if (rejected && !starts.some((x) => s.cycles[x.id])) return []
  const allowed = (list) => (rejected ? list.filter(([id]) => s.cycles[id]) : list)
  const named = pinned.length > 0 && !rejected
  // Preserve user-defined schedules and assignments, including split tracks.
  if (!s.cycles[base] && !rest.some((r) => s.cycles[datedId(base, r)])) {
    const payments = rest.filter((r) => !isTopUp(r))
    if (!payments.length) return []
    if (payments.length !== rest.length) rest = payments
  }
  const generic = viaService(merchant(rest[0])) && canonical === cycleKey(rest[0])
  const { recurring, split, single } = recurringTracks(rest, canonical, s, generic, today, starts)
  if (generic && !pinned.length && !manual.length && !starts.length) return []
  if (!split) rest = withoutOthers(rest, recurring)
  if (!split && !manual.length)
    return allowed([[(!named && single && savedId(s, starts, [single], single)) || base, rest]])
  const series = split ? recurring : [rest.slice().sort(byDate)]
  const used = new Set()
  if (named && s.plans?.[base]?.amount)
    series.sort(
      (a, b) =>
        Number(b.some((r) => Math.abs(r.amount) === s.plans[base].amount)) -
        Number(a.some((r) => Math.abs(r.amount) === s.plans[base].amount)),
    )
  // The settings without a date are not for a contract that the user began. A series with several
  // payments before that one is another contract.
  const isOwn = (t) =>
    saved.some((x) => {
      const paid = x.own && x.base === canonical ? rest.filter((r) => begins(r, x)) : []
      return paid.length > 0 && paid.every((r) => t.slice(0, 2).includes(r))
    })
  const divided = series.map((t) => {
    let id = savedId(s, starts, series, t) || datedId(base, t[0])
    if (named && !used.has(base) && !isOwn(t)) id = base
    if (used.has(id)) id += '|' + used.size
    used.add(id)
    return [id, t]
  })
  return allowed(divided)
}
// The payments of a contract that the user began with one outside of the others: this one and what
// continues it at the same shop. A later payment can have half or double its amount, an earlier one
// needs about the same. Those of other contracts stay.
function ownSeries(s, today, start, list, found, assigned) {
  const same = (r) => begins(r, start)
  // Of two equal payments on one day it is the one that fits the others less.
  const company = (r) => {
    const [id, rows = []] = found.find(([, rows]) => rows.includes(r)) || []
    return rows.length + (settled(s, id) ? list.length : 0)
  }
  const [first = s.rows.find((r) => same(r) && partnerKey(r, s) === start.base)] = list
    .filter(same)
    .sort((a, b) => company(a) - company(b))
  if (!first) return []
  const shop = payeeName(first, s)
  const share = (r) => r.amount / first.amount
  const fits = (r) =>
    r.date < first.date ? closePrice(first, r) : share(r) >= 0.5 && share(r) <= 2
  const others = new Set(
    found
      .filter(([id, rows]) => settled(s, id) || !(rows.includes(first) || mixedShops(rows, s)))
      .flatMap(([, rows]) => rows),
  )
  const free = list.filter(
    (r) => r === first || (fits(r) && !others.has(r) && payeeName(r, s) === shop),
  )
  const tracks = trackRows(free, today, [], salaryRule(s, [start.id]))
  // If the user took out the payment since, the ones like it remain.
  const track = tracks.find((t) => t.includes(first)) || seriesOf(s, start, tracks) || []
  const own = withoutExtras(s, today, start.id, track, assigned)
  return track.filter((r) => r === first || own.includes(r))
}
function groupRows(s, today) {
  const groups = new Map()
  const add = (id, r) => {
    if (!groups.has(id)) groups.set(id, [])
    if (r) groups.get(id).push(r)
  }
  const saved = savedStarts(s)
  for (const [canonical, { rows, manual }] of partnerBuckets(s, today, add)) {
    const without = ([id, own]) => [id, withoutExtras(s, today, id, own, groups.get(id))]
    const divide = (list) => {
      let found = partnerSeries(s, today, saved, canonical, manual, list).map(without)
      for (const start of saved) {
        if (!start.own || start.base !== canonical || !settled(s, start.id)) continue
        const own = ownSeries(s, today, start, list, found, groups.get(start.id))
        found = found.map(([id, rows]) => [id, rows.filter((r) => !own.includes(r))])
        found.push([start.id, own])
      }
      return found
    }
    const keeps = keeper(rows, manual, s, today, divide)
    for (const [id, list] of divide(assignManual(rows, manual, keeps, add)))
      for (const r of list) add(id, r)
  }
  return addFromFile(joinAccountChanges(groups, s), s)
}
// A file can know that older payments belong to a contract although Piepen does not find them on its
// own. They come last, so they change nothing about what it finds. Without that contract they stay
// where they are, and also in one that the user has made of older payments or begun with one.
function addFromFile(groups, s) {
  // With other payments of the same partner, an unconfirmed contract is named after its first one.
  // These came later, so it is the contract that began first.
  const present = (id) =>
    groups.has(id) ? id : [...groups.keys()].filter((x) => x.startsWith(id + '|')).sort()[0]
  const moving = new Map()
  for (const r of s.rows)
    if (r.fileContract && r.amount && !r.transfer && !r.contractId && !s.refunds?.has(r)) {
      const id = present(r.fileContract)
      if (id) moving.set(r, id)
    }
  if (!moving.size) return groups
  for (const [id, rows] of groups) {
    const older = rows.filter((r) => r.imported)
    const mine = older.length === rows.length || older.some((r) => id.endsWith(ownId('', r)))
    const stay = mine && settled(s, id)
    const rest = stay ? rows : rows.filter((r) => !moving.has(r))
    for (const r of rest) moving.delete(r)
    groups.set(id, rest)
  }
  for (const [r, id] of moving) groups.get(id).push(r)
  for (const [id, rows] of groups) if (!rows.length && !settled(s, id)) groups.delete(id)
  return groups
}
// Merchant recognition is supporting evidence, never a schedule on its own.
const subscriptionCategories = new Set(['Streaming', 'KI-Abos', 'Hosting & Server'])
export function subscription(r, s) {
  const shop = r.amount < 0 && findShop(r, s)
  return shop && subscriptionCategories.has(shop.kind || shop.cat) ? shop.id : null
}
export const offset = (older, newer, n) => Math.abs(distance(month(older.date, n), newer.date))
export const closePrice = (a, b) => Math.abs(a.amount - b.amount) <= Math.abs(b.amount) * sameAmount

// A switch requires disjoint histories and evidence of the same cadence or price. The settings of
// the user stay with the contract, so the identifier that has them counts, else the latest one.
function joinAccountChanges(groups, s) {
  const byPartner = new Map()
  for (const [id, rows] of groups) {
    if (
      !rows.length ||
      rows[0].amount >= 0 ||
      id.includes('|-1|') ||
      s.plans?.[id]?.source ||
      s.plans?.[id]?.end ||
      rows.some((r) => r.contractId)
    )
      continue
    const name = partnerName(rows[0], s)
    const known = subscription(rows[0], s)
    const cat = category(rows[0], s)
    if (
      !name ||
      (!known && (isEveryday(s, cat) || frequentShops.includes(cat) || viaService(name)))
    )
      continue
    const key = JSON.stringify([known, name, known ? null : purpose(rows[0])])
    if (!byPartner.has(key)) byPartner.set(key, [])
    byPartner.get(key).push({ id, rows, known })
  }
  for (const parts of byPartner.values()) {
    if (parts.length < 2) continue
    for (const p of parts) p.rows.sort(byDate)
    parts.sort((a, b) => a.rows[0].date.localeCompare(b.rows[0].date))
    for (let i = 1; i < parts.length; i++) {
      const before = parts[i - 1],
        after = parts[i]
      const prev = before.rows.at(-1),
        first = after.rows[0]
      const saved = [before, after].filter((p) => settled(s, p.id))
      if (
        prev.account === first.account ||
        distance(first.date, prev.date) < 18 ||
        saved.length > 1
      )
        continue
      const same = closePrice(first, prev)
      const compatible = intervals.some((n) => {
        const prior = before.rows.length > 1 && offset(before.rows.at(-2), prev, n) <= 5
        const later = after.rows.length > 1 && offset(first, after.rows[1], n) <= 5
        const delta = offset(prev, first, n)
        if (!prior && !later) return false
        if (!after.known) return same && delta <= 4 && prior
        return (
          (same && delta <= 16) || (delta <= 4 && ((prior && later) || after.rows.length === 1))
        )
      })
      if (!compatible || before.rows.length + after.rows.length < 3) continue
      after.rows.unshift(...before.rows)
      groups.delete(before.id)
      groups.delete(after.id)
      after.id = (saved[0] || after).id
      groups.set(after.id, after.rows)
    }
  }
  return groups
}
