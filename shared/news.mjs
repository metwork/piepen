// What deserves a look on the start page. It is worked out anew from the bookings every time, so
// a line goes by itself once it is settled. Only what somebody has closed is stored.
import { special } from './category-names.mjs'
import { partnerName } from './contract-groups.mjs'
import { contracts } from './contracts.mjs'
import { day, distance, month, sum } from './dates.mjs'
import { containsPending, missingDebits, paymentKey, scheduledPayments } from './forecast.mjs'
import { budgetStatus, periodStatement, steadyPrice, unusual } from './insights.mjs'
import { openAccounts, rowKey } from './ledger.mjs'

// What needs somebody comes first and cannot be closed, then what needs a look, then the rest.
const ranks = { short: 0, double: 1, missing: 1, contract: 1 }
const rank = ({ kind }) => ranks[kind] ?? 2
// So many days news about bookings stay, and so far the look ahead goes. Nobody needs to be told
// for a month about a purchase of their own.
const stays = 30
const expenseStays = 14
const ahead = 14

// Contracts that cost at least 1 € more since their last payment. The highest of the three
// payments before counts, so the end of a discount is no increase.
export function priceIncreases({ active, today, main }) {
  return active.flatMap((contract) => {
    const { next, amount, cat, foreign, rows } = contract
    const [r, ...before] = rows.slice(0, 4)
    if (!next || amount >= 0 || !before.length || main(cat) === special.savings) return []
    const old = Math.max(...before.map((x) => -x.amount))
    const increase = -r.amount - old
    if (increase < Math.max(100, foreign ? old * 0.1 : 0)) return []
    // What follows the usage goes up and down, but it does not double.
    const year = rows.filter((x) => x.date > month(today, -13))
    return increase >= old || steadyPrice(year) ? [{ contract, r, old }] : []
  })
}

// Unusually high expenses from 100 €. With nothing to compare them with it takes 300 €.
export const highExpenses = ({ high, large }) => [
  ...high
    .filter(({ r }) => r.amount <= -10000)
    .map(({ r, typical, partner }) => ({ r, usual: partner ? typical : 0 })),
  ...large.map((r) => ({ r, usual: 0 })),
]

// Contracts that Piepen has recognized in the last 30 days and nobody has confirmed. What the
// bookings before already told is not new, so another bank or an import brings no flood.
function newContracts({ s, today, active }) {
  const from = day(today, -stays)
  const open = active.filter((c) => !c.manual && c.rows[0].date > from)
  if (!open.length) return []
  const partners = new Set(open.map((c) => partnerName(c.rows[0], s)))
  const rows = s.rows.filter((r) => r.date <= from && partners.has(partnerName(r, s)))
  // A series that had stopped by then was known as well.
  const past = { retainFrom: month(from, -24) }
  const before = contracts({ ...s, ownerMatch: s.ownerMatch, rows }, from, past)
  const known = new Set(before.flatMap((c) => c.rows))
  return open.filter((c) => !c.rows.some((r) => known.has(r)))
}

