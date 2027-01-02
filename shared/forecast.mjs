// Balance forecasts, available income and statistics derived from contracts.
import { special } from './category-names.mjs'
import { day, distance, dueDate, month, sum, dayMs } from './dates.mjs'
import { category, parentOf } from './categories.mjs'
import {
  closePrice,
  fitsSchedule,
  isPaid,
  partnerName,
  paysSubscription,
  purpose,
  stillDue,
} from './contract-groups.mjs'
import { accountIds, archiveFor, contracts, incomePeriod, paymentStart } from './contracts.mjs'
import { t } from './language.mjs'
import { ownerEvidence, pendingRows, prepare } from './ledger.mjs'
import { ownTransfer } from './own-payments.mjs'
import { viaService } from './payment-services.mjs'
import { bookedUntil } from './purchases.mjs'
import { unnamed } from './rows.mjs'

function dailyProfile(s, today, recent, fixed, days, active) {
  const groups = new Map(),
    weeks = Array(Math.ceil(days / 7)).fill(0)
  const spend = recent.filter((r) => r.amount < 0 && !fixed.has(r))
  for (const r of spend) weeks[Math.floor(distance(today, r.date) / 7)] -= r.amount
  const sorted = weeks.slice(0, Math.floor(days / 7)).sort((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length / 2)]
  const nonzero = sorted.filter((v) => v > 0)
  const typical = median || (nonzero.length >= 3 ? nonzero[Math.floor(nonzero.length / 2)] : 0)
  const cap = sorted.length >= 4 && typical > 0 ? typical * 2 : Infinity
  const weight = (i) => (days < 42 ? 1 : Math.pow(0.5, i / 45))
  const history = Array.from({ length: days }, (_, i) => day(today, -i))
  const salary = active.filter((c) => c.amount > 0 && category(c, s) === special.salary)
  const paydays = salary.flatMap((c) =>
    c.rows.map((r) => r.date).filter((d) => distance(today, d) < 97),
  )
  const limit = day(today, 374)
  for (const c of salary)
    for (
      let d = c.nominal;
      d <= limit && (!c.end || day(d, c.shift) <= c.end);
      d = month(d, c.interval, c.dom)
    )
      paydays.push(day(d, c.shift))
  const afterPay = (d) => paydays.some((p) => d >= p && distance(d, p) < 7)
  const phase = salary.some((c) => c.rows.length >= 3) && days >= 56
  const weekday = (d) => new Date(d).getUTCDay()
  let total = 0,
    paid = 0
  const exposure = Array(7).fill(0)
  for (const [i, d] of history.entries()) {
    total += weight(i)
    exposure[weekday(d)] += weight(i)
    if (phase && afterPay(d)) paid += weight(i)
  }
  const archive = archiveFor(s, today)
    .filter((a) => distance(today, a.date) > 1)
    .slice(-35)
  const estimated = archive.map((a) => day(a.date, 1))
  // The days a category can be compared on. A new one has no estimates from before.
  const comparable = (name) => {
    const first = archive.findIndex((a) => Object.hasOwn(a.costs, name))
    return new Set(first < 0 ? [] : estimated.slice(first))
  }
  for (const r of spend) {
    const name = category(r, s)
    if (!groups.has(name))
      groups.set(name, {
        name,
        observed: comparable(name),
        dates: new Set(),
        week: Array(7).fill(0),
        paid: 0,
        actual: 0,
        total: 0,
      })
    const g = groups.get(name),
      age = distance(today, r.date)
    const amount = -r.amount * Math.min(1, cap / weeks[Math.floor(age / 7)])
    const w = amount * weight(age)
    g.dates.add(r.date)
    g.total += w
    g.week[weekday(r.date)] += w
    if (phase && afterPay(r.date)) g.paid += w
    if (g.observed.has(r.date)) g.actual += amount
  }
  for (const g of groups.values()) {
    const dates = [...g.dates].sort().reverse()
    const expected = archive.reduce(
      (v, a) => v + (Object.hasOwn(a.costs, g.name) ? a.costs[g.name] : 0),
      0,
    )
    const factor =
      g.observed.size >= 21 && expected && dates.length >= 4
        ? Math.max(0.8, Math.min(1.2, 1 + 0.35 * (g.actual / expected - 1)))
        : 1
    g.base = (g.total / total) * factor
    g.period =
      dates.length >= 4 &&
      [7, 14].find((n) =>
        dates.slice(0, 3).every((d, i) => Math.abs(distance(d, dates[i + 1]) - n) <= 1),
      )
    g.last = dates[0]
    if (g.period && distance(today, g.last) > g.period + 2) g.period = 0
    g.pattern = days >= 28 && dates.length >= 4 && dates.length < days * 0.8
    // Smooth sparse weekday samples toward the average, then normalize across the week.
    const rates = g.week.map((v, i) => (v + (2 * g.total) / total) / (exposure[i] + 2))
    g.rates = rates.map((v) => (v * 7) / rates.reduce((a, b) => a + b, 0))
  }
  const mean = sorted.reduce((a, b) => a + Math.min(b, cap), 0) / (sorted.length || 1)
  const deviation = Math.sqrt(
    sorted.reduce((v, w) => v + (Math.min(w, cap) - mean) ** 2, 0) / (sorted.length || 1),
  )
  const spread = sorted.length < 4 || !mean ? 0.45 : Math.min(0.6, Math.max(0.15, deviation / mean))
  function costs(date) {
    const items = []
    for (const g of groups.values()) {
      let value = g.base
      if (g.period) value *= distance(date, g.last) % g.period === 0 ? g.period : 0
      else if (g.pattern) {
        value *= g.rates[weekday(date)]
        if (paid && paid < total) {
          const share = paid / total
          const bias = Math.max(-0.15, Math.min(0.15, 0.4 * (g.paid / g.total - share)))
          value *= afterPay(date) ? 1 + bias / share : 1 - bias / (1 - share)
        }
      }
      if (value > 0) items.push({ name: g.name, value })
    }
    return items
  }
  return { costs, spread }
}
export function paymentContracts(s, today, start = paymentStart(s, today)) {
  return contracts(s, today, { includeEnded: true, includeToday: true, retainFrom: start })
}
export function paymentKey(c, date = c.next) {
  return JSON.stringify([c.id, date])
}
export function setPaymentExcluded(s, c, excluded) {
  const keys = new Set(s.excludedPayments || [])
  if (excluded) keys.add(paymentKey(c))
  else keys.delete(paymentKey(c))
  s.excludedPayments = [...keys]
}
// Expand each series without modifying the contract objects used by the editor.
export function payments(s, today, end, series = paymentContracts(s, today)) {
  const excluded = new Set(s.excludedPayments || [])
  const events = []
  for (const c of series) {
    let { next, nominal } = c
    const salary = c.amount > 0 && category(c, s) === special.salary
    while (next && next <= end && (!c.end || next <= c.end)) {
      // Manual due dates are anchored to the plan.
      if (!s.plans?.[c.id]?.source || !isPaid(c.rows, next, c, salary))
        events.push({
          ...c,
          nominal,
          next,
          date: next,
          salary,
          overdue: next < today,
          excluded: excluded.has(paymentKey(c, next)),
        })
      nominal = month(nominal, c.interval, c.dom)
      next = dueDate(nominal, c.shift, c.direction)
    }
  }
  return events.sort((a, b) => a.date.localeCompare(b.date))
}
// Whether a contract holds all payments to its partner, or from them. Beside a salary only those of
// about its amount count.
function onlyContract(s, e, name, pay) {
  const own = new Set(e.rows)
  const other = (r) =>
    !own.has(r) &&
    !r.transfer &&
    r.account === e.account &&
    r.amount * e.amount > 0 &&
    (!pay || closePrice(r, pay))
  return !s.rows.some((r) => other(r) && partnerName(r, s) === name)
}
// Whether a reservation can be the payment of a contract. The rules are those for bookings, so
// nothing changes once it is booked: a few days and up to half of the expected amount do not
// matter. Without other payments to the partner it can also be more and at a greater distance, and
// for a subscription less. A salary of about the usual amount can come early beside a bonus.
function settles(s, r, e, change, late) {
  const planned = s.plans?.[e.id]?.source
  const source = e.rows[0] || planned || e
  const name = partnerName(r, s)
  // What was paid from an account that is closed by now goes on with another one.
  const moved = s.accounts?.some((a) => a.closed && a.id === e.account)
  if ((e.account !== r.account && !moved) || r.amount * e.amount <= 0) return false
  if (!name || r.name === unnamed || name !== partnerName(source, s)) return false
  const paid = () => late >= -4 || isPaid([r, ...e.rows], e.date, e, e.salary)
  if (planned) return fitsSchedule(change, Math.abs(late)) && paid()
  if (purpose(source) && purpose(r) && purpose(source) !== purpose(r)) return false
  // While the usual payment can still come, this is something else.
  const due = stillDue(s, e.id, e.rows, r)
  if (due && !paysSubscription(r, due, s)) return false
  if (!due && change <= 0.5 && Math.abs(late) <= 5) return true
  return late >= -15 && onlyContract(s, e, name, e.salary && closePrice(r, source) && r)
}
// How far a reservation is from the amount of a contract. Like a booking it is compared with the last
// payment as well, which after a lower price can be closer than what is planned.
function amountChange(s, r, { id, amount, rows: [last] }) {
  const amounts = last && !s.plans?.[id]?.source ? [amount, last.amount] : [amount]
  return Math.min(...amounts.map((n) => Math.abs(r.amount - n) / Math.abs(n)))
}
// Every reservation counts exactly once, like the booking it becomes. The contract payment it
// settles is not expected any more, even with parallel equal subscriptions.
export function scheduledPayments(
  s,
  today,
  end,
  series = paymentContracts(s, today),
  matchOriginalDate = false,
) {
  const holds = []
  // The check of a card reserves nothing.
  const pendingBookings = pendingRows(s, today).filter((r) => r.amount)
  const owner = pendingBookings.length && ownerEvidence(s)
  for (const r of pendingBookings) {
    const date = r.date < today ? today : r.date
    holds.push({
      r: ownTransfer(s, r, owner) ? { ...r, transfer: true } : r,
      date,
      matchDate: matchOriginalDate ? r.date : date,
    })
  }
  // The day of a reservation and the due date can lie on different sides of the end.
  const last = holds.reduce((a, { date }) => (date > a ? date : a), end)
  const events = payments(s, today, day(last, 15), series)
  const pairs = []
  for (const hold of holds)
    for (const event of events) {
      const change = amountChange(s, hold.r, event)
      const late = distance(hold.matchDate, event.date)
      if (!settles(s, { ...hold.r, date: hold.matchDate }, event, change, late)) continue
      // One that is overdue comes before the next one, unless that is due in a few days.
      pairs.push({ hold, event, change, days: late < -5 ? 31 - late : Math.abs(late) })
    }
  // The closest amounts find each other first, then the closest days.
  pairs.sort((a, b) => a.change - b.change || a.days - b.days)
  const settled = new Set()
  for (const { hold, event } of pairs) {
    if (hold.event || settled.has(event)) continue
    hold.event = event
    settled.add(event)
  }
  // While the salary is late, the period goes on. What the bank has reserved is spent by then.
  const inTime = ({ r, date }) => date <= end || (end < today && r.amount < 0)
  const pending = holds.filter(inTime).map(({ r, date, event }) => ({
    ...r,
    date,
    originalDate: r.date,
    matchedContract: event?.id,
    matchedPayment: event && paymentKey(event),
    cat: r.cat || event?.cat || category(r, s),
  }))
  const expected = events.filter((e) => e.date <= end && !settled.has(e))
  return [...expected, ...pending].sort((a, b) => a.date.localeCompare(b.date))
}
// The payments of contracts that the bank has reserved already, each with its reservation. That
// one keeps its own date, also if it is older than today.
export function reservedPayments(s, today, series) {
  const holds = scheduledPayments(s, today, day(today, 31), series).filter((r) => r.matchedPayment)
  return new Map(holds.map((r) => [r.matchedPayment, { ...r, date: r.originalDate }]))
}
// Compare actual debits in common months, not the next date alone.
export function distinctBillingDays(a, b) {
  if (a.interval !== 1 || b.interval !== 1) return false
  const recent = (c) => new Map(c.rows.slice(0, 6).map((r) => [r.date.slice(0, 7), r.date]))
  const left = recent(a),
    right = recent(b)
  const months = [...left.keys()].filter((m) => right.has(m))
  if (months.length < 3) return false
  const stable = (dates) => {
    const days = months.map((m) => Number(dates.get(m).slice(-2)))
    return Math.max(...days) - Math.min(...days) <= 4
  }
  return (
    stable(left) &&
    stable(right) &&
    months.every((m) => {
      const gap = Math.abs(distance(left.get(m), right.get(m)))
      const length = distance(m + '-01', month(m + '-01', 1))
      return Math.min(gap, Math.abs(length) - gap) >= 7
    })
  )
}

