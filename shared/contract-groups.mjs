// Which payments belong together as one contract.
import { findShop } from './merchants.mjs'
import { day, dayMs, distance, month } from './dates.mjs'
import { cycleKey, key, merchant } from './rows.mjs'
import { category, everyday, frequentShops, parentOf } from './categories.mjs'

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
  const processor = /^(paypal|klarna|stripe|sumup)\b/.test(name)
  if (processor && /\bapple (services|com\/bill)\b/i.test(r.note || '')) return 'Apple Services'
  const shop = findShop(r, s)
  if (
    shop &&
    (processor ||
      [
        'Streaming',
        'KI-Abos',
        'Wohnen',
        'Strom & Gas',
        'Internet & Mobilfunk',
        'Hosting & Server',
      ].includes(shop.kind || shop.cat) ||
      shop.name === 'Vattenfall')
  )
    return shop.name
  return name.replace(/\s+(gmbh|ag|se|gmbh & co kg)$/, '')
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
// How well a payment continues a series, by date and amount. Less is better.
function trackCost({ rows, due }, r, at, now) {
  const i = due.findIndex((d) => Math.abs(d - at) <= 5)
  if (i < 0) return Infinity
  const prev = rows.at(-1)
  // While the usual payment can still come, less than half of it is something else.
  if (now <= due[i] + 5 && Math.abs(r.amount) * 2 < Math.abs(prev.amount)) return Infinity
  const diff = Math.abs(r.amount - prev.amount) / Math.abs(prev.amount)
  const a = purpose(r),
    b = purpose(prev)
  const other = a && b && a !== b
  if (other && diff > sameAmount) return Infinity
  return Math.abs(due[i] - at) + Math.min(diff * 12, 8) + (other ? 6 : 0) + intervals[i]
}
// Sorts the payments of one partner into series. Each continues the one it fits best, unless a
// payment a few days later fits that one better.
export function trackRows(rows, today) {
  const tracks = []
  const sorted = rows.slice().sort(byDate)
  const dayOf = (date) => Date.parse(date) / dayMs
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
    track.due = intervals.map((n) => dayOf(month(r.date, n)))
  }
  return tracks.map((t) => withoutFalseStart(t.rows))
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
// One screen groups the same state several times. withGroupCache keeps the grouping for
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
    if (!r.amount || r.transfer || r.date > today) continue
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
// Gives each payment to the closest manual schedule by date and amount. Returns the rest.
function assignManual(rows, manual, add) {
  const rest = []
  for (const r of rows) {
    let match,
      best = Infinity
    for (const [id, p] of manual) {
      const delta = dayGap(r.date, +p.start.slice(-2))
      const diff = Math.abs(Math.abs(r.amount) - p.amount) / p.amount
      const cost = delta + Math.min(diff * 20, 15)
      if (cost < best && (diff < 0.16 || (delta <= 4 && diff <= 0.5))) {
        match = id
        best = cost
      }
    }
    if (match) add(match, r)
    else rest.push(r)
  }
  return rest
}
// Several contracts with one partner, such as two insurance policies, form separate tracks.
function recurringTracks(rest, canonical, s, generic, today, known) {
  const cat = category(rest[0], s)
  const canSplit =
    rest[0].amount > 0 ||
    (!everyday.has(cat) && !everyday.has(parentOf(s, cat)) && !frequentShops.includes(cat))
  const sorted = rest.slice().sort(byDate)
  const crowded = sorted.some((r, i) => i && distance(r.date, sorted[i - 1].date) < 19)
  const tracks = canSplit && rest.length >= 3 && crowded ? trackRows(rest, today) : []
  const recurring = tracks.filter(
    (t) => t.length >= 2 && (t.length >= 3 || t[0].amount === t[1].amount),
  )
  const split =
    (recurring.length >= 2 &&
      (rest[0].amount > 0 ||
        ((known || recurring.length <= 6) &&
          recurring.some(
            (t) =>
              t.length >= 3 ||
              purpose(t[0]) ||
              t[0].amount !== recurring[0][0].amount ||
              canonical !== cycleKey(t[0]),
          )))) ||
    (recurring.length && (rest[0].amount > 0 || generic))
  // Payments that keep their distance are one series at most.
  const single = crowded ? recurring.length === 1 && recurring[0] : sorted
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
// Saved identifiers of single series. Each names the payment its series once began with.
function savedStarts(s) {
  return [...savedContractIds(s)].sort().flatMap((id) => {
    const [, base, date, amount] = /^(.*)\|(\d{4}-\d\d-\d\d)\|(-?\d+)$/.exec(id) || []
    return base ? [{ id, base, date, amount: +amount }] : []
  })
}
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
function groupRows(s, today) {
  const groups = new Map()
  const add = (id, r) => {
    if (!groups.has(id)) groups.set(id, [])
    if (r) groups.get(id).push(r)
  }
  const saved = savedStarts(s)
  for (const [canonical, { rows, manual }] of partnerBuckets(s, today, add)) {
    let rest = assignManual(rows, manual, add)
    if (!rest.length) continue
    const keys = [...new Set(rest.map(cycleKey))]
    const pinned = [...new Set([...keys, canonical])].filter(
      (k) => !s.plans?.[k]?.source && (s.plans?.[k] || s.cycles[k] != null),
    )
    if (pinned.length > 1) {
      for (const r of rest) add(cycleKey(r), r)
      continue
    }
    const base = pinned[0] || canonical
    if (s.cycles[base] === 0) continue
    // Preserve user-defined schedules and assignments, including split tracks.
    if (!s.cycles[base] && !rest.some((r) => s.cycles[base + '|' + r.date + '|' + r.amount])) {
      const payments = rest.filter((r) => !isTopUp(r))
      if (!payments.length) continue
      if (payments.length !== rest.length) rest = payments
    }
    const generic =
      /^(paypal|klarna|stripe|sumup)\b/.test(merchant(rest[0])) && canonical === cycleKey(rest[0])
    const starts = saved.filter((x) => x.base === base)
    const known = starts.length > 0
    const { recurring, split, single } = recurringTracks(rest, canonical, s, generic, today, known)
    if (generic && !pinned.length && !manual.length) continue
    if (!split) rest = withoutOthers(rest, recurring)
    if (!split && !manual.length) {
      const id = (!pinned.length && single && savedId(s, starts, [single], single)) || base
      for (const r of rest) add(id, r)
      continue
    }
    const series = split ? recurring : [rest.slice().sort(byDate)]
    const used = new Set()
    if (pinned.length && s.plans?.[base]?.amount)
      series.sort(
        (a, b) =>
          Number(b.some((r) => Math.abs(r.amount) === s.plans[base].amount)) -
          Number(a.some((r) => Math.abs(r.amount) === s.plans[base].amount)),
      )
    for (const t of series) {
      let id = savedId(s, starts, series, t) || base + '|' + t[0].date + '|' + t[0].amount
      if (pinned.length && !used.size) id = base
      if (used.has(id)) id += '|' + used.size
      used.add(id)
      for (const r of t) add(id, r)
    }
  }
  return joinAccountChanges(groups, s)
}
// Merchant recognition is supporting evidence, never a schedule on its own.
const subscriptionCategories = new Set(['Streaming', 'KI-Abos', 'Hosting & Server'])
export function subscription(r, s) {
  const shop = r.amount < 0 && findShop(r, s)
  return shop && subscriptionCategories.has(shop.kind || shop.cat) ? shop.id : null
}
export const offset = (older, newer, n) => Math.abs(distance(month(older.date, n), newer.date))
export const closePrice = (a, b) => Math.abs(a.amount - b.amount) <= Math.abs(b.amount) * sameAmount

// A switch requires disjoint histories and evidence of the same cadence or price.
// Keep the latest account's key so edits, exclusions and future payments stay on that account.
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
      (!known &&
        (everyday.has(cat) ||
          everyday.has(parentOf(s, cat)) ||
          frequentShops.includes(cat) ||
          /^(paypal|klarna|stripe|sumup)\b/i.test(name)))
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
      if (
        prev.account === first.account ||
        distance(first.date, prev.date) < 18 ||
        s.cycles[before.id] != null ||
        s.plans?.[before.id]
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
    }
  }
  return groups
}
