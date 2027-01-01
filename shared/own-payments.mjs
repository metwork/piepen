// Decides which bookings between the user's own accounts are transfers and which of them count.
import { learnedCategory, parentOf } from './categories.mjs'
import { special } from './category-names.mjs'
import {
  closePrice,
  contractGroups,
  datedId,
  intervals,
  ownId,
  partnerKey,
  partnerName,
  settled,
} from './contract-groups.mjs'
import { dayMs, month } from './dates.mjs'
import { findShop } from './merchants.mjs'
import { cycleKey } from './rows.mjs'

// Whether the user chose the category or the contract of this booking alone.
const chosen = (r) => !!r.cat || (!!r.contractId && r.contractId !== 'none')
// What the user answered for this booking alone.
export const answered = (r) => r.noTransfer || chosen(r)
const confirmed = (r, s) => s.cycles?.[cycleKey(r)] > 0
export const protectedRow = (s, r) => answered(r) || confirmed(r, s)
export const isSaving = (cat, s) => !!cat && (parentOf(s, cat) || cat) === special.savings
const atSavings = (s, r) => s.accounts.find((a) => a.id === r.account)?.kind === 'Sparkonto'
// Savings count once, when they leave an everyday account. For any other booking this category only
// tells what the money is, so a transfer stays one.
export const movesSavings = (s, r, cat = r.cat) =>
  isSaving(cat, s) && (r.amount > 0 || atSavings(s, r))
// Whether that goes for a transfer that Piepen found itself once the user chooses this category.
export const staysTransfer = (s, r, cat) =>
  !!r.transfer && ![r.cat, r.fileCat].includes(special.transfer) && movesSavings(s, r, cat)
const savingsPlan = (r, s) =>
  /sparplan|sparrate|wertpapierkauf|savings plan/i.test(r.name + ' ' + (r.note || '')) ||
  findShop(r, s)?.cat === special.savings
// The category for all bookings of a payee, chosen by the user or savings according to a file.
function givenCategory(r, s) {
  const cat = learnedCategory(r, s) || (isSaving(r.fileCat, s) ? r.fileCat : '')
  return cat === special.transfer ? '' : cat || ''
}
// Whether the user chose a category for the payments to this payee. Money that comes from there is
// another matter.
export function taught(r, s) {
  const cat = r.amount < 0 && learnedCategory(r, s)
  return !!cat && cat !== special.transfer
}
export const saves = (r, s) =>
  r.amount < 0 && (savingsPlan(r, s) || isSaving(givenCategory(r, s), s))
// A reservation that leads to an own account. One that a contract expects counts all the same.
export const ownTransfer = (s, r, owner) =>
  r.amount && owner.known(r) && !answered(r) && !(r.amount < 0 && savingsPlan(r, s))

// Whether the user began a contract with this booking. Its identifier names the booking then.
const begun = (r, s) =>
  [cycleKey(r), partnerKey(r, s)].some(
    (base) => s.cycles?.[datedId(base, r)] > 0 || s.cycles?.[ownId(base, r)] > 0,
  )
