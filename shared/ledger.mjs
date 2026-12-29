// Normalizes stored data and detects internal transfers between own accounts.
import { special } from './category-names.mjs'
import { homeCountry } from './countries.mjs'
import { dayMs } from './dates.mjs'
import { latin } from './letters.mjs'
import { findShop } from './merchants.mjs'
import { settleChoices, withChoices } from './pending-choices.mjs'
import { cardDates, isCardPayment } from './purchases.mjs'
import { key, unnamed } from './rows.mjs'
import {
  alignCategories,
  mergeLabels,
  migrateLabels,
  readPayees,
  renameLabels,
  retireLabels,
  separateDeposits,
  separateIncomeRules,
  splitCategories,
  splitServiceRules,
} from './migrations.mjs'
import { pairUp, sharedBookings } from './same-bookings.mjs'

function personKey(name) {
  const words = latin(String(name || '').toLowerCase()).match(/\p{L}+/gu) || []
  return words.length >= 2 &&
    !words.some((w) =>
      [
        'bank',
        'gmbh',
        'ag',
        'paypal',
        'visa',
        'se',
        'revolut',
        'top',
        'transfer',
        'umbuchung',
      ].includes(w),
    )
    ? words.sort().join(' ')
    : ''
}
// "Alex Beispiel" and "Beispiel, Alex Maria" name the same person.
function sameName(a, b) {
  const words = personKey(b.name).split(' ')
  const shared = personKey(a.name)
    .split(' ')
    .filter((w) => words.includes(w))
  return key(a) === key(b) || shared.length > 1
}
export function ownerEvidence(s) {
  const names = new Set((s.ownerNames || []).map(personKey).filter(Boolean))
  const ids = new Map()
  for (const a of s.accounts || []) if (a.own) ids.set(a.own, a.id)
  for (const r of s.rows) if (r.own) ids.set(r.own, r.account)
  const linked = (r) => r.peer && ids.has(r.peer) && ids.get(r.peer) !== r.account
  for (const r of s.rows)
    if (linked(r) && !r.noTransfer && personKey(r.name)) names.add(personKey(r.name))
  const matches = (r) => !r.noTransfer && (linked(r) || names.has(personKey(r.name)))
  return { matches, linked, ids, names }
}
// Equal amounts are mostly chance. A pair is worth a question if one side leads to the owner or
// names nobody, and neither side leads to a merchant or to a third account.
function plausiblePair(s, owner) {
  const numbered = new Set(owner.ids.values())
  // An account can have further numbers, so an unknown one says nothing next to the owner's name.
  const elsewhere = (t, other) =>
    owner.linked(t)
      ? owner.ids.get(t.peer) !== other.account
      : t.peer && numbered.has(other.account) && !owner.matches(t)
  const purchase = (t) =>
    !owner.matches(t) &&
    (isCardPayment(t) || ![undefined, special.savings].includes(findShop(t, s)?.cat))
  return ({ r, p }) =>
    !elsewhere(r, p) &&
    !elsewhere(p, r) &&
    (sameName(r, p) ||
      ([r, p].some((t) => owner.matches(t) || t.name === unnamed) && !purchase(r) && !purchase(p)))
}
// The booking on another own account that mirrors r. The two sides of a transfer know each
// other. For any other booking it is the closest one with the opposite amount, at most four
// days apart, that is still free and that the user has not ruled out.
export function counterpart(s, r) {
  if (s.mirrors.has(r)) return s.mirrors.get(r)
  let best
  for (const p of s.rows) {
    if (!r.amount || p.account === r.account || p.amount !== -r.amount) continue
    if (s.mirrors.has(p) || (p.noTransfer && !r.noTransfer)) continue
    const gap = Math.abs(Date.parse(p.date) - Date.parse(r.date)) / dayMs
    if (gap <= 4 && (!best || gap < best.gap)) best = { p, gap }
  }
  return best?.p
}
// Settles whether a booking counts as a transfer, whatever prepare would find on its own.
export function setTransfer(r, on) {
  r.noTransfer = !on
  if (on) {
    r.cat = special.transfer
    delete r.contractId
  } else if (r.cat === special.transfer) r.cat = ''
}
// Older bookings only have the hash of a number. A newer one with the same hash knows the number.
const numberOf = (s, hash) => (hash && s.rows.find((r) => r.iban && r.peer === hash)?.iban) || ''
// The IBAN of an own account. If neither its bank nor a file told it, a transfer from another
// account may know it.
export const accountNumber = (s, a) => a.iban || numberOf(s, a.own)
// The side of a booking that is not its own account: another own account or whoever the bank names.
export function otherSide(s, r) {
  const linked = ownerEvidence(s).ids.get(r.peer)
  return {
    account: linked && linked !== r.account ? linked : s.mirrors.get(r)?.account || '',
    // Without a name from the bank the purpose stands in its place.
    name: r.name === unnamed || r.name === r.note ? '' : r.name,
    iban: r.iban || numberOf(s, r.peer),
  }
}
// An account that was closed at the bank keeps its bookings, but its last balance is no money
// any more.
export const openAccounts = (s) => (s.accounts || []).filter((a) => !a.closed)
// What the banks have reserved.
export function pendingRows(s, today) {
  const rows = openAccounts(s)
    .flatMap((a) => a.pending || [])
    .map((r) => (today ? { ...r, ...cardDates(r, today) } : r))
  return withChoices(s, rows).sort((a, b) => a.date.localeCompare(b.date))
}
export function prepare(s) {
  s.accounts ??= [{ id: 'main', name: 'Girokonto', kind: 'Girokonto', balance: s.balance }]
  s.balance = openAccounts(s).reduce((v, a) => v + a.balance, 0)
  Object.setPrototypeOf(s.tags, null)
  for (const a of s.accounts)
    a.kind = ['Tagesgeld', 'Sparkonto'].includes(a.kind) ? 'Sparkonto' : 'Girokonto'
  s.labels ??= {}
  Object.setPrototypeOf(s.labels, null)
  s.plans ??= {}
  if (s.budgets) Object.setPrototypeOf(s.budgets, null)
  migrateLabels(s)
  mergeLabels(s)
  retireLabels(s)
  renameLabels(s)
  splitServiceRules(s)
  separateIncomeRules(s)
  splitCategories(s)
  alignCategories(s)
  separateDeposits(s)
  readPayees(s)
  const pos = new Map()
  for (const r of s.rows) {
    r.account ??= 'main'
    r.transfer = (r.cat || (!r.noTransfer && r.fileCat)) === special.transfer
    if (r.amount > 0 && !r.noTransfer) {
      if (!pos.has(r.amount)) pos.set(r.amount, [])
      pos.get(r.amount).push(r)
    }
  }
  const owner = ownerEvidence(s)
  // Imported bookings leave the number of their account to the account.
  const numbers = new Map(s.accounts.map((a) => [a.id, a.own]))
  const leadsTo = (r, p) => r.peer && r.peer === (p.own || numbers.get(p.account))
  const possible = [],
    pairs = [],
    mirrors = new Map()
  for (const r of s.rows) {
    if (r.amount >= 0 || r.noTransfer) continue
    for (const p of pos.get(-r.amount) || []) {
      if (p.account === r.account) continue
      const gap = Math.abs(Date.parse(p.date) - Date.parse(r.date)) / dayMs
      if (gap > 4) continue
      // For the bookings of a file this question is settled.
      if (!r.transfer && !p.transfer && !r.imported && !p.imported) possible.push({ r, p, gap })
      const linked = leadsTo(r, p) || leadsTo(p, r)
      const hint =
        (/\brevolut\b/i.test(r.name) &&
          /top[ -]?up/i.test(p.name) &&
          s.accounts.some((a) => a.id === p.account && /revolut/i.test(a.name))) ||
        /umbuchung|übertrag|eigenüberweisung|kreditkartenabrechnung|kartenabrechnung|visa abrechnung|internal transfer/i.test(
          [r.name, r.note, p.name, p.note].join(' '),
        )
      if (
        linked ||
        (owner.matches(r) && owner.matches(p)) ||
        hint ||
        r.transfer ||
        p.transfer ||
        (key(r) === key(p) && gap === 0)
      )
        pairs.push({
          r,
          p,
          score: (r.transfer && p.transfer ? 40 : linked ? 20 : hint ? 10 : 5) - gap,
        })
    }
  }
  for (const { r, p } of pairs.sort((a, b) => b.score - a.score)) {
    if (mirrors.has(p) || mirrors.has(r)) continue
    p.transfer = r.transfer = true
    mirrors.set(p, r).set(r, p)
    // Only selected transfer pairs supply aliases. Never infer ownership from a surname alone.
    const name = personKey(r.name)
    if (name && name === personKey(p.name)) owner.names.add(name)
    if (leadsTo(r, p) || leadsTo(p, r)) {
      for (const item of [r, p]) if (personKey(item.name)) owner.names.add(personKey(item.name))
    }
  }
  Object.defineProperty(s, 'ownerMatch', { configurable: true, value: owner.matches })
  // Derived references stay out of JSON and backups.
  Object.defineProperty(s, 'mirrors', { configurable: true, value: mirrors })
  Object.defineProperty(s, 'possible', {
    configurable: true,
    value: possible
      .filter(({ r, p }) => !mirrors.has(r) && !mirrors.has(p))
      .filter(plausiblePair(s, owner))
      .sort((a, b) => b.r.date.localeCompare(a.r.date) || a.gap - b.gap),
  })
  return s
}
// Ids from the bank are only unique within their account.
export const bookingKey = (r) => r.account + '/' + r.bankId
// Finds a booking again after an edit, also one from a file, which has no id.
export const rowKey = (r) =>
  JSON.stringify([r.account, r.bankId || [r.date, r.name, r.amount, r.note]])