// A pair is a review hint, never permission to discard a schedule.
export function duplicateContracts(s, active) {
  const buckets = new Map(),
    pairs = []
  for (const c of active) {
    if (!c.next || c.end || c.amount >= 0) continue
    const name = partnerName(c.rows[0] || s.plans?.[c.id]?.source || c, s)
      .trim()
      .toLowerCase()
    if (!name || viaService(name)) continue
    const key = JSON.stringify([name, c.amount])
    const others = buckets.get(key) || []
    for (const other of others) {
      if (!s.separateContracts?.some((pair) => pair.includes(other.id) && pair.includes(c.id)))
        pairs.push([other, c])
    }
    others.push(c)
    buckets.set(key, others)
  }
  return pairs
}

export function decidePair(s, keep, other, merge, details) {
  if (!duplicateContracts(s, [keep, other]).length || keep.id === other.id)
    throw Error(t('Please check the contracts again.'))
  if (!merge) {
    if (details) {
      const pair = [keep, other]
      const plans = pair.map((c, i) => {
        const title = details[i]?.title?.trim()
        if (!title || title.length > 200)
          throw Error(t('Please enter a name with at most 200 characters for both contracts.'))
        return { ...s.plans[c.id], title, cat: details[i].cat || '' }
      })
      // Naming both says as well that they are contracts.
      pair.forEach((c, i) => {
        s.plans[c.id] = plans[i]
        s.cycles[c.id] = c.interval
      })
    }
    s.separateContracts ??= []
    s.separateContracts.push([keep.id, other.id])
    return
  }
  s.mergedContracts ??= {}
  for (const [id, target] of Object.entries(s.mergedContracts))
    if (target === other.id) s.mergedContracts[id] = keep.id
  s.mergedContracts[other.id] = keep.id
  s.cycles[keep.id] = keep.interval
  // The bookings of both follow one category. The chosen series only has to have one.
  const cat = s.plans?.[keep.id]?.cat || s.plans?.[other.id]?.cat
  if (cat) s.plans[keep.id] = { ...s.plans[keep.id], cat }
}

