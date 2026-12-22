// Comparisons over several periods: categories, budgets, savings, fixed costs, unusual
// bookings, the year in review and the emergency fund.
import { special } from './category-names.mjs'
import { category, parentOf } from './categories.mjs'
import { contracts, partnerName, pastPeriod, salaryStarts } from './contracts.mjs'
import { day, distance, month, sum } from './dates.mjs'
import { available } from './forecast.mjs'
import { budgetDate } from './purchases.mjs'

// Banks rarely deliver a booking for the very first day of the requested history.
const startTolerance = 3
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  if (!sorted.length) return 0
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2)
}
const within = (date, { start, end }) => date >= start && date <= end

// Finds the current period (offset 0) and the ones before it (negative offsets). They
// follow the setting for the available income: from salary to salary or by calendar month.
export function periodFinder(s, today) {
  const starts = salaryStarts(s, today)
  const now = available(s, today)
  return {
    now,
    salary: !!starts,
    at(offset) {
      if (offset) return pastPeriod(starts, today, offset)
      if (!now) return { start: month(today, 0, 1), end: today }
      return { start: now.start, end: now.days ? day(now.date, -1) : today }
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
  const contractOf = new Map()
  for (const c of active)
    for (const r of c.rows) if (!c.end || r.date <= c.end) contractOf.set(r, c)
  const main = (cat) => parentOf(s, cat) || cat
  const entry = (r, contract, pending = false) => {
    const cat = r.cat || s.plans?.[contract?.id]?.cat || category(r, s)
    return { r, cat, main: main(cat), contract, pending, amount: r.amount, date: budgetDate(r) }
  }
  const entries = s.rows
    .filter((r) => !r.transfer && r.amount && budgetDate(r) <= today)
    .map((r) => entry(r, contractOf.get(r)))
  const open = finder.now?.expected || []
  // Reservations count as spent. Contracts that are still due stay separate.
  const holds = open
    .filter((r) => r.pending)
    .map((r) =>
      entry(
        r,
        active.find((c) => c.id === r.matchedContract),
        true,
      ),
    )
  const due = open
    .filter((r) => !r.pending)
    .map((r) => {
      const item = entry(r.rows[0] || r, r)
      return { ...item, amount: r.amount, date: r.date < today ? today : r.date }
    })
  const history = historyStart(s, today)
  const covered = (from) => (p) => distance(from, p.start) <= startTolerance
  // Complete periods before the given one, newest first.
  function complete(offset = 0, limit = 6) {
    const list = Array.from({ length: limit }, (_, i) => finder.at(offset - 1 - i))
    const even = list.filter(covered(history.even))
    const all = list.filter(covered(history.all))
    // Two periods are the least for an average. Rather use uneven data than none.
    return even.length >= Math.min(2, all.length)
      ? { list: even, uneven: false }
      : { list: all, uneven: true }
  }
  return { s, today, active, entries, holds, due, contractOf, history, complete, main, ...finder }
}

const isExpense = (e) => e.amount < 0 && e.main !== special.savings

// Spending per main category in one period against the average of the periods before.
// "usual" is that average for the whole period, "pace" the usual amount by the same day.
export function categoryComparison(base, offset = 0) {
  const period = base.at(offset)
  const { list: before, uneven } = base.complete(offset)
  const elapsed = distance(base.today, period.start) + 1
  const groups = new Map()
  const group = (map, name) => {
    if (!map.has(name))
      map.set(name, { name, amount: 0, usual: 0, pace: 0, entries: [], children: new Map() })
    return map.get(name)
  }
  const add = (e, change) => {
    const g = group(groups, e.main)
    change(g)
    if (e.cat !== e.main) change(group(g.children, e.cat))
  }
  const current = offset ? base.entries : [...base.entries, ...base.holds]
  for (const e of current)
    if (isExpense(e) && within(e.date, period))
      add(e, (g) => {
        g.amount -= e.amount
        g.entries.push(e)
      })
  for (const p of before)
    for (const e of base.entries) {
      if (!isExpense(e) || !within(e.date, p)) continue
      const share = -e.amount / before.length
      // The day of a contract payment shifts between periods, so contracts count in full
      // here and those still due are taken off below.
      const reached = offset || e.contract || distance(e.date, p.start) < elapsed
      add(e, (g) => {
        g.usual += share
        if (reached) g.pace += share
      })
    }
  if (!offset && before.length)
    for (const e of base.due)
      if (isExpense(e)) add(e, (g) => (g.pace = Math.max(0, g.pace + e.amount)))
  const finish = (map) =>
    [...map.values()]
      .map((g) => ({
        ...g,
        usual: Math.round(g.usual),
        pace: Math.round(g.pace),
        delta: g.amount - Math.round(g.pace),
        children: finish(g.children),
      }))
      .filter((g) => g.amount || g.usual)
      .sort((a, b) => b.amount - a.amount || b.usual - a.usual)
  return { ...period, periods: before.length, uneven, groups: finish(groups) }
}

const inCategory = (e, name) => e.cat === name || e.main === name

// The spending of one category per period, oldest first and ending with the given one.
export function categoryTrend(base, name, offset = 0, count = 6) {
  const { list } = base.complete(offset, count - 1)
  return [...list.reverse(), base.at(offset)].map((p, i, all) => {
    const last = i === all.length - 1
    const items = (last && !offset ? [...base.entries, ...base.holds] : base.entries).filter(
      (e) => e.amount < 0 && inCategory(e, name) && within(e.date, p),
    )
    return { ...p, entries: items, total: 0 - sum(items) }
  })
}

// How far each budget is used up, and on which day it ends at the current pace. Contracts
// count on their due date; only the other spending is extrapolated.
export function budgetStatus(base) {
  const period = base.at(0)
  const elapsed = distance(base.today, period.start) + 1
  const remaining = Math.max(0, distance(period.end, base.today))
  return Object.entries(base.s.budgets || {})
    .map(([name, limit]) => {
      const mine = (e) => e.amount < 0 && inCategory(e, name)
      const entries = [...base.entries, ...base.holds].filter(
        (e) => mine(e) && within(e.date, period),
      )
      const due = base.due.filter(mine)
      const spent = 0 - sum(entries)
      // A few days say nothing about the pace.
      const rate = elapsed < 5 ? 0 : -sum(entries.filter((e) => !e.contract)) / elapsed
      let total = spent,
        until = null
      const on = (d) => -sum(due.filter((e) => e.date === d))
      total += on(base.today)
      if (spent <= limit && total > limit) until = base.today
      for (let i = 1; i <= remaining; i++) {
        const d = day(base.today, i)
        total += rate + on(d)
        if (spent <= limit && !until && total > limit) until = d
      }
      return { name, limit, spent, entries, projected: Math.round(total), until }
    })
    .sort((a, b) => b.spent / b.limit - a.spent / a.limit)
}

// Income, spending and what is left of it per period, oldest first. Payments into savings
// plans are not spending. "aside" is the part that actually went there or to savings accounts.
export function savingsHistory(base, count = 12) {
  const savings = new Set(base.s.accounts.filter((a) => a.kind === 'Sparkonto').map((a) => a.id))
  const measure = (p) => {
    const items = base.entries.filter((e) => within(e.date, p))
    const plain = items.filter((e) => e.main !== special.savings)
    const income = sum(plain.filter((e) => e.amount > 0))
    const spent = 0 - sum(plain.filter((e) => e.amount < 0))
    const moved = base.s.rows.filter(
      (r) => r.transfer && savings.has(r.account) && within(r.date, p),
    )
    const aside = sum(moved) - sum(items.filter((e) => e.main === special.savings))
    const kept = income - spent
    return { ...p, income, spent, kept, aside, rate: income > 0 ? kept / income : null }
  }
  const { list, uneven } = base.complete(0, count)
  const periods = list.reverse().map(measure)
  const income = periods.reduce((n, p) => n + p.income, 0)
  return {
    periods,
    uneven,
    current: measure(base.at(0)),
    rate: income > 0 ? periods.reduce((n, p) => n + p.kept, 0) / income : null,
  }
}

// Average monthly cost of all running contracts, as shown on the contracts page.
export const monthlyCosts = (active) =>
  Math.round(
    active.filter((c) => c.next && c.amount < 0).reduce((v, c) => v - c.amount / c.interval, 0),
  )

// Recurring income only. A bonus, a refund or a private sale does not raise it.
const regularIncome = [special.salary, 'Rente & Pension', 'Kindergeld', 'Staatliche Leistungen']
export function monthlyIncome(base) {
  const { list } = base.complete(0, 6)
  const typical = (accept) =>
    median(
      list.map((p) =>
        sum(base.entries.filter((e) => e.amount > 0 && accept(e) && within(e.date, p))),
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
    .map((c) => {
      const rows = c.rows
        .filter((r) => r.date >= month(today, -13))
        .sort((a, b) => a.date.localeCompare(b.date))
      const [first, last] = [rows[0], rows.at(-1)]
      if (!first || first === last) return null
      const change = first.amount - last.amount
      // Exchange rates move the price of foreign subscriptions a little every month.
      const least = Math.max(1, -first.amount * (c.foreign ? 0.1 : 0.01))
      if (change < least) return null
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

// Bookings of the last 30 days worth a look: unusually high amounts, possible double
// debits and merchants seen for the first time.
export function unusual(base, days = 30) {
  const { s, today, entries, history } = base
  const from = day(today, -days)
  const spending = entries.filter((e) => e.amount < 0 && e.r.date > day(today, -365))
  const recent = spending.filter((e) => e.r.date > from)
  const byPartner = new Map(),
    byCategory = new Map()
  const push = (map, k, e) => (map.has(k) ? map.get(k).push(e) : map.set(k, [e]))
  for (const e of spending) {
    e.partner ??= partnerName(e.r, s)
    push(byPartner, e.partner, e)
    if (!e.contract) push(byCategory, e.cat, e)
  }
  const high = []
  for (const e of recent) {
    if (e.contract || e.main === special.savings) continue
    const others = (map, k, least) => {
      const list = map.get(k).filter((x) => x !== e && x.r.date <= e.r.date)
      return list.length >= least ? median(list.map((x) => -x.amount)) : 0
    }
    // The merchant's own prices say more than those of the whole category.
    const partner = others(byPartner, e.partner, 4)
    const typical = partner || others(byCategory, e.cat, 8)
    const factor = partner ? 2.5 : 4
    if (typical && -e.amount >= typical * factor && -e.amount - typical >= 3000)
      high.push({ r: e.r, typical, partner: !!partner })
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
        .sort((a, b) => b.total - a.total)
    : []
  return { high: high.sort((a, b) => a.r.amount - b.r.amount), doubled, fresh, known, from }
}

// One calendar year. The running year is compared with the same days of the year before.
export function yearReview(base, year) {
  const { today, history } = base
  const start = year + '-01-01'
  const end = year + '-12-31' < today ? year + '-12-31' : today
  const items = base.entries.filter((e) => within(e.date, { start, end }))
  const before = { start: year - 1 + '-01-01', end: month(end, -12) }
  const comparable = distance(history.even, before.start) <= startTolerance
  const previous = comparable ? base.entries.filter((e) => within(e.date, before)) : []
  const plain = items.filter((e) => e.main !== special.savings)
  const spending = plain.filter((e) => e.amount < 0)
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
    const first = month(start, i)
    const list = spending.filter((e) => e.date.slice(0, 7) === first.slice(0, 7))
    return { start: first, total: 0 - sum(list), entries: list }
  }).filter((m) => m.start <= today)
  return {
    year,
    start,
    end,
    // The first known booking, when the year is not covered from the beginning.
    from: distance(history.all, start) > startTolerance ? history.all : null,
    comparable,
    income: sum(plain.filter((e) => e.amount > 0)),
    spent: 0 - sum(spending),
    previous: 0 - sum(previous.filter(isExpense)),
    saved: 0 - sum(items.filter((e) => e.main === special.savings)),
    categories: total(spending, (e) => e.main).map((g) => ({
      ...g,
      previous: comparable ? earlier.get(g.name) || 0 : null,
    })),
    merchants: total(
      spending.filter((e) => !e.contract),
      (e) => (e.partner ??= partnerName(e.r, base.s)),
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

// Three monthly incomes on the savings accounts, or on the accounts the user selected.
export const reserveMonths = 3
export function emergencyFund(base) {
  const { s } = base
  const chosen = (s.reserve?.accounts || []).filter((id) => s.accounts.some((a) => a.id === id))
  const accounts = s.accounts.filter((a) =>
    chosen.length ? chosen.includes(a.id) : a.kind === 'Sparkonto',
  )
  const income = monthlyIncome(base)
  const target = income * reserveMonths
  const saved = Math.max(
    0,
    accounts.reduce((n, a) => n + (a.balance || 0), 0),
  )
  const ids = new Set(accounts.map((a) => a.id))
  const { list } = base.complete(0, 6)
  const monthly = list.length
    ? Math.round(
        sum(s.rows.filter((r) => ids.has(r.account) && list.some((p) => within(r.date, p)))) /
          list.length,
      )
    : 0
  const missing = Math.max(0, target - saved)
  return {
    accounts,
    income,
    target,
    saved,
    missing,
    monthly,
    share: target ? Math.min(1, saved / target) : 0,
    covers: income ? saved / income : 0,
    monthsLeft: missing && monthly > 0 ? Math.ceil(missing / monthly) : null,
  }
}