// A card that is settled once a month is below zero most of the time, like an overdraft in use.
function mostlyNegative(balance, rows, today) {
  const from = day(today, -90)
  let left = balance,
    until = today,
    days = 0
  const recent = rows.filter((r) => r.date > from && r.date <= today)
  for (const r of recent.sort((a, b) => b.date.localeCompare(a.date))) {
    if (left < 0) days += distance(until, r.date)
    until = r.date
    left -= r.amount
  }
  if (left < 0) days += distance(until, from)
  return days > 45
}
// What usually comes in at this time and is no contract, such as money that somebody transfers by
// hand. It counts once it did in two of the last three months.
function usualIncome({ today, contractOf }, rows) {
  const end = day(today, ahead)
  const months = [1, 2, 3].map((n) =>
    sum(
      rows.filter(
        (r) =>
          r.amount > 0 &&
          !contractOf.has(r) &&
          r.date > month(today, -n) &&
          r.date <= month(end, -n),
      ),
    ),
  )
  return months.sort((a, b) => a - b)[1]
}
// Accounts whose money does not suffice for the planned payments of the next two weeks. It takes
// a balance of these days, unless the account is kept by hand.
function shortAccounts(base, planned) {
  const { s, today } = base
  const current = ({ balanceAt }) =>
    balanceAt === undefined || (balanceAt || '').slice(0, 10) >= day(today, -2)
  return openAccounts(s).flatMap((account) => {
    const { id, balance } = account
    const due = planned.filter((e) => e.account === id && !(e.pending && containsPending(account)))
    if (!due.length || balance < 0 || !current(account)) return []
    // Payments of one day count together, the overdue ones today.
    const left = new Map()
    let rest = balance
    for (const e of due) left.set(e.date < today ? today : e.date, (rest += e.amount))
    const missing = 0 - Math.min(...left.values())
    if (missing < 100) return []
    const rows = s.rows.filter((r) => r.account === id)
    if (mostlyNegative(balance, rows, today) || usualIncome(base, rows) >= missing) return []
    const [date] = [...left].find(([, value]) => value < 0)
    return [{ account, missing, date }]
  })
}

// Budgets that are used up, with what contracts will still charge in this period.
function usedBudgets(base) {
  const { start } = base.at(0)
  const last = (entries) => entries.reduce((d, e) => (e.date > d ? e.date : d), start)
  return budgetStatus(base)
    .filter((b) => b.limit > 0 && b.spent >= b.limit)
    .map((b) => ({ ...b, start, since: last(b.entries) }))
}

// The period before this one, once late bookings have arrived and for about a week.
function closedPeriod(base) {
  const { start } = base.at(0)
  const age = distance(base.today, start)
  if (age < 2 || age > 9 || !base.known(-1)) return []
  const last = periodStatement(base, -1)
  if (!last.income) return []
  return [{ start: last.start, month: last.month, left: last.left, since: day(start, 2) }]
}

export function news(base) {
  const { s, today, active } = base
  const look = unusual(base)
  const twice = new Set(look.doubled.flat())
  const fresh = newContracts(base)
  const planned = scheduledPayments(s, today, day(today, ahead), active).filter((e) => !e.excluded)
  const rare = (e) => e.interval >= 3 && e.amount <= -5000 && e.date >= today
  const within = (days) => (x) => x.r.date > day(today, -days)
  // The key tells a line from the next one of its kind, for example from another price increase.
  const item = (kind, id, since, details) => ({ kind, key: kind + ':' + id, since, ...details })
  return [
    ...shortAccounts(base, planned).map((x) => item('short', x.account.id, today, x)),
    ...look.doubled.map((pair) => item('double', rowKey(pair[0]), pair[0].date, { pair })),
    ...missingDebits(s, today).map((contract) =>
      item('missing', paymentKey(contract), day(contract.date, 7), { contract }),
    ),
    ...fresh.map((contract) => item('contract', contract.id, contract.rows[0].date, { contract })),
    ...priceIncreases(base)
      .filter(within(stays))
      .map((x) => item('price', rowKey(x.r), x.r.date, x)),
    ...highExpenses(look)
      .filter(within(expenseStays))
      .filter((x) => !twice.has(x.r))
      .map((x) => item('expense', rowKey(x.r), x.r.date, x)),
    ...planned
      .filter(rare)
      .map((payment) => item('due', paymentKey(payment), day(payment.date, -ahead), { payment })),
    ...usedBudgets(base).map((x) => item('budget', JSON.stringify([x.name, x.start]), x.since, x)),
    ...closedPeriod(base).map((x) => item('period', x.start, x.since, x)),
  ]
    .filter((x) => !rank(x) || !s.hiddenNews?.[x.key])
    .sort((a, b) => rank(a) - rank(b) || b.since.localeCompare(a.since))
}

// Closes a line on all devices. After three months nothing of its kind can come back.
export function hideNews(s, key, today) {
  const kept = Object.entries(s.hiddenNews || {}).filter(([, date]) => date > day(today, -90))
  s.hiddenNews = Object.fromEntries([...kept, [key, today]])
}
