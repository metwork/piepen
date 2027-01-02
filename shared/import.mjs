// Adds older bookings from a file to those of the banks, and takes them back again. The bookings of
// an import carry its number. They have no id of a bank, so a sync leaves them alone.
import { bankOf } from './bank-codes.mjs'
import { special } from './category-names.mjs'
import { partnerKey, partnerName, payeeName, withGroupCache } from './contract-groups.mjs'
import { bookingContracts, removeAccount } from './contracts.mjs'
import { day, distance } from './dates.mjs'
import { paymentContracts } from './forecast.mjs'
import { t } from './language.mjs'
import { ownerEvidence, prepare, rowKey } from './ledger.mjs'
import { paidTo } from './payees.mjs'
import { serviceOf } from './payment-services.mjs'
import { cardDates } from './purchases.mjs'
import { key, unnamed, withoutNumber } from './rows.mjs'
import { daysOf, pairUp, sharedBookings } from './same-bookings.mjs'

const isIban = (text) => /^[A-Z]{2}\d{2}[A-Z\d]{11,30}$/.test(text)
async function sha256(text) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(bytes)].map((n) => n.toString(16).padStart(2, '0')).join('')
}
// The same hashes with which Piepen recognizes the own accounts.
async function hashes(ibans) {
  const list = [...new Set(ibans)].filter(isIban)
  return new Map(await Promise.all(list.map(async (iban) => [iban, await sha256(iban)])))
}

// Finds the accounts of the file in Piepen: by their number, by the id an import gave them, or by
// their bookings, because hardly any card has a number of its own.
function findAccounts(s, list) {
  const { ids } = ownerEvidence(s)
  const free = new Set(s.accounts.map((a) => a.id))
  const take = (a, id) => {
    if (free.delete(id)) a.id = id
  }
  for (const a of list) if (a.own) take(a, ids.get(a.own))
  for (const a of list) if (!a.id) take(a, a.newId)
  const rows = Map.groupBy(s.rows, (r) => r.account)
  const similar = list
    .filter((a) => !a.id)
    .flatMap((a) =>
      [...free].map((id) => ({ a, id, n: sharedBookings(a.rows, rows.get(id) || []) })),
    )
  for (const { a, id, n } of similar.sort((x, y) => y.n - x.n)) if (n && !a.id) take(a, id)
}

// How Piepen names the partners of the file, learned from the bookings that both know. Otherwise a
// partner would have two names, and a contract would end where the older bookings begin.
function partnerNames(s, pairs) {
  const both = [...pairs]
    .map(([r, x]) => ({ r, x, payee: payeeName(x, s) }))
    .sort((a, b) => b.r.date.localeCompare(a.r.date))
  const services = both.filter(({ x }) => serviceOf(x.name))
  const known = both.filter(({ x, payee }) => !serviceOf(payee) && x.name !== unnamed)
  const clues = [
    (r) => r.contract && 'contract ' + r.contract,
    (r) => 'name ' + key(r),
    (r) => isIban(r.iban) && 'iban ' + r.iban,
  ].map((clue) => {
    const of = (r) => clue(r) && clue(r) + Math.sign(r.amount)
    return { of, groups: Map.groupBy(known, ({ r }) => of(r)) }
  })
  // The latest booking of the same contract, name or number. The last two can stand for several
  // partners, such as the number of a payment service. Then they say nothing.
  function sameParty(r) {
    for (const [i, { of, groups }] of clues.entries()) {
      const list = (of(r) && groups.get(of(r))) || []
      const same = list.filter(({ payee }) => payee === list[0].payee)
      if (list.length && (!i || same.length * 4 >= list.length * 3)) return list[0]
    }
  }
  return (r) => {
    const service = serviceOf(r.name)
    const other = service && services.find(({ x }) => serviceOf(x.name) === service)
    if (other) return other.x.name
    const like = sameParty(r)
    if (!like) return r.name
    const partner = partnerName(like.x, s)
    const names = [r.name, withoutNumber(like.x.name), paidTo(like.x, s).name].filter(
      (name) => payeeName({ ...r, name }, s) === like.payee,
    )
    return names.find((name) => partnerName({ ...r, name }, s) === partner) || names[0] || r.name
  }
}

