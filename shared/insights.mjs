// Comparisons over several periods: categories, budgets, savings, fixed costs, unusual
// bookings, the year in review and the emergency fund.
import { special } from './category-names.mjs'
import { category, parentOf } from './categories.mjs'
import { payeeName } from './contract-groups.mjs'
import {
  bookingContracts,
  contracts,
  expectedAmount,
  pastPeriod,
  salaryStarts,
} from './contracts.mjs'
import { day, distance, month, sum } from './dates.mjs'
import { available, statementGroups } from './forecast.mjs'
import { openAccounts } from './ledger.mjs'
import { serviceOf } from './payment-services.mjs'
import { bookedUntil } from './purchases.mjs'

// Banks rarely deliver a booking for the very first day of the requested history.
const startTolerance = 3
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  if (!sorted.length) return 0
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}
const within = (date, { start, end }) => date >= start && date <= end

// The month each salary period is named after, as its first day: the one most of the period falls
// in. With a salary in the middle of the month that is either of two, so the names count on there.
// Otherwise two periods in a row would share a name whenever a short month or a weekend moves them.
function periodMonths(starts, end) {
  const months = []
  for (const [i, start] of starts.entries()) {
    const payday = Number(start.slice(-2))
    const next = i ? month(months[i - 1], 1) : ''
    // Half a month, as with two salaries in one, may be over before that month has begun.
    const reached = next >= month(start, 0, 1) && next < day(starts[i + 1] || end, -7)
    const counted = payday > 12 && payday < 20 && reached
    months.push(counted ? next : month(start, payday > 17 ? 1 : 0, 1))
  }
  return months
}

// Finds the current period (offset 0) and the ones before it (negative offsets). They
// follow the setting for the available income: from salary to salary or by calendar month.
function periodFinder(s, today) {
  const starts = salaryStarts(s, today)
  const now = available(s, today)
  const months = starts && periodMonths(starts, now.end)
  function range(offset) {
    if (offset) return pastPeriod(starts, today, offset)
    if (now) return { start: now.start, end: now.end }
    const [end] = [bookedUntil(s, today), day(month(today, 1, 1), -1)].sort()
    return { start: month(today, 0, 1), end }
  }
  return {
    now,
    salary: !!starts,
    at(offset) {
      const { start, end } = range(offset)
      if (!months) return { offset, start, end, month: start }
      const index = months.length - 1 + offset
      return { offset, start, end, month: months[index] || month(months[0], index) }
    },
  }
}

// The day from which the bookings of all accounts used for everyday spending are known.
// An account whose history starts later would make earlier periods look too cheap.
function historyStart(s, today) {
  const first = new Map(),
    spent = new Map()
  for (const r of s.rows) {
    if (!first.has(r.account) || r.date < first.get(r.account)) first.set(r.account, r.date)
    if (!r.transfer && r.amount < 0 && r.date > day(today, -90) && r.date <= today)
      spent.set(r.account, (spent.get(r.account) || 0) - r.amount)
  }
  const total = [...spent.values()].reduce((a, b) => a + b, 0)
  const used = [...spent].filter(([, amount]) => amount >= total * 0.1).map(([id]) => first.get(id))
  const all = [...first.values()].sort()
  return { first, all: all[0] || today, even: used.sort().at(-1) || all[0] || today }
}

// Everything the calculations below share, so one page reads the bookings only once.
export function insightBase(s, today, active) {
  const finder = periodFinder(s, today)
  const contractOf = bookingContracts(s, today, active)
  const byId = new Map(active.map((c) => [c.id, c]))
  const main = (cat) => parentOf(s, cat) || cat
  const entry = (r, id, pending = false) => {
    const cat = category(r, s, id)
    const contract = byId.get(id)
    return {
      r,
      cat,
      main: main(cat),
      contract,
      pending,
      amount: r.amount,
      date: r.date,
      ...(s.refunds?.has(r) && { refund: true }),
    }
  }
  const hold = (r) => entry(r, r.matchedContract, true)
  const entries = s.rows
    .filter((r) => !r.transfer && r.amount)
    .map((r) => entry(r, contractOf.get(r)))
  // What the available income still expects: reservations and contracts that are due.
  const open = finder.now?.expected || []
  const holds = open.filter((r) => r.pending)
  const due = open
    .filter((r) => !r.pending)
    .map((r) => ({ ...entry(r, r.id), date: r.date < today ? today : r.date }))
  const history = historyStart(s, today)
  const covered = (from) => (p) => distance(from, p.start) <= startTolerance
  // Complete periods before the given one, newest first.
  function complete(offset = 0, limit = 6) {
    const list = Array.from({ length: limit }, (_, i) => finder.at(offset - 1 - i))
    const even = list.filter(covered(history.even))
    const all = list.filter(covered(history.all))
    // Two periods are the least for a usual value. Rather use uneven data than none.
    return even.length >= Math.min(2, all.length)
      ? { list: even, uneven: false }
      : { list: all, uneven: true }
  }
  // All entries of one period, reservations included.
  const during = (offset) => {
    const period = finder.at(offset)
    return [...entries.filter((e) => within(e.date, period)), ...(offset ? [] : holds.map(hold))]
  }
  // Whether the bookings reach back to the beginning of a period.
  const known = (offset) => covered(history.all)(finder.at(offset))
  return {
    s,
    today,
    active,
    contractOf,
    entries,
    due,
    history,
    known,
    during,
    complete,
    main,
    ...finder,
  }
}

