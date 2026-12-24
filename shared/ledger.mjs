// Normalizes stored data and detects internal transfers between own accounts.
import { special } from './category-names.mjs'
import { dayMs } from './dates.mjs'
import { findShop } from './merchants.mjs'
import { isCardPayment } from './purchases.mjs'
import { key, unnamed } from './rows.mjs'
import {
  mergeLabels,
  migrateLabels,
  renameLabels,
  retireLabels,
  separateIncomeRules,
  splitServiceRules,
} from './migrations.mjs'

function personKey(name) {
  const words =
    String(name || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .match(/\p{L}+/gu) || []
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
// The side of a booking that is not its own account: another own account or whoever the bank names.
export function otherSide(s, r) {
  const linked = ownerEvidence(s).ids.get(r.peer)
  return {
    account: linked && linked !== r.account ? linked : s.mirrors.get(r)?.account || '',
    // Without a name from the bank the purpose stands in its place.
    name: r.name === unnamed || r.name === r.note ? '' : r.name,
    // Older bookings only have the hash. A newer one with the same hash knows the number.
    iban: r.iban || (r.peer && s.rows.find((x) => x.iban && x.peer === r.peer)?.iban) || '',
  }
}
// An account that was closed at the bank keeps its bookings, but its last balance is no money
// any more.
export const openAccounts = (s) => (s.accounts || []).filter((a) => !a.closed)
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
  const pos = new Map()
  for (const r of s.rows) {
    r.account ??= 'main'
    r.transfer = r.cat === special.transfer
    if (r.amount > 0 && !r.noTransfer) {
      if (!pos.has(r.amount)) pos.set(r.amount, [])
      pos.get(r.amount).push(r)
    }
  }
  const owner = ownerEvidence(s)
  const possible = [],
    pairs = [],
    mirrors = new Map()
  for (const r of s.rows) {
    if (r.amount >= 0 || r.noTransfer) continue
    for (const p of pos.get(-r.amount) || []) {
      if (p.account === r.account) continue
      const gap = Math.abs(Date.parse(p.date) - Date.parse(r.date)) / dayMs
      if (gap > 4) continue
      if (!r.transfer && !p.transfer) possible.push({ r, p, gap })
      const linked = (r.peer && r.peer === p.own) || (p.peer && p.peer === r.own)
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
    if ((r.peer && r.peer === p.own) || (p.peer && p.peer === r.own)) {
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
// Bookings have a date but no time. Known ones keep their place and new ones go first, so the
// latest arrivals stand at the top of their day.
export function applyBank(s, accounts) {
  for (const a of accounts) {
    const old = s.accounts.find((x) => x.id === a.id)
    if (old?.updated === a.updated && old) continue
    const prior = new Map(s.rows.filter((r) => r.account === a.id).map((r) => [r.bankId, r]))
    const { rows, ...meta } = a
    if (old) Object.assign(old, meta, { name: old.name, kind: old.kind })
    else {
      // The name it had or was given while it was excluded.
      s.accounts.push({ ...meta, name: s.accountNames?.[a.id] || meta.name })
      delete s.accountNames?.[a.id]
    }
    const current = new Map()
    for (const r of rows) {
      const prev = prior.get(r.bankId)
      current.set(r.bankId, {
        ...r,
        account: a.id,
        cat: prev?.cat,
        noTransfer: prev?.noTransfer,
        noTraining: prev?.noTraining,
        memo: prev?.memo,
        contractId: prev?.contractId,
        ml: prev?.ml,
      })
    }
    const kept = s.rows.map((r) => (r.account === a.id ? current.get(r.bankId) : r)).filter(Boolean)
    const added = [...current.values()].filter((r) => !prior.has(r.bankId))
    s.rows = [...added, ...kept]
  }
  s.rows.sort((x, y) => y.date.localeCompare(x.date))
  return prepare(s)
}
export function projected(s, id = '') {
  if (!id) return s
  const account = openAccounts(s).find((a) => a.id === id)
  if (!account) return s
  return {
    ...s,
    accounts: [account],
    ownerMatch: s.ownerMatch,
    balance: account.balance,
    rows: s.rows.filter((r) => r.account === id),
  }
}