// Most accounts are only called by their kind in the file, so the bank tells them apart.
function accountName(title, number) {
  const bank = bankOf(number)
  const words = bank.split(/[ -]/).filter((word) => !/^bank$/i.test(word))
  const named = new RegExp('\\b(?:' + words.join('|') + ')', 'i').test(title)
  const kind = bank && /^(?:giro|bank)?konto$/i.test(title) ? '' : title
  const name = [named ? '' : bank, kind].filter(Boolean).join(' ') || t('Account')
  return name + (isIban(number) ? ' …' + number.slice(-4) : '')
}

const january = (year) => year + '-01-01'
// The file often begins with a single account and grows complete later. So it is cut at the start of
// a year: from the suggested one on it holds at least half as many bookings a month as lately.
function findStart(rows, fresh) {
  const { first, last } = daysOf(rows)
  const starts = [first]
  for (let year = +first.slice(0, 4) + 1; january(year) <= last; year++) starts.push(january(year))
  const between = (from, to) => rows.filter((r) => r.date >= from && r.date < to).length
  const usual = between(day(last, -364), day(last, 1)) / 365
  const full = (from, to) => between(from, to) / Math.max(30, distance(to, from)) >= usual / 2
  let at = starts.length - 1
  while (at > 0 && full(starts[at - 1], starts[at])) at--
  // Only what makes a difference is worth a choice.
  const added = (from) => fresh.filter((r) => r.date >= from).length
  const choices = starts.filter(
    (from, i) => added(from) > (starts[i + 1] ? added(starts[i + 1]) : 0),
  )
  const complete = starts[at]
  const before = new Set(rows.filter((r) => r.date < complete).map((r) => r.account))
  return {
    starts: choices,
    start: choices.find((from) => from >= complete) || choices[0],
    complete,
    before: before.size,
  }
}

// What the file would add. Accounts that Piepen has only grow into the past, so nothing counts
// twice. All others get what is missing.
export async function planImport(s, file, today) {
  const rows = file.filter((r) => r.date <= today && !r.foreign)
  const known = await hashes([...rows.map((r) => r.account), ...rows.map((r) => r.iban)])
  const accounts = await Promise.all(
    [...Map.groupBy(rows, (r) => r.account)].map(async ([number, list]) => {
      const own = known.get(number)
      const newId = 'import-' + (own || (await sha256(number))).slice(0, 16)
      return { number, own, newId, rows: list }
    }),
  )
  findAccounts(s, accounts)
  const pairs = new Map()
  for (const a of accounts) {
    const present = s.rows.filter((r) => a.id && r.account === a.id)
    const { first } = daysOf(present.filter((r) => r.bankId))
    const same = pairUp(a.rows, present)
    for (const pair of same) pairs.set(...pair)
    a.fresh = a.rows.filter((r) => !same.has(r) && (!first || r.date < first))
  }
  const nameOf = partnerNames(s, pairs)
  // The contract that each booking has in the file, also those that are in Piepen already.
  const contracts = new Map([...pairs].map(([r, x]) => [rowKey(x), r.contract]))
  const booking = (r, account) => {
    const iban = isIban(r.iban) && r.iban
    const peer = known.get(iban)
    const row = {
      account,
      date: r.date,
      amount: r.amount,
      name: nameOf(r),
      note: r.note,
      ...(iban && { iban }),
      ...(peer && { peer }),
      ...(r.cat && { fileCat: r.cat }),
      ...(r.memo && { memo: r.memo }),
    }
    contracts.set(rowKey(row), r.contract)
    return { ...row, ...cardDates({ ...row, transfer: r.cat === special.transfer }, today) }
  }
  const adding = accounts.filter((a) => a.fresh.length)
  const fresh = adding.flatMap((a) => a.fresh)
  return {
    known: pairs.size,
    foreign: file.filter((r) => r.foreign).length,
    contracts,
    ...(fresh.length && findStart(rows, fresh)),
    accounts: adding.map((a) => {
      const { title, balance } = a.rows[0]
      return {
        id: a.id || a.newId,
        exists: !!a.id,
        ending: isIban(a.number) ? a.number.slice(-4) : '',
        rows: a.fresh.map((r) => booking(r, a.id || a.newId)),
        // What a missing account starts with. The bank no longer fetches it, so it is closed.
        account: {
          id: a.newId,
          own: a.own,
          ...(isIban(a.number) && { iban: a.number }),
          name: accountName(title, a.number),
          kind: /tagesgeld|festgeld|spar(?!kasse|da)/i.test(title) ? 'Sparkonto' : 'Girokonto',
          balance: balance || 0,
          closed: true,
        },
      }
    }),
  }
}

