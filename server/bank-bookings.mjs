// Reads the balance and the bookings of an account and joins them with what is already stored.
import { cents, day, historyRanges, month, unnamed } from '../shared/engine.mjs'
import { cardDates } from '../shared/purchases.mjs'
import { digest, ibanHash, readableIban } from './bank-accounts.mjs'
import { settleCards } from './card-holds.mjs'

// A one-time import can ask for everything the bank offers. Enable Banking then searches
// for the longest period itself, possibly with several requests to the bank.
const longest = 'max'
export const validBackfill = (range) =>
  range === longest || (typeof range === 'string' && Object.hasOwn(historyRanges(), range))
export function historyStart(today, range) {
  if (typeof range !== 'string' || !Object.hasOwn(historyRanges(), range))
    throw Error('Invalid range')
  const n = parseInt(range, 10)
  return range.endsWith('y') ? month(today, -12 * n) : day(today, -n)
}
function euro(v) {
  if (v?.currency !== 'EUR') throw Error('Not in EUR')
  return cents(v.amount)
}

export async function readBalance(api, a) {
  const { balances } = await api('/accounts/' + encodeURIComponent(a.uid) + '/balances')
  const bal = ['ITBD', 'CLBD', 'XPCD', 'ITAV', 'CLAV']
    .map((k) => balances.find((b) => b.balance_type === k))
    .find(Boolean)
  if (!bal) throw Error('No booked balance')
  return {
    balance: euro(bal.balance_amount),
    balanceType: bal.balance_type,
    balanceAt: new Date().toISOString(),
  }
}

// Without a payee from the bank the name is the purpose or was read from it. It says nothing new then,
// and it can change with the next version of Piepen.
const given = (r) => (r.note?.includes(r.name) ? r.note : r.name)
const fingerprint = (r) => digest(JSON.stringify([r.date, r.amount, given(r), r.note]))
// Only entry_reference is stable. The bank may issue a new transaction_id on every request,
// so transactions without a reference are matched to stored rows by content.
function bankIds(stored, transactions) {
  const used = new Set(
    transactions.filter((t) => t.entry_reference).map((t) => digest(String(t.entry_reference))),
  )
  const known = new Map()
  for (const r of stored) {
    if (used.has(r.bankId)) continue
    const content = fingerprint(r)
    if (!known.has(content)) known.set(content, [])
    known.get(content).push(r.bankId)
  }
  return (t, row) => {
    if (t.entry_reference) return digest(String(t.entry_reference))
    const content = fingerprint(row)
    let id = known.get(content)?.shift()
    for (let i = 0; !id || used.has(id); i++) id = content + '-' + i
    used.add(id)
    return id
  }
}

// Reads every page of the account's transactions. Reservations only come with live requests.
async function fetchPages(api, a, { from, all, historical, today }) {
  const url = '/accounts/' + encodeURIComponent(a.uid) + '/transactions?'
  const transactions = [],
    reservations = [],
    seen = new Set()
  let cursor
  do {
    // An upper date bound can exclude authorizations with a future value date.
    const q = new URLSearchParams(all ? { strategy: 'longest' } : { date_from: from })
    if (historical) {
      // Enable Banking ignores date_to with the longest strategy.
      if (!all) q.set('date_to', today)
      q.set('transaction_status', 'BOOK')
    }
    if (cursor) q.set('continuation_key', cursor)
    const page = await api(url + q)
    transactions.push(...page.transactions.filter((t) => !t.status || t.status === 'BOOK'))
    if (!historical)
      reservations.push(...page.transactions.filter((t) => ['PDNG', 'HOLD'].includes(t.status)))
    cursor = page.continuation_key
    if (cursor && seen.has(cursor)) throw Error('Repeated page')
    seen.add(cursor)
  } while (cursor)
  return { transactions, reservations }
}