const groupTotal = ({ booked, pending, expected }) => sum(booked) + sum(pending) + sum(expected)

// What came in, what was spent and saved, and what is left of one period. The current one
// includes everything still expected, so its rest is the available income.
export function periodStatement(base, offset = 0) {
  const { s, active } = base
  const period = base.at(offset)
  const now = offset ? null : base.now
  // A booking of 0.00 is neither income nor spending.
  const booked = s.rows.filter((r) => r.amount && within(r.date, period))
  const groups = statementGroups(
    s,
    active,
    booked,
    now?.expected || [],
    now?.excluded || [],
    base.contractOf,
  )
  const { ignored, ...counted } = groups
  const [income, contracts, savings, other] = Object.values(counted).map(groupTotal)
  return {
    ...period,
    now,
    groups,
    income,
    spent: 0 - contracts - other,
    saved: 0 - savings,
    left: income + contracts + savings + other,
    expected: Object.values(counted).some((g) => g.expected.length),
  }
}

// A group of the statement split into its main categories, the largest spending first. Another rule
// can name the part for each payment by its category and the payment itself.
export function groupCategories({ s, contractOf, main }, group, partOf = main) {
  const parts = new Map()
  for (const state of ['booked', 'pending', 'expected'])
    for (const r of group[state]) {
      const name = partOf(category(r, s, r.pending ? r.matchedContract : contractOf.get(r)), r)
      if (!parts.has(name)) parts.set(name, { name, booked: [], pending: [], expected: [] })
      parts.get(name)[state].push(r)
    }
  return [...parts.values()].sort((a, b) => groupTotal(a) - groupTotal(b))
}

const spendingEntry = (e) => e.amount < 0 || e.refund
const incomeEntry = (e) => e.amount > 0 && !e.refund
const isExpense = (e) => spendingEntry(e) && e.main !== special.savings

// The amount to expect after the payments of the same contract before the given one. A yearly bill is
// therefore no surprise in the month it is due, but a higher price is.
function expectedPrice(e) {
  const before = e.contract.rows.filter((r) => r.date < e.r.date)
  before.sort((a, b) => b.date.localeCompare(a.date))
  return 0 - (before.length ? expectedAmount(before) : e.amount)
}

// Spending per main category in one period against what is usual. "usual" covers the whole
// period, "pace" the time until the same day. Everyday spending is compared with the median
// of the periods before, so a single large purchase does not shift it. Contracts that are
// still due already count as spent.
export function categoryComparison(base, offset = 0) {
  const period = base.at(offset)
  const { list: before, uneven } = base.complete(offset)
  const elapsed = offset ? Infinity : distance(base.today, period.start) + 1
  const create = (name) => ({
    name,
    amount: 0,
    due: 0,
    entries: [],
    contracts: 0,
    whole: before.map(() => 0),
    reached: before.map(() => 0),
    children: new Map(),
  })
  const group = (map, name) => map.get(name) || map.set(name, create(name)).get(name)
  const all = create('')
  const groups = new Map()
  // Every entry counts in the total, in its main category and in its subcategory.
  const add = (e, change) => {
    const g = group(groups, e.main)
    change(all)
    change(g)
    if (e.cat !== e.main) change(group(g.children, e.cat))
  }
  for (const e of base.during(offset).filter(isExpense))
    add(e, (g) => {
      g.amount -= e.amount
      g.entries.push(e)
      if (e.contract) g.contracts += expectedPrice(e)
    })
  for (const e of offset ? [] : base.due.filter(isExpense))
    add(e, (g) => {
      g.amount -= e.amount
      g.due -= e.amount
      g.contracts += expectedPrice(e)
    })
  for (const [i, p] of before.entries())
    for (const e of base.entries)
      if (!e.contract && isExpense(e) && within(e.date, p))
        add(e, (g) => {
          g.whole[i] -= e.amount
          if (distance(e.date, p.start) < elapsed) g.reached[i] -= e.amount
        })
  const finish = ({ name, amount, due, entries, contracts, whole, reached, children }) => {
    const usual = Math.round(median(whole)) + contracts
    const pace = Math.round(median(reached)) + contracts
    return {
      name,
      amount,
      due,
      entries,
      usual,
      pace,
      delta: amount - pace,
      children: list(children),
    }
  }
  const list = (map) =>
    [...map.values()]
      .map(finish)
      .filter((g) => g.amount || g.usual)
      .sort((a, b) => b.amount - a.amount || b.usual - a.usual)
  return {
    ...period,
    periods: before.length,
    uneven,
    total: finish(all),
    groups: list(groups),
  }
}