// The file knows which payments are one contract, also after a change of the account, the partner or
// the amount. Those that were here before tell which one of Piepen that is, and the payments of this
// import go on with it, unless the user said that payments to their partner are none.
function continueContracts(s, id, contracts, today) {
  const find = () => withGroupCache(() => bookingContracts(s, today, paymentContracts(s, today)))
  const before = find()
  const sides = Map.groupBy(s.rows, (r) => {
    const number = contracts.get(rowKey(r))
    return number && number + '|' + Math.sign(r.amount)
  })
  for (const [side, rows] of sides) {
    const added = rows.filter((r) => r.imported === id)
    const found = [rows.filter((r) => r.imported !== id), added]
      .map((list) => new Set(list.flatMap((r) => before.get(r) || [])))
      .find((ids) => ids.size)
    // Of several contracts nothing tells which one goes on.
    if (!side || found?.size !== 1) continue
    const [contract] = found
    for (const r of added)
      if (before.get(r) !== contract && s.cycles[partnerKey(r, s)] !== 0) r.fileContract = contract
  }
  // Piepen must still recognize all contracts that it has found on its own.
  const after = find()
  const lost = new Set(
    [...before].filter(([r, x]) => !r.fileContract && after.get(r) !== x).map(([, x]) => x),
  )
  for (const r of s.rows)
    if (r.imported === id && (lost.has(r.fileContract) || lost.has(before.get(r))))
      delete r.fileContract
}

// Adds the bookings of the chosen accounts from a day on and returns the number of the import.
export function applyImport(s, { accounts, contracts }, from, today) {
  const id = String(1 + Math.max(0, ...(s.imports || []).map((x) => +x.id)))
  const added = []
  for (const { exists, account, rows } of accounts) {
    const list = rows.filter((r) => r.date >= from)
    if (list.length && !exists) s.accounts.push({ ...account, imported: id })
    added.push(...list.map((r) => ({ ...r, imported: id })))
  }
  s.rows = [...s.rows, ...added].sort((a, b) => b.date.localeCompare(a.date))
  s.imports = [...(s.imports || []), { id, date: today }]
  continueContracts(prepare(s), id, contracts, today)
  return id
}
// The bookings of an import that are still there, and the accounts that hold no others.
export const importedRows = (s, id) => s.rows.filter((r) => r.imported === id)
export function importedAccounts(s, id) {
  const others = new Set(s.rows.filter((r) => r.imported !== id).map((r) => r.account))
  return s.accounts.filter((a) => a.imported === id && !others.has(a.id))
}
// Takes an import back.
export function undoImport(s, id, today) {
  for (const a of importedAccounts(s, id)) removeAccount(s, a.id, today)
  s.rows = s.rows.filter((r) => r.imported !== id)
  s.imports = s.imports.filter((x) => x.id !== id)
  if (s.imports.length) return
  delete s.imports
  // A booking the bank delivered later kept what the file says about it.
  for (const r of s.rows) {
    delete r.fileCat
    delete r.fileContract
  }
}
