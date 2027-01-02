// Recurring payments: detection, manual contracts and their due dates.
import { category, frequentShops, isEveryday, parentOf, variableSpending } from './categories.mjs'
import { special } from './category-names.mjs'
import {
  closePrice,
  contractGroups,
  datedId,
  intervals,
  isCrowded,
  isPaid,
  isSalarySeries,
  isTopUp,
  mixedShops,
  offset,
  ownId,
  partnerKey,
  partnerName,
  salaryDay,
  settled,
  subscription,
  trackRows,
} from './contract-groups.mjs'
import {
  bankDay,
  day,
  dayMs,
  distance,
  dueDate,
  month,
  monthsBetween,
  validDate,
} from './dates.mjs'
import { ordinal, t } from './language.mjs'
import { openAccounts, ownerEvidence, pendingRows, rememberOwn } from './ledger.mjs'
import { taught } from './own-payments.mjs'
import { serviceOf } from './payment-services.mjs'
import { cycleKey } from './rows.mjs'

// What a file says about older payments follows a contract that gets another identifier.
function renameInFile(s, from, to) {
  for (const r of s.rows) if (r.fileContract === from) r.fileContract = to
}
export function setContract(s, oldId, { name, account, amount, start, interval, cat, title, end }) {
  name = name.trim()
  if (!name || !s.accounts.some((a) => a.id === account))
    throw Error(t('Please enter the counterparty and the account.'))
  if (!Number.isSafeInteger(amount) || !amount)
    throw Error(t('Please enter an amount greater than zero.'))
  if (!validDate(start) || !intervals.includes(interval))
    throw Error(t('Please check the date and the interval.'))
  if (end && !validDate(end)) throw Error(t('Please check the end of the contract.'))
  const source = { name, account, amount }
  const base = cycleKey(source)
  if (
    Object.entries(s.plans).some(
      ([k, p]) =>
        k !== oldId &&
        p.source &&
        cycleKey(p.source) === base &&
        p.start === start &&
        p.amount === Math.abs(amount) &&
        s.cycles[k] === interval,
    )
  )
    throw Error(t('This contract already exists.'))
  let id =
    oldId && s.plans[oldId]?.source && cycleKey(s.plans[oldId].source) === base ? oldId : base
  if (id !== oldId && (s.plans[id] || s.cycles[id] != null)) {
    let n = 2
    while (s.plans[base + '#' + n] || s.cycles[base + '#' + n] != null) n++
    id = base + '#' + n
  }
  if (oldId && oldId !== id) {
    for (const r of s.rows) if (r.contractId === oldId) delete r.contractId
    renameInFile(s, oldId, id)
    delete s.plans[oldId]
    delete s.cycles[oldId]
  }
  s.plans[id] = { source, start, cat, title, amount: Math.abs(amount), ...(end ? { end } : {}) }
  s.cycles[id] = interval
  return id
}
function upcoming(start, today, interval) {
  if (start > today) return start
  const offset = Math.floor(monthsBetween(start, today) / interval) * interval
  const date = month(start, offset)
  return date > today ? date : month(start, offset + interval)
}
// One missing occurrence is credible only alongside regular single intervals.
// Month-end payments use the last valid day in shorter months.
function singleGap(rows, known) {
  const recent = rows.slice(0, 6)
  if (recent.length < (known ? 3 : 4)) return
  const [last] = recent
  const tolerance = known ? 4 : 2
  const dom = Math.max(...recent.map((r) => Number(r.date.slice(-2))))
  if (
    !recent.every(
      (r) =>
        Math.abs(distance(month(r.date, 0, dom), r.date)) <= tolerance &&
        (closePrice(r, last) ||
          (known && Math.abs(r.amount - last.amount) <= Math.abs(last.amount) * 0.35)),
    )
  )
    return
  const gaps = recent.slice(1).map((older, i) => monthsBetween(older.date, recent[i].date))
  const n = Math.min(...gaps)
  if (
    intervals.includes(n) &&
    gaps.every((g) => g === n || g === 2 * n) &&
    gaps.filter((g) => g === 2 * n).length === 1
  )
    return n
}

// A retail purchase needs stronger evidence than a matching price.
function casualPurchase(rows, s, cat) {
  const last = rows[0]
  if (last.amount >= 0) return false
  if (
    !frequentShops.includes(cat) &&
    !['Shopping', 'Bekleidung', 'Elektronik', 'Drogerie', 'Bargeld'].includes(cat) &&
    parentOf(s, cat) !== 'Haustiere' &&
    cat !== 'Haustiere' &&
    parentOf(s, cat) !== 'Essen & Trinken'
  )
    return false
  const recent = rows.slice(0, 6)
  if (
    recent.some((r) =>
      /\b(?:abo|abonnement|subscription|mitgliedschaft|sparabo|dauerauftrag)\b/i.test(
        r.name + ' ' + (r.note || ''),
      ),
    )
  )
    return false
  return (
    recent.length < 4 ||
    !intervals.some((n) =>
      recent
        .slice(1)
        .every((older, i) => older.amount === last.amount && offset(older, recent[i], n) <= 2),
    )
  )
}