const inCategory = (e, name) => e.cat === name || e.main === name

// The spending of one category per period, oldest first and ending with the given one.
export function categoryTrend(base, name, offset = 0, count = 6) {
  const { list } = base.complete(offset, count - 1)
  const mine = (e) => spendingEntry(e) && inCategory(e, name)
  return [...list.reverse(), base.at(offset)].map((p) => {
    const entries = base.during(p.offset).filter(mine)
    const due = p.offset ? 0 : 0 - sum(base.due.filter(mine))
    return { ...p, entries, due, total: due - sum(entries) }
  })
}

// How far each budget is used up, and on which day it ends at the current pace. Contracts
// still due are taken off right away; only the other spending is extrapolated.
export function budgetStatus(base) {
  const period = base.at(0)
  const elapsed = distance(base.today, period.start) + 1
  const remaining = Math.max(0, distance(period.end, base.today))
  return Object.entries(base.s.budgets || {})
    .map(([name, limit]) => {
      const [{ entries, due, total: spent }] = categoryTrend(base, name, 0, 1)
      // A few days say nothing about the pace.
      const everyday = 0 - sum(entries.filter((e) => !e.contract))
      const rate = elapsed < 5 ? 0 : Math.max(0, everyday) / elapsed
      const days = spent <= limit && rate ? Math.floor((limit - spent) / rate) + 1 : Infinity
      return {
        name,
        limit,
        spent,
        due,
        entries,
        projected: Math.round(spent + rate * remaining),
        until: days <= remaining ? day(base.today, days) : null,
      }
    })
    .sort((a, b) => b.spent / b.limit - a.spent / a.limit)
}

// Income, spending and what is left of it per complete period, oldest first. Payments into
// savings plans are not spending. "rate" is the median, so a single large purchase or a
// bonus does not shift it.
export function savingsHistory(base, count = 12) {
  const { list, uneven } = base.complete(0, count)
  const periods = list.reverse().map((p) => {
    const items = base.entries.filter((e) => e.main !== special.savings && within(e.date, p))
    const income = sum(items.filter(incomeEntry))
    const spent = 0 - sum(items.filter(spendingEntry))
    return { ...p, income, spent, kept: income - spent, rate: income ? 1 - spent / income : null }
  })
  const rates = periods.map((p) => p.rate).filter((rate) => rate !== null)
  return { periods, uneven, rate: rates.length ? median(rates) : null }
}

// Average monthly cost of all running contracts, as shown on the contracts page.
export const monthlyCosts = (active) =>
  Math.round(
    active.filter((c) => c.next && c.amount < 0).reduce((v, c) => v - c.amount / c.interval, 0),
  )

// Recurring income only. A bonus, a refund or a private sale does not raise it.
const regularIncome = [special.salary, 'Rente & Pension', 'Kindergeld', 'Staatliche Leistungen']
function monthlyIncome(base) {
  const { list } = base.complete(0, 6)
  const typical = (accept) =>
    Math.round(
      median(
        list.map((p) =>
          sum(base.entries.filter((e) => incomeEntry(e) && accept(e) && within(e.date, p))),
        ),
      ),
    )
  const regular = typical((e) => regularIncome.includes(e.cat))
  if (regular) return regular
  const planned = base.active.filter((c) => c.next && c.amount > 0)
  return (
    Math.round(planned.reduce((v, c) => v + c.amount / c.interval, 0)) ||
    typical((e) => e.main !== special.savings)
  )
}

// A price that changes with most payments follows the usage or an exchange rate.
export const steadyPrice = (rows) =>
  new Set(rows.map((r) => r.amount)).size <= Math.max(2, rows.length / 2)

