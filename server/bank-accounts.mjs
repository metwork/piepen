// The accounts of the bank connections: how Piepen recognizes them, what the bank says about them
// and what was fetched for them last.
import { createHash } from 'node:crypto'

export const digest = (v) => createHash('sha256').update(v).digest('hex')
const compactIban = (v) => v.replaceAll(' ', '').toUpperCase()
// Own accounts are recognized by the hash of their number.
export const ibanHash = (v) => (v ? digest(compactIban(v)) : undefined)
// Some banks mask a number. Only a complete one is worth keeping.
export const readableIban = (v) => v && /^[A-Z]{2}\d{2}[A-Z\d]{11,30}$/.exec(compactIban(v))?.[0]
// The end of a number is enough to recognize it. Of a card Piepen keeps no more than that.
const ending = (v) => v && /[A-Z\d]{4}$/.exec(compactIban(v))?.[0]
// What a bank says about an account itself. Hardly any bank fills in everything. The empty text
// stands for an account without a readable IBAN, so nobody asks for it again.
export const details = (a) => {
  const known = {
    type: a.cash_account_type,
    label: a.details,
    product: a.product,
    holder: a.name,
    iban: ending(a.account_id?.iban),
    number: ending(a.account_id?.other?.identification),
  }
  return {
    about: Object.fromEntries(Object.entries(known).filter(([, v]) => v)),
    iban: readableIban(a.account_id?.iban) || '',
  }
}
// An account of a new consent, as its connection stores it.
export function newAccount(a, bank) {
  const own = ibanHash(a.account_id?.iban)
  const id = digest(
    [bank.country, bank.name, a.identification_hash || own || a.uid, a.currency].join('|'),
  )
  return {
    id,
    uid: a.uid,
    own,
    name:
      (a.name || a.product || bank.name) +
      ' · ' +
      (a.account_id?.iban?.slice(-4) || id.slice(0, 4)),
    kind: a.cash_account_type === 'SVGS' ? 'Sparkonto' : 'Girokonto',
    country: bank.country,
    ...details(a),
  }
}

export function storedAccounts(store) {
  const { data } = store
  const enabled = (a) => !store.isExcluded?.(a.id) && !store.isClosed?.(a.id)
  const cached = (a) => data.accounts.find((x) => x.id === a.id)
  return {
    enabled,
    // An account can be removed, disconnected or reconnected while its bank answers.
    current: (link, a) => data.links.includes(link) && link.accounts.includes(a) && enabled(a),
    cached,
    // After reconnecting, the bank cache can be empty while older imports still exist in SQLite.
    previous: (a) => cached(a) || store.previousAccount?.(a.id) || { rows: [] },
    keep(fresh) {
      const i = data.accounts.findIndex((x) => x.id === fresh.id)
      if (i < 0) data.accounts.push(fresh)
      else data.accounts[i] = fresh
    },
  }
}