// A single displaced debit is credible when surrounded by a stable cadence.
function cadence(rows, known) {
  const [last, prev, older, prior] = rows
  const exact = intervals.find((n) => offset(prev, last, n) <= 4)
  if (!older || last.amount >= 0) return { interval: exact }
  const skipped = singleGap(rows, known)
  if (skipped) return { interval: skipped, stable: true, skipped: true }
  const plausibleGap = (a, b) =>
    distance(a.date, b.date) >= 18 ||
    (known && distance(a.date, b.date) >= 14 && a.date.slice(0, 7) !== b.date.slice(0, 7))
  for (const n of intervals) {
    const gap = offset(prev, last, n)
    const earlier = offset(older, prev, n)
    const established = prior && offset(prior, older, n) <= 5
    if (gap <= 4 && earlier <= 6) return { interval: n, stable: true }
    if (gap <= 4 && earlier <= 18 && established && plausibleGap(prev, older))
      return { interval: n, stable: true, moved: true }
    if (
      gap > 4 &&
      gap <= 18 &&
      earlier <= 5 &&
      plausibleGap(last, prev) &&
      (known || established) &&
      closePrice(last, prev)
    )
      return { interval: n, moved: true }
  }
  return { interval: exact }
}
// Check calendar offsets rather than comparing month lengths in days.
function erratic(rows, interval) {
  const recent = rows.slice(0, 6)
  const deviations = recent.slice(1).map((older, i) => offset(older, recent[i], interval) > 6)
  return deviations.length >= 2 && (deviations[1] || deviations.filter(Boolean).length >= 2)
}

// What speaks for or against a contract that nobody has confirmed yet.
export function recognitionReason(c) {
  if (c.possibleOwner) return t('Possible payment between your own accounts.')
  if (c.reviewReason) return c.reviewReason
  if (c.skipped)
    return t(
      'One debit is missing. The other dates regularly fall on the same or a similar day of the month.',
    )
  const recent = c.rows.slice(0, 6)
  if (recent.length < 3) return t('Only two transactions with a matching interval so far.')
  const sameDay = recent.every((r) => r.date.slice(-2) === recent[0].date.slice(-2))
  const regular = recent.slice(1).every((older, i) => offset(older, recent[i], c.interval) <= 6)
  const similar = recent.every((r) => closePrice(r, recent[0]))
  if (!regular) return t('The payment dates have shifted.')
  if (!similar) return t('Regular intervals with changing amounts.')
  return sameDay
    ? t('Regularly on the {day} of the month with similar amounts.', {
        day: ordinal(Number(recent[0].date.slice(-2))),
      })
    : t('Regular intervals and similar amounts.')
}

// The partner as contracts name them without a title of the user.
export function contractName(last, plan, s) {
  const partner = partnerName(last, s)
  return (
    plan.source?.name ||
    (['Kontoführung', 'Apple Services'].includes(partner) ? partner : last.name)
  )
}
// The amount to expect after the payments of a series, newest first: the last one or the middle one
// of the last three, whichever leaves less money. So a higher price counts at once, and a single
// lower debit changes nothing, for example when a balance covered a part of the price.
export function expectedAmount(rows) {
  const [last, ...before] = rows.slice(0, 3).map((r) => r.amount)
  if (before.length < 2) return last
  const [, middle] = [last, ...before].sort((a, b) => a - b)
  return Math.min(last, middle)
}
function salaryEstimate(rows) {
  const values = rows.slice(0, 12).map((r) => r.amount)
  // Up to two higher deposits may include bonuses. Never skip a lower paycheck.
  for (let i = 0; i <= 2 && i + 3 <= values.length; i++) {
    const base = values[i]
    if (
      values.slice(0, i).every((x) => x > base) &&
      values.slice(i, i + 3).every((x) => Math.abs(x - base) <= base * 0.015)
    )
      return base
  }
  const counts = new Map()
  for (const v of values) counts.set(v, (counts.get(v) || 0) + 1)
  const [mode, count] = [...counts].sort((a, b) => b[1] - a[1])[0]
  if (count >= 3 && count >= values.length / 3) return mode
  return values.length >= 5
    ? values.sort((a, b) => a - b)[Math.floor(values.length / 2)]
    : values[0]
}
// The amount that is planned as long as the user has chosen none.
const automaticAmount = (rows, cat) =>
  rows[0].amount > 0 && cat === special.salary ? salaryEstimate(rows) : expectedAmount(rows)