// Fixed costs per month and year, their course over twelve months and contracts that
// became more expensive.
export function fixedCosts(base) {
  const { s, today, active, history } = base
  const running = active.filter((c) => c.next && c.amount < 0)
  const total = monthlyCosts(active)
  const isSaving = (c) => base.main(c.cat) === special.savings
  const from = month(today, -11, 1)
  const past = contracts(s, today, { includeEnded: true, retainFrom: from })
    .filter((c) => c.amount < 0 && c.rows.length)
    .map((c) => ({ ...c, rows: [...c.rows].sort((a, b) => a.date.localeCompare(b.date)) }))
  // The price that applied at the end of a month, spread over the contract's interval.
  function costAt(c, start, end) {
    if (c.end && c.end < start) return 0
    const paid = c.rows.filter((r) => r.date <= end).at(-1)
    if (!paid) {
      // The payment before the known history cannot be seen, but the contract ran already.
      const first = c.rows[0]
      const known = history.first.get(first.account) || history.all
      return month(first.date, -c.interval) <= day(known, startTolerance)
        ? -first.amount / c.interval
        : 0
    }
    return day(month(paid.date, c.interval), 10) < start ? 0 : -paid.amount / c.interval
  }
  const months = Array.from({ length: 12 }, (_, i) => {
    const start = month(today, i - 11, 1)
    const end = day(month(start, 1), -1)
    const value = i === 11 ? total : Math.round(past.reduce((n, c) => n + costAt(c, start, end), 0))
    return { start, end, total: value }
  }).filter((m) => distance(history.even, m.start) <= startTolerance || m.end >= today)
  const raised = running
    .filter((c) => !isSaving(c))
    .map((c) => {
      const rows = c.rows
        .filter((r) => r.date >= month(today, -13))
        .sort((a, b) => a.date.localeCompare(b.date))
      if (!rows.length || !steadyPrice(rows)) return null
      const [first, last] = [rows[0], rows.at(-1)]
      const change = first.amount - last.amount
      if (change < Math.max(50, c.foreign ? -first.amount * 0.1 : 0)) return null
      return {
        contract: c,
        since: rows.find((r) => r.amount === last.amount).date,
        before: -first.amount,
        after: -last.amount,
        yearly: Math.round((change * 12) / c.interval),
      }
    })
    .filter(Boolean)
    .sort((a, b) => b.yearly - a.yearly)
  const income = monthlyIncome(base)
  return {
    total,
    yearly: Math.round(running.reduce((v, c) => v - (c.amount * 12) / c.interval, 0)),
    savings: monthlyCosts(running.filter(isSaving)),
    income,
    share: income ? total / income : null,
    count: running.length,
    months,
    raised,
  }
}

// Bookings of the last 30 days worth a look: unusually high amounts, large ones with nothing to
// compare them with, possible double debits and merchants seen for the first time.
export function unusual(base, days = 30) {
  const { s, today, entries, history } = base
  const from = day(today, -days)
  const spending = entries.filter((e) => e.amount < 0 && e.r.date > day(today, -365))
  const recent = spending.filter((e) => e.r.date > from)
  const byPartner = new Map(),
    byCategory = new Map()
  const push = (map, k, e) => (map.has(k) ? map.get(k).push(e) : map.set(k, [e]))
  for (const e of spending) {
    e.partner ??= payeeName(e.r, s)
    push(byPartner, e.partner, e)
    if (!e.contract) push(byCategory, e.cat, e)
  }
  const high = [],
    large = []
  for (const e of recent) {
    if (e.contract || e.main === special.savings) continue
    const others = (map, k, least) => {
      const list = map.get(k).filter((x) => x !== e && x.r.date <= e.r.date)
      return list.length >= least ? Math.round(median(list.map((x) => -x.amount))) : 0
    }
    // The merchant's own prices say more than those of the whole category. A payment service that
    // names no merchant and a category for everything else say nothing.
    const partner = serviceOf(e.partner) ? 0 : others(byPartner, e.partner, 4)
    const typical = partner || (e.main === special.other ? 0 : others(byCategory, e.cat, 8))
    const factor = partner ? 2.5 : 4
    if (typical && -e.amount >= typical * factor && -e.amount - typical >= 3000)
      high.push({ r: e.r, typical, partner: !!partner })
    if (!typical && e.amount <= -30000) large.push(e.r)
  }
  const doubled = []
  const seen = new Set()
  for (const e of recent) {
    if (seen.has(e) || e.amount > -1000) continue
    const same = byPartner
      .get(e.partner)
      .filter((x) => x.amount === e.amount && x.r.account === e.r.account)
    const twin = same.find(
      (x) =>
        x !== e &&
        !seen.has(x) &&
        Math.abs(distance(x.r.date, e.r.date)) <= 3 &&
        // Two parallel subscriptions at the same price are separate contracts.
        x.contract?.id === e.contract?.id,
    )
    // Someone who often pays the same price there buys twice on purpose.
    if (!twin || (!e.contract && same.length > 4)) continue
    seen.add(e).add(twin)
    doubled.push([e.r, twin.r].sort((a, b) => b.date.localeCompare(a.date)))
  }
  // Without a longer history every merchant would be new.
  const known = distance(today, history.even) >= 90
  const fresh = known
    ? [...byPartner]
        .filter(([, list]) => list.every((e) => e.r.date > from && !e.contract))
        .map(([name, list]) => ({ name, rows: list.map((e) => e.r), total: 0 - sum(list) }))
        // A coffee somewhere new is nothing to look at.
        .filter((f) => f.total >= 2000 && !serviceOf(f.name))
        .sort((a, b) => b.total - a.total)
    : []
  high.sort((a, b) => a.r.amount - b.r.amount)
  return { high, large, doubled, fresh, known, from }
}