// Look across month boundaries without extending the actual budget or reviving stale series.
export function missingDebits(s, today) {
  const start = day(today, -45)
  const series = paymentContracts(s, today, start).filter((c) => c.amount < 0 && !c.end)
  const events = scheduledPayments(s, today, today, series, true)
  // While the bank sends nothing, nobody knows whether the debit came.
  const heard = new Map((s.accounts || []).map((a) => [a.id, a.transactionsAt]))
  const until = ({ account }) => {
    const stamp = heard.get(account)
    return stamp === undefined ? today : (stamp || '').slice(0, 10)
  }
  const missing = new Map()
  for (const e of events) {
    if (
      !e.rows ||
      e.excluded ||
      e.date < start ||
      day(e.date, 7) > today ||
      day(e.date, 7) > until(e) ||
      e.rows.some((r) => r.date >= e.date)
    )
      continue
    if (s.dismissedDebits?.includes(paymentKey(e))) continue
    missing.set(e.id, e)
  }
  return [...missing.values()]
}
// Whether the balance as the bank reports it already contains the reservations.
export const containsPending = (a) => ['ITAV', 'CLAV', 'XPCD'].includes(a.balanceType)
export function forecast(s, today, n, mode = 'real', startOfPeriod = paymentStart(s, today)) {
  // Keep historical contract charges out of estimated daily spending even after cancellation.
  const series = paymentContracts(s, today, startOfPeriod)
  const schedule = new Map()
  const included = new Set((s.accounts || []).filter(containsPending).map((a) => a.id))
  for (const event of scheduledPayments(s, today, day(today, n), series)) {
    // Available/expected balances may already include holds.
    if (event.pending && included.has(event.account)) continue
    if (event.excluded) continue
    const bucket = event.date <= today ? day(today, 1) : event.date
    if (!schedule.has(bucket)) schedule.set(bucket, [])
    schedule.get(bucket).push(event)
  }
  const active = series.filter((c) => c.next)
  const fixed = new Set(series.flatMap((c) => c.rows.filter((r) => !c.end || r.date <= c.end)))
  const start = day(today, -89)
  const recent = s.rows.filter((r) => !r.transfer && r.date >= start && r.date <= today)
  const first = recent.reduce((a, r) => (r.date < a ? r.date : a), today)
  const days = Math.max(1, 1 + distance(today, first))
  const { costs, spread } =
    mode === 'fixed' ? { spread: 0 } : dailyProfile(s, today, recent, fixed, days, active)
  let balance = s.balance,
    low = balance,
    high = balance,
    total = 0
  const points = []
  for (let i = 1; i <= n; i++) {
    const date = day(today, i)
    // The first projected balance includes unpaid amounts already due.
    const events = schedule.get(date) || []
    const items = mode === 'fixed' ? [] : costs(date)
    const estimates = items
      .map(({ name, value }) => ({
        name,
        amount: -Math.round(value * (mode === 'safe' ? 1 + spread : 1)),
      }))
      .filter((r) => r.amount)
    const variable = sum(estimates),
      known = sum(events)
    total += variable
    balance += known + variable
    low += known - items.reduce((v, r) => v + Math.round(r.value * (1 + spread)), 0)
    high += known - items.reduce((v, r) => v + Math.round(r.value * (1 - spread)), 0)
    points.push({ date, balance, events, estimates, variable, low, high })
  }
  return { points, daily: Math.round(total / n), days, spread }
}
export function captureForecast(s, today) {
  const archive = archiveFor(s, today)
  const { points } = forecast(s, today, 90)
  const costs = Object.fromEntries(points[0].estimates.map((r) => [r.name, -r.amount]))
  const ids = accountIds(s)
  const due = contracts(s, today)
    .filter((c) => c.nominal === points[0].date)
    .map((c) => c.id)
  const balances = Object.fromEntries([1, 7, 30, 60, 90].map((n) => [n, points[n - 1].balance]))
  s.archive = [...archive, { date: today, ids, costs, due, balances }]
}
export function accuracy(s, today) {
  const archive = archiveFor(s, today)
  return [1, 7, 30, 60, 90].flatMap((n) => {
    const a = archive.find((a) => a.date === day(today, -n))
    return a ? [{ n, estimate: a.balances[n], error: s.balance - a.balances[n] }] : []
  })
}
export function available(s, today) {
  const period = incomePeriod(s, today)
  if (!period) return null
  const { start, date } = period
  // While the salary is late, the period goes on.
  const end = date > today ? day(date, -1) : bookedUntil(s, today)
  // Everything the bank has booked counts, also for a later day of the period.
  const booked = s.rows.filter((r) => !r.transfer && r.date >= start && r.date <= end)
  const income = sum(booked.filter((r) => r.amount > 0 && !s.refunds?.has(r)))
  const spent = 0 - sum(booked.filter((r) => r.amount < 0 || s.refunds?.has(r)))
  const days = Math.max(0, distance(date, today))
  const scheduled = scheduledPayments(s, today, day(date, -1), paymentContracts(s, today, start))
  // A transfer can affect the balance of a single account while leaving
  // disposable income unchanged. Only exclude it in the spending statement.
  const expected = [],
    excluded = []
  for (const r of scheduled) {
    // The next salary belongs to the next pay cycle, however late it is.
    if (r.salary && s.availableUntil !== 'month') continue
    if (r.excluded || (r.pending && r.transfer && !r.matchedContract)) excluded.push(r)
    else expected.push(r)
  }
  const incoming = sum(expected.filter((r) => r.amount > 0))
  const fixed = 0 - sum(expected.filter((r) => r.amount < 0))

  return {
    start,
    date,
    end,
    days,
    income,
    spent,
    expected,
    incoming,
    fixed,
    booked,
    excluded,
    free: income + incoming - spent - fixed,
  }
}
export function review(s, today, contractOf = new Map()) {
  const cutoff = day(today, -30)
  const recent = s.rows.filter((r) => r.date > cutoff)
  const spending = recent.filter((r) => !r.transfer && r.amount < 0)
  const open = spending.filter((r) => category(r, s, contractOf.get(r)) === special.other)
  const result = { count: spending.length, open, comparison: null }
  const history = s.rows.filter((r) => r.date <= cutoff).map((r) => ({ ...r }))
  if (!history.some((r) => r.date <= day(cutoff, -29))) return result
  const past = prepare({
    ...s,
    accounts: s.accounts.map((a) => ({ ...a, pending: [] })),
    rows: history,
  })
  past.balance = s.balance - sum(recent)
  const { points, days } = forecast(past, cutoff, 30)
  if (days < 30) return result
  const due = points.slice(0, -4).flatMap((p) => p.events.map((c) => ({ ...c, date: p.date })))
  const matched = new Set()
  let amountError = 0
  for (const event of due) {
    const hit = recent
      .filter(
        (r) =>
          !matched.has(r) &&
          !r.transfer &&
          (r.contractId
            ? r.contractId === event.id
            : r.account === event.account &&
              Math.sign(r.amount) === Math.sign(event.amount) &&
              partnerName(r, s) === partnerName(event.rows[0] || event, s)) &&
          Math.abs(Date.parse(event.date) - Date.parse(r.date)) <= 4 * dayMs,
      )
      .sort((a, b) => Math.abs(a.amount - event.amount) - Math.abs(b.amount - event.amount))[0]
    if (hit) {
      matched.add(hit)
      amountError += Math.abs(hit.amount - event.amount)
    }
  }
  result.comparison = {
    estimate: points.at(-1).balance,
    due: due.length,
    hits: matched.size,
    amountError,
    days,
  }
  return result
}
export function coverage(balance, points) {
  const low = points.reduce((min, p) => (p.balance < min.balance ? p : min), { balance })
  return { low, first: balance < 0 ? { balance } : points.find((p) => p.balance < 0) }
}
// The payments of a period by what they are for. "ignored" holds those that do not count.
export function statementGroups(s, active, posted, expected, excluded, contractOf = new Map()) {
  const fixed = new Map(
    active.flatMap((c) => c.rows.filter((r) => !c.end || r.date <= c.end).map((r) => [r, c])),
  )
  const group = (name) => ({ name, booked: [], pending: [], expected: [] })
  const groups = {
    income: group(t('Income')),
    contracts: group(t('Contracts')),
    savings: group(t('Savings & investments')),
    other: group(t('Other spending')),
    ignored: group(t('Not counted')),
  }
  const isSaving = (cat) => (parentOf(s, cat) || cat) === special.savings
  function bookedIn(r) {
    if (r.transfer) return groups.ignored
    const purchase = s.refunds?.get(r)
    if (purchase) return bookedIn(purchase)
    if (r.amount > 0) return groups.income
    const c = fixed.get(r)
    if (isSaving(category(r, s, contractOf.get(r))) || (c && isSaving(c.cat))) return groups.savings
    return c ? groups.contracts : groups.other
  }
  function expectedIn(r) {
    if (r.amount > 0) return groups.income
    if (isSaving(r.cat)) return groups.savings
    return r.pending && !r.matchedContract ? groups.other : groups.contracts
  }
  for (const r of posted) bookedIn(r).booked.push(r)
  for (const r of expected) expectedIn(r)[r.pending ? 'pending' : 'expected'].push(r)
  for (const r of excluded) groups.ignored[r.pending ? 'pending' : 'expected'].push(r)
  return groups
}
// How much of the money for everyday spending is still left, from 0 to 1. That money is
// the income minus contracts and savings; other spending in the period uses it up.
export function freeShare(s, active, v, contractOf) {
  const { other } = statementGroups(s, active, v.booked, v.expected, v.excluded, contractOf)
  const room = v.free - sum(other.booked) - sum(other.pending) - sum(other.expected)
  return room > 0 ? Math.min(1, Math.max(0, v.free / room)) : 0
}