const dayOf = (date) => Date.parse(date) / dayMs
// The bookings of a list, oldest first, that come back every n months: three or more with about the
// same amount. After that, the day or the amount can change. Two are enough if the user began a
// contract with one of them. So are two with exactly the same amount if the user decided that one
// counts, or if they are a month apart and the third one can still come.
function regularRows(s, list, n, latest) {
  const days = list.map((r) => dayOf(r.date))
  const due = list.map((r) => dayOf(month(r.date, n)))
  const taken = new Set()
  // The payment after this one that comes closest to its date.
  const next = (i, fits) => {
    let best = -1
    for (let j = i + 1; j < list.length && days[j] <= due[i] + 15; j++) {
      const late = Math.abs(days[j] - due[i])
      if (late > 15 || taken.has(j) || (best >= 0 && late >= Math.abs(days[best] - due[i])))
        continue
      if (fits(late, closePrice(list[j], list[i]), list[j].amount / list[i].amount)) best = j
    }
    return best
  }
  const onTime = (late, same) => late <= 5 && same
  const changed = (late, same, share) => (late <= 5 ? share >= 0.5 && share <= 2 : same)
  const regular = []
  for (const first of list.keys()) {
    if (taken.has(first)) continue
    const series = [first]
    for (let i = first; i >= 0;) {
      const last = i
      i = next(last, onTime)
      if (i < 0 && series.length >= 3) i = next(last, changed)
      if (i >= 0) series.push(i)
    }
    const [one, two] = series.map((i) => list[i])
    const counted = (r) => !r.transfer && answered(r)
    const begins = () =>
      begun(one, s) ||
      begun(two, s) ||
      (one.amount === two.amount &&
        (counted(one) || counted(two) || (n === 1 && due[series[1]] + 5 >= latest)))
    if (series.length < 2 || (series.length === 2 && !begins())) continue
    for (const i of series) {
      taken.add(i)
      regular.push(list[i])
    }
  }
  return regular
}
const latestDate = (rows) => rows.reduce((last, r) => (r.date > last ? r.date : last), '')
// The contract of each of these bookings that the user has confirmed, changed or entered by hand. Its
// identifier has several forms and can come from another account, so only the grouping tells. Beside
// regular bookings with a partner, a single one is none of a contract, unless it was entered by hand.
function agreedContracts(s, open, regular) {
  const agreed = new Map()
  if (!open.length || !s.cycles) return agreed
  const agree = (id, rows) => {
    const contract = s.mergedContracts?.[id] || id
    if (!settled(s, contract)) return
    const { end } = s.plans[contract] || {}
    for (const r of rows)
      if (s.cycles[contract] === 0 || (end && r.date > end)) agreed.delete(r)
      else agreed.set(r, contract)
  }
  // What the user confirmed for a partner goes for each series that has no contract of its own.
  for (const r of regular)
    if (confirmed(r, s) && !s.plans[cycleKey(r)]?.source) agree(cycleKey(r), [r])
  const keys = (rows) => new Set(rows.map((r) => partnerKey(r, s)))
  const steady = keys([...regular])
  const byHand = keys(Object.values(s.plans).flatMap((plan) => plan.source || []))
  const single = (r) => {
    const key = partnerKey(r, s)
    return !regular.has(r) && !begun(r, s) && steady.has(key) && !byHand.has(key)
  }
  // Grouping everything takes a while, and only these partners matter.
  const names = new Set(open.map((r) => partnerName(r, s)))
  const others = new Set(open.filter(single))
  const rows = s.rows.filter(
    (r) => r.contractId || (names.has(partnerName(r, s)) && !others.has(r)),
  )
  for (const [id, own] of contractGroups({ ...s, rows }, latestDate(rows))) agree(id, own)
  return agreed
}
// Settles the bookings that lead to another own account. "mirrors" has both sides of a transfer.
// Money that arrives is no income unless the user said so for it or confirmed its contract. A
// payment counts if the user said so, if it is a savings plan, if it belongs to a contract the user
// confirmed or changed, or if it is regular and has a category of its own, like the rent for a
// shared account. While the money is still in sight on the other account, that only goes for savings
// and for a contract that was confirmed. Returns the bookings it has settled.
export function settleTransfers(s, owner, mirrors) {
  const all = s.rows.filter((r) => r.amount && (mirrors.has(r) || owner.known(r)))
  const open = all.filter((r) => !r.transfer)
  const everyday = new Set(s.accounts.filter((a) => a.kind === 'Girokonto').map((a) => a.id))
  const target = (r) => mirrors.get(r)?.account ?? owner.ids.get(owner.peer(r)) ?? owner.peer(r)
  const place = (r) => JSON.stringify([r.account, target(r), r.amount > 0])
  const sorted = all.sort((a, b) => a.date.localeCompare(b.date))
  const latest = open.length && dayOf(latestDate(s.rows))
  const regular = new Set()
  // One that the user called a transfer does not interrupt the others.
  for (const list of Map.groupBy(sorted, place).values())
    if (list.some((r) => !r.transfer))
      for (const n of intervals)
        for (const r of regularRows(s, list, n, latest)) if (!r.transfer) regular.add(r)
  const agreed = agreedContracts(s, open, regular)
  const sure = (r) => s.cycles?.[agreed.get(r)] > 0
  const saving = (r) => isSaving(r.cat || s.plans[agreed.get(r)]?.cat || givenCategory(r, s), s)
  const putsAside = (r) => saving(r) || (!r.cat && savingsPlan(r, s))
  function earned(r) {
    if (chosen(r)) return !saving(r)
    if (!r.noTransfer) return owner.known(r) && sure(r) && !saving(r)
    // That it is no transfer can also come from the answer for the payment. If that one is savings,
    // the money only moves on.
    const p = mirrors.get(r)
    const meant = !p || p.transfer || !answered(p) || (!p.cat && atSavings(s, p))
    return meant || !putsAside(p)
  }
  for (const r of open) if (r.amount > 0) r.transfer = !earned(r)
  // Savings go to a savings account, or to one that Piepen does not see, if there are such payments.
  const putAway = (r) => !everyday.has(target(r))
  const payments = open.filter((r) => r.amount < 0)
  const savers = new Set(
    payments.filter((r) => regular.has(r) && putAway(r) && saving(r)).map(cycleKey),
  )
  const elsewhere = (r) => (sure(r) ? savers.has(cycleKey(r)) : savers.size > 0)
  function counts(r) {
    const p = mirrors.get(r)
    const arrived = !!p?.transfer
    const saved = putsAside(r)
    // What is income on one account was paid by the other one.
    if ((chosen(r) && !saved) || (p && !arrived)) return true
    // Here as well, the answer can come from the other booking.
    if (r.noTransfer && !r.cat && !isSaving(p?.cat, s)) return true
    // What leaves a savings account was saved before.
    if (saved && atSavings(s, r)) return false
    if (r.cat || savingsPlan(r, s)) return true
    if (saved && arrived && !putAway(r) && elsewhere(r)) return false
    if (agreed.has(r) && (!arrived || sure(r))) return true
    return regular.has(r) && (arrived ? saved : !!givenCategory(r, s))
  }
  for (const r of payments) r.transfer = !counts(r)
  // Two bookings that both count are no transfer.
  for (const [r, p] of mirrors) if (!r.transfer && !p.transfer) mirrors.delete(r)
  return new Set(open)
}