// What was added to a booking. The bank knows nothing of it.
const additions = (r) => ({
  cat: r?.cat,
  fileCat: r?.fileCat,
  noTransfer: r?.noTransfer,
  noTraining: r?.noTraining,
  noRule: r?.noRule,
  memo: r?.memo,
  contractId: r?.contractId,
  ml: r?.ml,
})
// An account that an import created can be connected to its bank later. Then both are one, and
// everything that refers to the first one goes on with the second. Not every bank tells the number.
function adopt(s, a) {
  if (s.accounts.some((x) => x.id === a.id)) return
  const bookings = (id) => s.rows.filter((r) => r.account === id)
  const same = s.accounts.find(
    (x) =>
      x.imported && (x.own && a.own ? x.own === a.own : sharedBookings(bookings(x.id), a.rows)),
  )
  if (!same) return
  Object.assign(s, JSON.parse(JSON.stringify(s).replaceAll(same.id, a.id)))
  const account = s.accounts.find((x) => x.id === a.id)
  delete account.imported
  delete account.closed
}
// What the bank delivers takes the place of the same booking from a file, together with all that was
// added to it. Returns the imported bookings that stay.
function besideBank(imported, added) {
  const pairs = pairUp(added, imported)
  for (const [r, x] of pairs) Object.assign(r, additions(x))
  const replaced = new Set(pairs.values())
  return new Set(imported.filter((r) => !replaced.has(r)))
}
// Bookings have a date but no time. Known ones keep their place and new ones go first, so the
// latest arrivals stand at the top of their day.
export function applyBank(s, accounts) {
  for (const a of accounts) {
    adopt(s, a)
    const old = s.accounts.find((x) => x.id === a.id)
    if (old?.updated === a.updated && old) continue
    const present = s.rows.filter((r) => r.account === a.id)
    const prior = new Map(present.map((r) => [r.bankId, r]))
    const { rows, ...meta } = a
    // The name it had or was given while it was excluded.
    const given = s.accountNames?.[a.id]
    if (old) Object.assign(old, meta, { name: given || old.name, kind: old.kind })
    else s.accounts.push({ ...meta, name: given || meta.name })
    delete s.accountNames?.[a.id]
    const current = new Map()
    for (const r of rows)
      current.set(r.bankId, { ...r, account: a.id, ...additions(prior.get(r.bankId)) })
    const added = [...current.values()].filter((r) => !prior.has(r.bankId))
    const imported = besideBank(
      present.filter((r) => r.imported),
      added,
    )
    const kept = s.rows
      .map((r) => (r.account !== a.id || imported.has(r) ? r : current.get(r.bankId)))
      .filter(Boolean)
    settleChoices(s, added)
    s.rows = [...added, ...kept]
  }
  s.rows.sort((x, y) => y.date.localeCompare(x.date))
  return prepare(s)
}
// For bookings that a sync brought while the user chose a category for what had been reserved.
export function settleSince(s, before) {
  const known = new Set(before?.rows.map(rowKey))
  settleChoices(
    s,
    s.rows.filter((r) => !known.has(rowKey(r))),
  )
}
export function projected(s, id = '') {
  if (!id) return s
  const account = openAccounts(s).find((a) => a.id === id)
  if (!account) return s
  return {
    ...s,
    accounts: [account],
    home: homeCountry(s),
    ownerMatch: s.ownerMatch,
    balance: account.balance,
    rows: s.rows.filter((r) => r.account === id),
  }
}