// Finds the rhythm of a group without a manual schedule. Returns null when the payments are
// no contract, and reports doubtful candidates for review instead.
function detectRhythm(rows, s, plan, id, { today, retainFrom, ownerReview }) {
  const [last, prev] = rows
  // Some categories speak against a contract, but not once the contract has one of its own.
  const cat = plan.cat ? '' : category(last, s)
  if (!prev || casualPurchase(rows, s, cat) || mixedShops(rows, s)) return null
  const review = (reviewReason, interval) => {
    if (!plan.end && day(month(last.date, interval), 5) >= (retainFrom || today))
      ownerReview?.push({ ...last, id, rows, interval, reviewReason })
  }
  const known = subscription(last, s)
  const salary = isSalarySeries(s, id, last)
  const pattern = salary
    ? { interval: intervals.find((n) => salaryDay(rows, n)) }
    : last.amount < 0 && isEveryday(s, cat)
      ? cadence(rows.slice(0, 2), false)
      : cadence(rows, known)
  const { interval } = pattern
  if (!interval) return null
  const skipped = !!pattern.skipped
  if (last.amount < 0 && !skipped && !pattern.moved && erratic(rows, interval)) {
    review(
      t('The intervals between the payments vary. Perhaps you only pay when you need something.'),
      interval,
    )
    return null
  }
  const stable =
    pattern.stable ||
    (rows[2] &&
      (offset(rows[2], prev, interval) <= 6 || (salary && salaryDay(rows.slice(1), interval))))
  const variable = !closePrice(last, prev)
  const consistent = stable && closePrice(rows[2], prev)
  const plausibleChange =
    known &&
    !stable &&
    variable &&
    Math.abs(last.amount - prev.amount) <= Math.abs(prev.amount) * 0.35
  if (!stable && variable && !plausibleChange) {
    if (known)
      review(
        t(
          'Known subscription provider with a clear change in the amount. Please check the interval and the amount.',
        ),
        interval,
      )
    return null
  }
  if (
    !consistent &&
    last.amount < 0 &&
    variableSpending.includes(cat) &&
    !/abo|subscription|deutschlandticket/i.test(last.name + ' ' + (last.note || ''))
  )
    return null
  return {
    interval,
    variable,
    moved: pattern.moved,
    skipped,
    recognition: known ? t('Known subscription provider') : '',
  }
}
// Whether the bank books on this date what is due on another. Many banks are also closed on
// Christmas Eve and New Year's Eve.
function bookedOn(date, due, direction) {
  const d = bankDay(due, direction)
  const closed = ['12-24', '12-31'].includes(d.slice(5))
  return d === date || (closed && bankDay(day(d, direction), direction) === date)
}
// The day of the month that explains as many of the latest payments in a row as possible, and
// whether the bank books before or after the days it is closed. The dates alone do not tell: what is
// due on the 28th can be booked on the 30th.
function usualDay([newest, ...older], usual) {
  const dates = older.slice(0, 5).map((r) => r.date)
  let best = null,
    most = 0
  for (const direction of [usual, -usual])
    for (let due = newest.date; bookedOn(newest.date, due, direction); due = day(due, -direction)) {
      const own = Number(due.slice(-2))
      // The last day of a month also stands for those it does not have.
      for (let dom = own; dom <= (due === month(due, 0, 31) ? 31 : own); dom++) {
        const fits = (date) =>
          [0, -1, 1].some((n) => bookedOn(date, month(date, n, dom), direction))
        const other = dates.findIndex((date) => !fits(date))
        if (dates.length && other < 0) return { dom, direction }
        if (other > most) {
          most = other
          best = { dom, direction }
        }
      }
    }
  return best
}
// Whether a salary came at its usual time, or the next one went on from there.
function inRhythm(rows, i, interval, confirmed) {
  const [next, r, before] = [rows[i - 1], rows[i], rows[i + 1]]
  const gap = next && offset(r, next, interval)
  if (before) {
    const off = offset(before, r, interval)
    const again = next && offset(before, next, 2 * interval)
    // The next one fits the one before it better.
    if (gap > 4 && again < off && again < gap) return false
    if (off <= 4 || usualDay([r, before], -1)) return true
    if (again < gap) return false
  }
  return gap <= 4 || (salaryDay(rows.slice(i, i + 4), interval, confirmed) || r.date) === r.date
}
// The planned date after the last booking, which can lie in another month than the day on which it
// was due.
function plannedAfter(rows, plan, { interval, dom, manual, salary }) {
  const [last] = rows
  if (plan.source && validDate(plan.start)) {
    const next = upcoming(plan.start, day(last.date, 4), interval)
    return isPaid(rows, next, { interval, dom }, salary) ? month(next, interval, dom) : next
  }
  const date = (salary && salaryDay(rows, interval, manual)) || last.date
  const due = [0, -1, 1].map((n) => month(date, n, dom))
  return month(due.find((d) => Math.abs(distance(d, date)) <= 5) || date, interval, dom)
}
// Works out the next due date: the day of month, a usual shift around weekends and the first
// date after the cutoff. Returns null when the contract has stopped.
function nextPayment(s, id, rows, plan, rhythm, { today, cutoff, retainFrom, manual }) {
  const { interval, moved } = rhythm
  const last = rows[0] || plan.source
  const scheduled = plan.source && validDate(plan.start)
  const salary = isSalarySeries(s, id, last)
  // One that came at another time does not show the usual day.
  const regular = salary ? rows.filter((r, i) => inRhythm(rows, i, interval, manual)) : rows
  const dates = regular.slice(0, 2).map((r) => +r.date.slice(-2))
  // Banks move a payment before or after a non-banking day. Salary usually comes earlier.
  const usual = salary ? -1 : 1
  const moves =
    !scheduled && !plan.dom && regular.slice(0, 6).every((r) => bankDay(r.date, 1) === r.date)
  const found = moves && usualDay(regular, usual)
  const dom = scheduled
    ? Number(plan.start.slice(-2))
    : (Number.isInteger(plan.dom) && plan.dom > 0 && plan.dom <= 31 ? plan.dom : 0) ||
      found?.dom ||
      (moved || Math.abs(dates[0] - dates[1]) > 20 ? dates[0] : Math.max(...dates))
  const direction = !moves || regular.length < 3 ? 0 : found?.direction || usual
  const shift = scheduled || plan.dom || moved || found ? 0 : dateBias(s, id, rows, today, dom)
  const open = rows.length ? plannedAfter(rows, plan, { interval, dom, manual, salary }) : null
  // A debit from the last days before the period that the bank has not booked yet is still to come.
  // Income from then only counts once it is there.
  const due = open && retainFrom && last.amount < 0 ? dueDate(open, shift, direction) : null
  const late = due && due < retainFrom && day(due, 5) >= retainFrom
  let nominal = scheduled && !late ? upcoming(plan.start, cutoff, interval) : open
  while (scheduled && isPaid(rows, nominal, { interval, dom }, salary))
    nominal = month(nominal, interval, dom)
  let next = dueDate(nominal, shift, direction)
  if (!manual && day(next, 5) < (retainFrom || today)) return null
  while (next <= cutoff && !late) {
    nominal = month(nominal, interval, dom)
    next = dueDate(nominal, shift, direction)
  }
  return { dom, shift, nominal, direction, next }
}
// The contract as the interface shows it: its bookings, the planned amount and what is known.
function describeContract(s, id, rows, plan, rhythm, timing, history) {
  const last = rows[0] || plan.source
  const prev = rows[1]
  const { interval, variable, moved, skipped, recognition } = rhythm
  const cat = plan.cat || category(last, s)
  const planned =
    Number.isSafeInteger(plan.amount) && plan.amount > 0
      ? Math.sign(last.amount) * plan.amount
      : automaticAmount(rows.length ? rows : [last], cat)
  return {
    ...last,
    name: plan.title || contractName(last, plan, s),
    cat,
    direction: timing.direction,
    skipped,
    recognition: [
      recognition,
      moved && t('Day of the debit shifted'),
      rows.some((r) => r.account !== last.account) && t('Account changed'),
    ]
      .filter(Boolean)
      .join(' · '),
    amount: planned,
    foreign: rows
      .slice(0, 2)
      .some((r) => /\b(USD|GBP|JPY|CHF|CAD|AUD|TRY|PLN|SEK|NOK|DKK)\b/i.test(r.note || '')),
    variable: variable || rows.slice(1, 4).some((r) => r.amount !== last.amount),
    increase: prev && last.amount < prev.amount && last.amount < 0 ? prev.amount - last.amount : 0,
    id,
    rows: history ? [...rows, ...history] : rows,
    next: timing.next,
    end: timing.end,
    nominal: timing.nominal,
    shift: timing.shift,
    interval,
    dom: timing.dom,
    manual: !!s.cycles[id],
  }
}
export function contracts(
  s,
  today,
  {
    includeEnded = false,
    includeToday = false,
    retainFrom = null,
    ownerReview = null,
    rejectedRows = null,
  } = {},
) {
  const cutoff = retainFrom ? day(retainFrom, -1) : includeToday ? day(today, -1) : today
  const context = { today, cutoff, retainFrom, ownerReview }
  const ownerMatch = s.ownerMatch || ownerEvidence(s).matches
  const groups = contractGroups(s, today)
  const list = []
  // Only the chosen series determines the cadence. Attach the other history afterwards.
  const history = new Map()
  for (const [from, to] of Object.entries(s.mergedContracts || {})) {
    if (!groups.has(to) || !groups.has(from) || from === to) continue
    if (!history.has(to)) history.set(to, [])
    history.get(to).push(...groups.get(from))
    groups.delete(from)
  }
  for (const [id, rows] of groups) {
    rows.sort((a, b) => b.date.localeCompare(a.date))
    const plan = s.plans?.[id] || {}
    const last = rows[0] || plan.source
    const manual = s.cycles[id]
    if (manual === 0) {
      if (rejectedRows) for (const row of rows) rejectedRows.add(row)
      continue
    }
    const rhythm = intervals.includes(manual)
      ? { interval: manual, variable: false, moved: false, skipped: false, recognition: '' }
      : detectRhythm(rows, s, plan, id, context)
    if (!rhythm) continue
    if (!last || (!(plan.source && validDate(plan.start)) && !rows.length)) continue
    const timing = nextPayment(s, id, rows, plan, rhythm, { ...context, manual })
    if (!timing) continue
    timing.end = validDate(plan.end) ? plan.end : null
    if (timing.end && (timing.next > timing.end || (retainFrom && timing.end < today))) {
      if (!includeEnded) continue
      timing.next = null
    }
    // Never delete bookings or override an explicitly confirmed schedule. A category that the user
    // chose for the contract or for payments to the partner is an answer as well.
    const answered = manual || plan.source || plan.cat || last.contractId || taught(last, s)
    if (!answered && ownerMatch(last)) {
      ownerReview?.push({
        ...last,
        id,
        rows,
        interval: rhythm.interval,
        dom: timing.dom,
        possibleOwner: true,
      })
      continue
    }
    list.push(describeContract(s, id, rows, plan, rhythm, timing, history.get(id)))
  }
  return list.sort((a, b) => (a.next || '9999').localeCompare(b.next || '9999'))
}
// The payments of a contract among all of its partner. Others are outside of the rhythm and
// have another amount, unless the user or a file assigned them.
function steady(id, rows, today) {
  const tracks = trackRows(rows, today)
  const enough = Math.min(3, Math.max(...tracks.map((track) => track.length)))
  const regular = tracks.filter((track) => track.length >= enough).flat()
  const assigned = (r) => r.contractId || r.fileContract === id
  return rows.filter((r) => assigned(r) || regular.some((x) => x === r || closePrice(x, r)))
}
// The contract of each booking, by its id. One that stopped or is not recognized any more keeps
// its bookings if there is a category for it. What comes after its end stands alone again.
export function bookingContracts(s, today, active) {
  const result = new Map()
  const add = (id, rows, end) => {
    for (const r of rows) if (!end || r.date <= end) result.set(r, id)
  }
  for (const [id, rows] of contractGroups(s, today)) {
    const { cat, end } = s.plans?.[id] || {}
    if (cat) add(id, steady(id, rows, today), end)
  }
  for (const c of active) add(c.id, c.rows, c.end)
  return result
}
// Makes payments no contract any more. They keep the category that was chosen for it.
export function dropContract(s, id, rows, today) {
  const { cat } = s.plans[id] || {}
  if (cat)
    for (const r of rows) if (!r.cat && !r.noRule) Object.assign(r, { cat, noTraining: true })
  for (const [from, to] of Object.entries(s.mergedContracts || {}))
    if (to === id) dropContract(s, from, [], today)
  const groups = contractGroups(s, today)
  // A payment on each account, because the contract can have moved to another one.
  const own = (groups.get(id) || []).filter((r) => !r.contractId && r.fileContract !== id)
  const paid = new Map(own.map((r) => [partnerKey(r, s), r]))
  delete s.plans[id]
  delete s.cycles[id]
  if (!paid.has(id)) s.cycles[id] = 0
  // The identifier of a partner stands for all payments to it. Beside other contracts only this
  // one ends, if the date leads back to it. Otherwise those stay that the user confirmed.
  for (const [partner, r] of paid.has(id) ? paid : []) {
    const others = [...groups.keys()].some((k) => k.startsWith(partner + '|'))
    const single = datedId(partner, r)
    s.cycles[others && rowsWith(s, today, single, 0).includes(r) ? single : partner] = 0
  }
}
// Whether there is more with the partner of a payment outside of all contracts than this one: other
// contracts, or the shops behind a payment service.
function hasOthers(s, r, active) {
  const base = partnerKey(r, s)
  const saved = Object.keys({ ...s.cycles, ...s.plans }).some(
    (id) => id.startsWith(base) && (s.cycles[id] || s.plans[id]),
  )
  const running = active.some((c) => c.rows.some((x) => partnerKey(x, s) === base))
  return saved || running || !!serviceOf(partnerName(r, s))
}
// The identifier for what the user decides about such a payment. The one of the partner stands for
// all payments to it. So beside others the payment has its own.
export function looseId(s, r, active) {
  const base = partnerKey(r, s)
  const own = ownId(base, r)
  return s.cycles[own] === 0 || hasOthers(s, r, active) ? own : base
}
// The payments that this decision would be about.
function rowsWith(s, today, id, interval) {
  const cycles = { ...s.cycles, [id]: interval }
  return contractGroups({ ...s, cycles }, today).get(id) || []
}
// Makes a payment outside of all contracts one with this interval. All payments to the partner can
// only be the contract if it holds this one and they keep their distance.
export function beginContract(s, id, r, interval, today) {
  const rows = rowsWith(s, today, id, interval)
  const alone = !rows.includes(r) || isCrowded(rows)
  s.cycles[alone ? ownId(partnerKey(r, s), r) : id] = interval
}
// Confirms a contract with the payments it shows, newest first, and returns its identifier. If the
// one it had leads to another newest payment, the contract gets one of its own. That is named after
// the newest one it shows, because there it goes on. Once confirmed, a contract keeps the one it has.
export function confirmContract(s, { id, rows }, interval, today) {
  const [newest, ...older] = rows
  const goesOn = () => {
    const held = rowsWith(s, today, id, interval)
    return held.includes(newest) && !held.some((r) => r.date > newest.date)
  }
  if (newest && !s.cycles[id] && !goesOn()) {
    const plan = s.plans[id]
    delete s.plans[id]
    id = ownId(partnerKey(newest, s), newest)
    if (plan) s.plans[id] = plan
    for (const r of older) r.contractId = id
    // Nothing of another contract comes along.
    if (rowsWith(s, today, id, interval).length > rows.length) newest.contractId = id
  }
  s.cycles[id] = interval
  return id
}
// Contracts that go on with another account keep their settings when the first one is removed.
export function leaveAccount(s, account, today) {
  const rows = s.rows.filter((r) => r.account !== account)
  const after = new Map()
  for (const [id, list] of contractGroups({ ...s, rows }, today))
    for (const r of list) after.set(r, id)
  for (const [id, list] of contractGroups(s, today)) {
    const to = after.get(list.find((r) => r.account !== account))
    if (!to || to === id) continue
    for (const saved of [s.plans, s.cycles]) {
      if (id in saved) saved[to] = saved[id]
      delete saved[id]
    }
    renameInFile(s, id, to)
  }
}
// Removes an account with its bookings and the contracts that were entered for it by hand.
export function removeAccount(s, id, today) {
  for (const [k, p] of Object.entries(s.plans))
    if (p.source?.account === id) {
      delete s.plans[k]
      delete s.cycles[k]
    }
  if (!s.accounts.find((a) => a.id === id)?.imported) rememberOwn(s, id)
  leaveAccount(s, id, today)
  s.accounts = s.accounts.filter((a) => a.id !== id)
  s.rows = s.rows.filter((r) => r.account !== id)
  s.pendingChoices &&= s.pendingChoices.filter((r) => r.account !== id)
}
// The accounts a forecast was made for. With others it cannot be compared.
export const accountIds = (s) =>
  JSON.stringify(
    openAccounts(s)
      .map((a) => a.id)
      .sort(),
  )