// One calendar year. The running year is compared with the same days of the year before.
export function yearReview(base, year) {
  const { today, history } = base
  const start = year + '-01-01'
  const end = year + '-12-31' < today ? year + '-12-31' : today
  const items = base.entries.filter((e) => within(e.date, { start, end: year + '-12-31' }))
  const before = { start: year - 1 + '-01-01', end: month(end, -12) }
  const comparable = distance(history.even, before.start) <= startTolerance
  const previous = comparable ? base.entries.filter((e) => within(e.date, before)) : []
  const plain = items.filter((e) => e.main !== special.savings)
  const spending = plain.filter(spendingEntry)
  const total = (list, key) => {
    const map = new Map()
    for (const e of list) {
      const name = key(e)
      if (!map.has(name)) map.set(name, { name, total: 0, entries: [] })
      const g = map.get(name)
      g.total -= e.amount
      g.entries.push(e)
    }
    return [...map.values()].sort((a, b) => b.total - a.total)
  }
  const earlier = new Map(
    total(previous.filter(isExpense), (e) => e.main).map((g) => [g.name, g.total]),
  )
  const months = Array.from({ length: 12 }, (_, i) => {
    const period = { start: month(start, i), end: day(month(start, i + 1), -1) }
    return { ...period, total: 0 - sum(spending.filter((e) => within(e.date, period))) }
  }).filter((m) => m.start <= today || m.total)
  return {
    year,
    start,
    end,
    // The first known booking, when the year is not covered from the beginning.
    from: distance(history.all, start) > startTolerance ? history.all : null,
    comparable,
    income: sum(plain.filter(incomeEntry)),
    spent: 0 - sum(spending),
    previous: 0 - sum(previous.filter(isExpense)),
    saved: 0 - sum(items.filter((e) => e.main === special.savings)),
    categories: total(spending, (e) => e.main).map((g) => ({
      ...g,
      previous: comparable ? earlier.get(g.name) || 0 : null,
    })),
    merchants: total(
      spending.filter((e) => !e.contract),
      (e) => (e.partner ??= payeeName(e.r, base.s)),
    ).slice(0, 5),
    largest: spending
      .filter((e) => !e.contract)
      .sort((a, b) => a.amount - b.amount)
      .slice(0, 5)
      .map((e) => e.r),
    months,
    priciest: months.reduce((a, m) => (m.total > (a?.total || 0) ? m : a), null),
  }
}

// Three monthly incomes, rounded up to a round amount. The money on all accounts counts
// unless the user selected some of them.
export const reserveMonths = 3
const reserveStep = 50000
export function emergencyFund(base) {
  const { s } = base
  const open = openAccounts(s)
  const chosen = open.filter((a) => s.reserve?.accounts?.includes(a.id))
  const accounts = chosen.length ? chosen : open
  const income = monthlyIncome(base)
  const target = Math.ceil((income * reserveMonths) / reserveStep) * reserveStep
  const balance = accounts.reduce((n, a) => n + (a.balance || 0), 0)
  const saved = Math.max(0, balance)
  const missing = Math.max(0, target - saved)
  // What usually stays on these accounts per period.
  const ids = new Set(accounts.map((a) => a.id))
  const changes = base
    .complete(0, 6)
    .list.map((p) => sum(s.rows.filter((r) => ids.has(r.account) && within(r.date, p))))
  const monthly = Math.round(median(changes))
  return {
    accounts,
    selected: chosen.length > 0,
    income,
    target,
    saved,
    missing,
    monthly,
    share: target ? Math.min(1, saved / target) : 0,
    monthsLeft: missing && monthly > 0 ? Math.ceil(missing / monthly) : null,
  }
}