// A transaction of the bank as Piepen stores it. "rows" holds the bookings known so far.
function toRow(t, { rows, nextId, own, today }, pending = false) {
  const date = t.booking_date || t.value_date || t.transaction_date || (pending ? today : null)
  if (
    !date ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !['CRDT', 'DBIT'].includes(t.credit_debit_indicator)
  )
    throw Error('Incomplete transaction')
  const debit = t.credit_debit_indicator === 'DBIT'
  const amount = Math.abs(euro(t.transaction_amount)) * (debit ? -1 : 1)
  const note = [t.remittance_information || ''].flat().join(' ').trim()
  const other = debit ? t.creditor : t.debtor
  const name = other?.name?.trim() || note || unnamed
  const country = other?.postal_address?.country
  const party = (debit ? t.creditor_account : t.debtor_account)?.iban
  const bankId = pending
    ? t.entry_reference
      ? digest(String(t.entry_reference))
      : undefined
    : nextId(t, { date, amount, name, note })
  const oldRow = rows.get(bankId)
  const mcc = String(
    t.merchant_category_code ??
      t.mcc ??
      t.card_transaction?.merchant_category_code ??
      oldRow?.mcc ??
      '',
  )
  const row = {
    bankId,
    date,
    amount,
    name,
    note,
    peer: ibanHash(party),
    iban: readableIban(party) || oldRow?.iban,
    own,
    ...(/^\d{4}$/.test(mcc) ? { mcc } : {}),
    ...(/^[A-Z]{2}$/.test(country) ? { country } : {}),
  }
  if (pending && !t.booking_date && !t.value_date) row.noBookingEstimate = true
  const dates = cardDates({ ...row, pending }, today, t.transaction_date, !!t.card_transaction)
  if (oldRow?.purchaseDate) dates.purchaseDate = oldRow.purchaseDate
  else if (oldRow?.reservedOn && !dates.purchaseDate) dates.reservedOn = oldRow.reservedOn
  return { ...row, ...dates }
}

// The reservations of the account and how many of them could not be read. Those without a
// reference stay side by side even if they are the same, since they may be distinct purchases.
function readHolds(reservations, id, context) {
  const holds = [],
    references = new Set()
  let skipped = 0
  for (const t of reservations) {
    let row
    try {
      row = toRow(t, context, true)
    } catch {
      skipped++
      continue
    }
    if (row.bankId && references.has(row.bankId)) continue
    references.add(row.bankId)
    holds.push({ ...row, account: id, pending: true, status: t.status })
  }
  return { holds, skipped }
}

// Legacy snapshots used a single timestamp. Null means this part has never succeeded.
export function transactionStamp(old) {
  return old?.transactionsAt === undefined ? old?.updated : old.transactionsAt
}

// Without "historical" it continues where the last fetch ended. "shortDays" replaces the period for
// a bank that does not accept a longer one.
export async function readTransactions(
  api,
  a,
  old,
  { today, range = '1y', historical = false, shortDays = 0 },
) {
  const all = historical && range === longest
  const prior = (old?.syncThrough || transactionStamp(old))?.slice(0, 10)
  const from = all
    ? null
    : shortDays
      ? day(today, -shortDays)
      : prior && !historical
        ? day(prior, -14)
        : historyStart(today, range)
  // A short manual request must not create a gap after a long offline period.
  const syncThrough = historical && prior && from && prior < from ? prior : today
  const rows = new Map((old?.rows || []).map((r) => [r.bankId, { ...r }]))
  const { transactions, reservations } = await fetchPages(api, a, { from, all, historical, today })
  const context = { rows, nextId: bankIds(old?.rows || [], transactions), own: a.own, today }
  let delivered = null
  for (const t of transactions) {
    const row = toRow(t, context)
    rows.set(row.bankId, row)
    if (!delivered || row.date < delivered) delivered = row.date
  }
  // The stored reservations are only replaced after a complete live fetch.
  const { holds, skipped } = historical
    ? { holds: (old?.pending || []).map((r) => ({ ...r, ...cardDates(r, today) })) }
    : readHolds(reservations, a.id, context)
  const updated = new Date().toISOString()
  const count = (status) => reservations.filter((t) => t.status === status).length
  const pendingReport = historical
    ? old?.pendingReport
    : {
        checked: updated,
        lastSeen: reservations.length ? updated : old?.pendingReport?.lastSeen,
        PDNG: count('PDNG'),
        HOLD: count('HOLD'),
        skipped,
      }
  return {
    pending: settleCards(rows, old?.pending || [], holds, today),
    pendingReport,
    syncThrough,
    rows: [...rows.values()],
    transactionsAt: updated,
    // What the last one-time import asked for and how far back the bank actually went.
    history: historical ? { requested: from, delivered, checked: updated } : old?.history,
  }
}

// The account with what was fetched now. A part that failed keeps what is stored.
export function combine(a, old, balance, bookings) {
  // A monotonic revision also distinguishes consecutive updates within one millisecond.
  const updated = new Date(Math.max(Date.now(), (Date.parse(old?.updated) || 0) + 1)).toISOString()
  return {
    ...old,
    id: a.id,
    ...(a.own && { own: a.own }),
    ...(a.iban && { iban: a.iban }),
    ...(a.country && { country: a.country }),
    name: a.name,
    kind: a.kind,
    bank: true,
    updated,
    balance: old?.balance ?? 0,
    balanceAt: old?.balanceAt === undefined ? (old?.updated ?? null) : old.balanceAt,
    transactionsAt: transactionStamp(old) ?? null,
    partial: !balance ? 'balance' : !bookings ? 'transactions' : null,
    ...balance,
    ...bookings,
  }
}
