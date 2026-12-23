// Recurring payments: detection, manual contracts and their due dates.
import { special } from './category-names.mjs'
import { findShop } from './merchants.mjs'
import { bankDay, day, dayMs, distance, dueDate, iso, month } from './dates.mjs'
import { cycleKey, key, merchant } from './rows.mjs'
import { category, everyday, frequentShops, parentOf, variableSpending } from './categories.mjs'
import { ownerEvidence } from './ledger.mjs'

// Months between two payments of a contract.
const intervals = [1, 2, 3, 6, 12]
// Relative change up to which two payments count as the same amount.
const sameAmount = 0.15
const validStart = (d) =>
  typeof d === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) &&
  iso(new Date(d)) === d
export function setContract(s, oldId, { name, account, amount, start, interval, cat, title, end }) {
  name = name.trim()
  if (!name || !s.accounts.some((a) => a.id === account))
    throw Error('Bitte Zahlungspartner und Konto angeben.')
  if (!Number.isSafeInteger(amount) || !amount)
    throw Error('Bitte einen Betrag größer als null angeben.')
  if (!validStart(start) || !intervals.includes(interval))
    throw Error('Bitte Termin und Intervall prüfen.')
  if (end && !validStart(end)) throw Error('Bitte das Vertragsende prüfen.')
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
    throw Error('Dieser Vertrag existiert bereits.')
  let id =
    oldId && s.plans[oldId]?.source && cycleKey(s.plans[oldId].source) === base ? oldId : base
  if (id !== oldId && (s.plans[id] || s.cycles[id] != null)) {
    let n = 2
    while (s.plans[base + '#' + n] || s.cycles[base + '#' + n] != null) n++
    id = base + '#' + n
  }
  if (oldId && oldId !== id) for (const r of s.rows) if (r.contractId === oldId) delete r.contractId
  if (oldId && oldId !== id) {
    delete s.plans[oldId]
    delete s.cycles[oldId]
  }
  s.plans[id] = { source, start, cat, title, amount: Math.abs(amount), ...(end ? { end } : {}) }
  s.cycles[id] = interval
  return id
}
function upcoming(start, today, interval) {
  if (start > today) return start
  const months =
    (Number(today.slice(0, 4)) - Number(start.slice(0, 4))) * 12 +
    Number(today.slice(5, 7)) -
    Number(start.slice(5, 7))
  const offset = Math.floor(months / interval) * interval
  const date = month(start, offset)
  return date > today ? date : month(start, offset + interval)
}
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
function trackRows(rows, today) {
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
// Statements with actual fees or interest are still monetary transactions.
export function bankNotice(r) {
  return (
    r.amount === 0 &&
    /pflichtinformation|rechnungsabschluss|information zur abrechnung|kontoabschluss|abrechnungszeitraum/i.test(
      r.name + ' ' + (r.note || ''),
    )
  )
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
    const id = cycleKey({ ...r, name: partnerName(r, s) })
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
function subscription(r, s) {
  const shop = r.amount < 0 && findShop(r, s)
  return shop && subscriptionCategories.has(shop.kind || shop.cat) ? shop.id : null
}
const offset = (older, newer, n) => Math.abs(distance(month(older.date, n), newer.date))
const closePrice = (a, b) => Math.abs(a.amount - b.amount) <= Math.abs(b.amount) * sameAmount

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
  const gaps = recent.slice(1).map((older, i) => {
    const newer = recent[i]
    return (
      12 * (Number(newer.date.slice(0, 4)) - Number(older.date.slice(0, 4))) +
      Number(newer.date.slice(5, 7)) -
      Number(older.date.slice(5, 7))
    )
  })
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

export function recognitionInfo(c) {
  if (c.manual) return { level: 'Bestätigt', reason: 'Der Turnus wurde manuell festgelegt.' }
  if (c.uncertain)
    return {
      level: 'Niedrig',
      reason:
        c.reviewReason ||
        (c.possibleOwner
          ? 'Mögliche Zahlung zwischen eigenen Konten.'
          : 'Unregelmäßige Zahlungsabstände.'),
    }
  if (c.skipped)
    return {
      level: 'Mittel',
      reason:
        'Eine Abbuchung fehlt. Die übrigen Termine liegen regelmäßig am gleichen oder einem ähnlichen Kalendertag.',
    }
  const recent = c.rows.slice(0, 6)
  const sameDay =
    recent.length >= 3 && recent.every((r) => r.date.slice(-2) === recent[0].date.slice(-2))
  const regular = recent.slice(1).every((older, i) => offset(older, recent[i], c.interval) <= 6)
  const similar = recent.every((r) => closePrice(r, recent[0]))
  const reason =
    recent.length < 3
      ? 'Erst zwei Buchungen mit passendem Abstand.'
      : !regular
        ? 'Die Zahlungstermine haben sich verschoben.'
        : sameDay && similar
          ? 'Regelmäßig am ' +
            Number(recent[0].date.slice(-2)) +
            '. des Monats mit ähnlichen Beträgen.'
          : similar
            ? 'Regelmäßige Abstände und ähnliche Beträge.'
            : 'Regelmäßige Abstände bei wechselnden Beträgen.'
  return { level: recent.length >= 3 && regular && similar ? 'Hoch' : 'Mittel', reason }
}

// The partner as contracts name them without a title of the user.
export function contractName(last, plan, s) {
  const partner = partnerName(last, s)
  return (
    plan.source?.name ||
    (['Kontoführung', 'Apple Services'].includes(partner) ? partner : last.name)
  )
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
// Finds the rhythm of a group without a manual schedule. Returns null when the payments are
// no contract, and reports doubtful candidates for review instead.
function detectRhythm(rows, s, plan, id, { today, retainFrom, ownerReview }) {
  const [last, prev] = rows
  // Some categories speak against a contract, but not once the contract has one of its own.
  const cat = plan.cat ? '' : category(last, s)
  if (!prev || casualPurchase(rows, s, cat)) return null
  const review = (reviewReason, interval) => {
    if (!plan.end && day(month(last.date, interval), 5) >= (retainFrom || today))
      ownerReview?.push({ ...last, id, rows, interval, uncertain: true, reviewReason })
  }
  const known = subscription(last, s)
  const pattern =
    last.amount < 0 && (everyday.has(cat) || everyday.has(parentOf(s, cat)))
      ? cadence(rows.slice(0, 2), false)
      : cadence(rows, known)
  const { interval } = pattern
  if (!interval) return null
  const skipped = !!pattern.skipped
  if (last.amount < 0 && !skipped && !pattern.moved && erratic(rows, interval)) {
    review('Die Zahlungsabstände schwanken. Möglicherweise zahlst du nur bei Bedarf.', interval)
    return null
  }
  const stable = pattern.stable || (rows[2] && offset(rows[2], prev, interval) <= 6)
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
        'Bekannter Abo-Anbieter mit deutlicher Betragsänderung. Bitte prüfe Turnus und Betrag.',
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
    recognition: known ? 'Bekannter Abo-Anbieter' : '',
  }
}
// Works out the next due date: the day of month, a usual shift around weekends and the first
// date after the cutoff. Returns null when the contract has stopped.
function nextPayment(s, id, rows, plan, rhythm, { today, cutoff, retainFrom, manual }) {
  const { interval, moved } = rhythm
  const last = rows[0] || plan.source
  const dates = rows.slice(0, 2).map((r) => +r.date.slice(-2))
  const scheduled = plan.source && validStart(plan.start)
  const dom = scheduled
    ? Number(plan.start.slice(-2))
    : (Number.isInteger(plan.dom) && plan.dom > 0 && plan.dom <= 31 ? plan.dom : 0) ||
      (moved || Math.abs(dates[0] - dates[1]) > 20 ? dates[0] : Math.max(...dates))
  const shift = scheduled || plan.dom || moved ? 0 : dateBias(s, id, rows, today, dom)
  let nominal = scheduled ? upcoming(plan.start, cutoff, interval) : month(last.date, interval, dom)
  if (scheduled) {
    while (nominal <= day(today, 4)) {
      const following = month(nominal, interval, dom)
      if (!rows.some((r) => r.date >= day(nominal, -4) && r.date < day(following, -4))) break
      nominal = following
    }
  }
  const salary = last.amount > 0 && (plan.cat || category(last, s)) === special.salary
  // Banks move a payment before or after a non-banking day. Salary usually comes earlier.
  const direction =
    scheduled ||
    plan.dom ||
    rows.length < 3 ||
    rows.slice(0, 6).some((r) => bankDay(r.date, 1) !== r.date)
      ? 0
      : salary
        ? -1
        : 1
  let next = dueDate(nominal, shift, direction)
  if (!manual && day(next, 5) < (retainFrom || today)) return null
  while (next <= cutoff) {
    nominal = month(nominal, interval, dom)
    next = dueDate(nominal, shift, direction)
  }
  return { dom, shift, nominal, direction, next }
}
// The contract as the interface shows it: planned amount, explanation and uncertainty.
function describeContract(s, id, rows, plan, rhythm, timing, history) {
  const last = rows[0] || plan.source
  const prev = rows[1]
  const { interval, variable, moved, skipped, recognition } = rhythm
  const cat = plan.cat || category(last, s)
  const salary = last.amount > 0 && cat === special.salary
  const planned =
    Number.isSafeInteger(plan.amount) && plan.amount > 0
      ? Math.sign(last.amount) * plan.amount
      : salary && rows.length
        ? salaryEstimate(rows)
        : last.amount
  return {
    ...last,
    name: plan.title || contractName(last, plan, s),
    cat,
    direction: timing.direction,
    reason: plan.amount
      ? 'Manueller Planbetrag'
      : salary
        ? planned !== last.amount
          ? 'Typisches Gehalt aus bis zu zwölf Zahlungen · mögliche Sonderzahlung'
          : 'Letztes Gehalt · Schätzung'
        : 'Letzte Zahlung',
    skipped,
    recognition: [
      recognition,
      moved && 'Abbuchungstag verschoben',
      rows.some((r) => r.account !== last.account) && 'Konto gewechselt',
    ]
      .filter(Boolean)
      .join(' · '),
    uncertainty:
      !plan.amount &&
      (variable || rows.length < 3 || (salary && rows.some((r) => r.amount !== planned))),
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
    if (!last || (!(plan.source && validStart(plan.start)) && !rows.length)) continue
    const timing = nextPayment(s, id, rows, plan, rhythm, { ...context, manual })
    if (!timing) continue
    timing.end = validStart(plan.end) ? plan.end : null
    if (timing.end && (timing.next > timing.end || (retainFrom && timing.end < today))) {
      if (!includeEnded) continue
      timing.next = null
    }
    // Never delete bookings or override an explicitly confirmed schedule.
    if (!manual && !plan.source && !last.contractId && ownerMatch(last)) {
      ownerReview?.push({
        ...last,
        id,
        rows,
        interval: rhythm.interval,
        dom: timing.dom,
        uncertain: true,
        possibleOwner: true,
      })
      continue
    }
    list.push(describeContract(s, id, rows, plan, rhythm, timing, history.get(id)))
  }
  return list.sort((a, b) => (a.next || '9999').localeCompare(b.next || '9999'))
}
// The payments of a contract among all of its partner. Others are outside of the rhythm and
// have another amount, unless the user assigned them.
function steady(rows, today) {
  const tracks = trackRows(rows, today)
  const enough = Math.min(3, Math.max(...tracks.map((t) => t.length)))
  const regular = tracks.filter((t) => t.length >= enough).flat()
  return rows.filter((r) => r.contractId || regular.some((x) => x === r || closePrice(x, r)))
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
    if (cat) add(id, steady(rows, today), end)
  }
  for (const c of active) add(c.id, c.rows, c.end)
  return result
}
// Makes payments no contract any more. They keep the category that was chosen for it.
export function dropContract(s, id, rows) {
  const { cat } = s.plans[id] || {}
  if (cat) for (const r of rows) if (!r.cat) Object.assign(r, { cat, noTraining: true })
  delete s.plans[id]
  s.cycles[id] = 0
}
export function archiveFor(s, today) {
  if (!s.archive?.length) return []
  const ids = JSON.stringify((s.accounts || []).map((a) => a.id).sort())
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
// Salary series and every deposit up to today that counts as salary.
function salaryDeposits(s, today) {
  const active = contracts(s, today)
  const contractOf = bookingContracts(s, today, active)
  const salaries = active.filter((c) => c.amount > 0 && category(c, s) === special.salary)
  const salaryRows = new Map(salaries.flatMap((c) => c.rows.map((r) => [r, c.id])))
  const byId = new Map(salaries.map((c) => [c.id, c]))
  const deposits = s.rows.filter((r) => {
    if (r.transfer || r.amount <= 0 || r.date > today) return false
    const id = salaryRows.get(r) ?? cycleKey(r)
    if (s.plans?.[id]?.end && !byId.has(id)) return false
    const cat = category(r, s, contractOf.get(r))
    return s.cycles[id] !== 0 && (byId.has(id) || cat === special.salary)
  })
  return { salaries, salaryRows, byId, deposits }
}
export function incomePeriod(s, today) {
  if (s.availableUntil === 'month') return { start: month(today, 0, 1), date: month(today, 1, 1) }
  const { salaries, salaryRows, byId, deposits } = salaryDeposits(s, today)
  // The latest deposit; on the same day the first one listed.
  const last = deposits.reduce((a, r) => (!a || r.date > a.date ? r : a), undefined)
  // A planned payment alone never starts a new period.
  if (!last) return null
  const series = byId.get(salaryRows.get(last) ?? cycleKey(last))
  const planned = salaries[0]?.next
  let date = planned || month(last.date, 1)
  // Automatic series roll forward on the due date. Wait for the actual deposit
  // instead of reserving a second month's expenses when payroll is late.
  if (series) {
    const plan = s.plans?.[series.id]
    const due = plan?.source
      ? upcoming(plan.start, day(last.date, 4), series.interval)
      : dueDate(month(last.date, series.interval, series.dom), series.shift, series.direction)
    if (due < date) date = due
  }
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
  const dates = salaryDeposits(s, current.start).deposits.map((r) => r.date)
  for (const d of [...new Set(dates)].sort().reverse()) {
    if (d >= current.start) continue
    if (distance(starts[0], d) > 10) starts.unshift(d)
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
    if (!r.amount || isTopUp(r) || covered.has(r) || r.contractId || r.transfer || r.date > today)
      continue
    const k = cycleKey(r)
    if (
      s.cycles[cycleKey({ ...r, name: partnerName(r, s) })] === 0 ||
      s.plans?.[k]?.end ||
      s.cycles[k] === 0 ||
      groups.get(k) === null
    )
      continue
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push(r)
  }
  const possible = review
  for (const [id, rows] of groups) {
    if (!rows || rows.length < 3) continue
    rows.sort((a, b) => b.date.localeCompare(a.date))
    const last = rows[0],
      cat = category(last, s)
    if (
      last.date < day(today, -100) ||
      casualPurchase(rows, s, cat) ||
      everyday.has(cat) ||
      everyday.has(parentOf(s, cat))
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
      uncertain: true,
      reviewReason: 'Die Abstände der Zahlungen schwanken. Bitte prüfe den vorgeschlagenen Turnus.',
    })
  }
  return possible
}