export function archiveFor(s, today) {
  if (!s.archive?.length) return []
  const ids = accountIds(s)
  return (s.archive || []).filter(
    (a) => a.ids === ids && a.date < today && a.date >= day(today, -90),
  )
}
function dateBias(s, id, rows, today, dom) {
  const errors = []
  for (const a of archiveFor(s, today)) {
    if (!a.due.includes(id) || distance(today, a.date) < 6) continue
    const hits = rows.map((r) => distance(r.date, a.date) - 1).filter((d) => Math.abs(d) <= 4)
    if (hits.length === 1) {
      // The inferred day may already have moved since that forecast.
      const expected = day(a.date, 1)
      const residual = hits[0] - distance(month(expected, 0, dom), expected)
      if (Math.abs(residual) <= 4) errors.push(residual)
    }
  }
  if (errors.length < 2) return 0
  errors.sort((a, b) => a - b)
  const median = errors[Math.floor(errors.length / 2)]
  return errors.filter((d) => d === median).length > errors.length / 2 ? median : 0
}
// The same period boundary applies to the calendar and account-specific forecasts.
export function paymentStart(s, today) {
  return incomePeriod(s, today)?.start || month(today, 0, 1)
}
// Deposits up to this many days apart, such as from two employers, are one payday.
const samePayday = 10
// A salary that only a file knows starts the current period as long as the next one can still come.
const recentPayday = 62
// Salary series and every deposit that counts as salary, booked or only reserved. With retainFrom
// the series that went on until that day are known as well.
function salaryDeposits(all, today, retainFrom) {
  // Debits say nothing about it and are most of the bookings.
  const incoming = all.rows.filter((r) => r.amount > 0 && !all.refunds?.has(r))
  const s = { ...all, ownerMatch: all.ownerMatch, rows: incoming }
  const isPay = (c) => c.amount > 0 && category(c, s) === special.salary
  const active = contracts(s, today, { retainFrom })
  const contractOf = bookingContracts(s, today, active)
  const salaries = active.filter(isPay)
  const salaryRows = new Map(salaries.flatMap((c) => c.rows.map((r) => [r, c.id])))
  const byId = new Map(salaries.map((c) => [c.id, c]))
  const employers = salaries.map((c) => {
    const { source } = s.plans?.[c.id] || {}
    return { name: partnerName(c.rows[0] || source, s), salary: c.amount }
  })
  // Less than half of the salary from the same employer is something else, such as a refund.
  const extra = (r) =>
    !salaryRows.has(r) &&
    employers.some(({ name, salary }) => r.amount * 2 < salary && partnerName(r, s) === name)
  const isSalary = (r) => {
    if (r.transfer || r.amount <= 0 || extra(r)) return false
    const id = salaryRows.get(r) ?? cycleKey(r)
    if (s.plans?.[id]?.end && !byId.has(id)) return false
    const cat = category(r, s, contractOf.get(r))
    return s.cycles[id] !== 0 && (byId.has(id) || cat === special.salary)
  }
  // A reservation is in no contract yet, so its partner has to do.
  const employer = (r) => employers.some(({ name }) => partnerName(r, s) === name)
  const reserved = pendingRows(s).filter((r) => isSalary(r) || (employer(r) && !extra(r)))
  // When each series is due for the first time from a day on.
  const due = (from) => {
    const list = contracts(s, today, { retainFrom: from }).filter(isPay)
    return list.map((c) => c.next)
  }
  return { salaries, deposits: incoming.filter(isSalary), reserved, due }
}
export function incomePeriod(s, today) {
  if (s.availableUntil === 'month') return { start: month(today, 0, 1), date: month(today, 1, 1) }
  // After five days a late salary ends its series, but the period still waits for it.
  const { salaries, deposits, reserved, due } = salaryDeposits(s, today, day(today, -recentPayday))
  // The latest deposit; on the same day the first one listed.
  const last = deposits
    .filter((r) => r.date <= today && (!r.imported || distance(today, r.date) <= recentPayday))
    .reduce((a, r) => (!a || r.date > a.date ? r : a), undefined)
  // A planned payment alone never starts a new period.
  if (!last) return null
  // The next salary can be booked already, for a later day.
  const [ahead] = deposits
    .map((r) => r.date)
    .filter((d) => d > today)
    .sort()
  // Otherwise the period waits for the next one of the same series, however late it is. A bonus
  // some days after the salary belongs to its payday.
  const isBonusTo = (r) =>
    r.date < last.date &&
    distance(last.date, r.date) <= samePayday &&
    partnerKey(r, s) === partnerKey(last, s)
  const own =
    salaries.find((c) => c.rows.some((r) => r.date === last.date)) ||
    salaries.find((c) => c.rows.some(isBonusTo))
  const next = own
    ? dueDate(
        plannedAfter(own.rows, s.plans?.[own.id] || {}, { ...own, salary: true }),
        own.shift,
        own.direction,
      )
    : month(last.date, 1)
  // Another series can end it earlier. A late salary from there may not come any more, for example
  // after a change of the employer. So it only counts for five days, and not beside a booked one.
  const from = day(today, ahead ? 1 : -5)
  const others = due(from > last.date ? from : day(last.date, 1))
  // The next salary ends the period on its day at the latest, even if it is only reserved. It counts
  // once it is booked, because that starts the next period.
  const held = reserved.map((r) => r.date).filter((d) => distance(d, last.date) > samePayday)
  const [date] = [ahead || next, ...others, ...held].sort()
  return { start: last.date, date }
}
// The days the salary periods start, oldest first and ending with the current one.
// Deposits a few days apart, such as from two employers, start one period. Null
// with the month setting or without a known salary.
export function salaryStarts(s, today) {
  const current = incomePeriod(s, today)
  if (s.availableUntil === 'month' || !current) return null
  // Walk back from the current start so the periods join it without a gap. In a
  // past cluster the earliest deposit starts the period, so it holds one salary.
  const starts = [current.start]
  // A salary that is booked for a later day does not change them.
  const rows = s.rows.filter((r) => r.date <= current.start)
  const before = { ...s, ownerMatch: s.ownerMatch, rows }
  const dates = salaryDeposits(before, current.start).deposits.map((r) => r.date)
  for (const d of [...new Set(dates)].sort().reverse()) {
    if (d >= current.start) continue
    if (distance(starts[0], d) > samePayday) starts.unshift(d)
    else if (starts.length > 1) starts[0] = d
  }
  return starts
}
// A past period, offset periods before the current one: from one salary to the
// next. Before the first known salary the periods go back monthly on the same day;
// without salary starts they are calendar months.
export function pastPeriod(starts, today, offset) {
  if (!starts) {
    const start = month(today, offset, 1)
    return { start, end: day(month(start, 1), -1) }
  }
  const index = starts.length - 1 + offset
  if (index >= 0) return { start: starts[index], end: day(starts[index + 1], -1) }
  const first = starts[0]
  return { start: month(first, index), end: day(month(first, index + 1), -1) }
}
// What is left over beside the contracts with a partner. This identifier only keeps that it is none.
const restId = (key) => key + '|rest'
export function irregular(s, today, active) {
  const review = []
  // A rejected track must not come back as a generic merchant suggestion.
  const covered = new Set(active.flatMap((c) => c.rows))
  contracts(s, today, {
    ownerReview: review,
    retainFrom: paymentStart(s, today),
    rejectedRows: covered,
  })
  for (const c of review) for (const row of c.rows) covered.add(row)
  const groups = new Map(active.map((c) => [c.id, null]))
  for (const r of s.rows) {
    if (
      !r.amount ||
      isTopUp(r) ||
      covered.has(r) ||
      r.contractId ||
      r.transfer ||
      s.refunds?.has(r)
    )
      continue
    const k = cycleKey(r)
    if (
      s.cycles[partnerKey(r, s)] === 0 ||
      s.plans?.[k]?.end ||
      s.cycles[k] === 0 ||
      s.cycles[restId(k)] === 0 ||
      groups.get(k) === null
    )
      continue
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push(r)
  }
  const possible = []
  for (const [id, rows] of groups) {
    if (!rows || rows.length < 3) continue
    rows.sort((a, b) => b.date.localeCompare(a.date))
    const last = rows[0],
      cat = category(last, s)
    if (
      last.date < day(today, -100) ||
      casualPurchase(rows, s, cat) ||
      mixedShops(rows, s) ||
      isEveryday(s, cat)
    )
      continue
    const gap = (a, b) => (Date.parse(a.date) - Date.parse(b.date)) / dayMs
    const gaps = [gap(last, rows[1]), gap(rows[1], rows[2])]
    if (gaps.some((n) => n < 18 || n > 105)) continue
    const interval = [1, 2, 3].sort(
      (a, b) => Math.abs(a * 30 - gap(last, rows[1])) - Math.abs(b * 30 - gap(last, rows[1])),
    )[0]
    possible.push({
      ...last,
      id,
      rows,
      interval,
      reviewReason: t(
        'The intervals between the payments vary. Please check the suggested interval.',
      ),
    })
  }
  // The identifier of a partner stands for all payments to it, so beside others a suggestion gets
  // its own. A series is named after its newest payment if that leads back to it. What is left over
  // keeps the settings that some of its payments already have.
  const all = [...review, ...possible]
  const shared = (c) => hasOthers(s, c, [...active, ...all.filter((x) => x !== c)])
  for (const c of review) {
    if (c.id !== partnerKey(c, s) || !shared(c)) continue
    const [newest] = c.rows
    const id = datedId(c.id, newest)
    if (rowsWith(s, today, id, 0).includes(newest)) c.id = id
  }
  const saved = [...contractGroups(s, today)].filter(([id]) => settled(s, id))
  for (const c of possible) {
    const mine = saved.filter(([, rows]) => rows.some((r) => c.rows.includes(r))).map(([id]) => id)
    const free = mine.find((id) => !all.some((x) => x !== c && x.id === id))
    if (free || shared(c)) c.id = free || restId(c.id)
  }
  // A suggestion shows the amount that confirming it plans.
  for (const c of all) c.amount = automaticAmount(c.rows, category(c, s, c.id))
  return all
}
