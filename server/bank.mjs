import {
  sign,
  createHash,
  randomUUID,
  randomBytes,
  createCipheriv,
  createDecipheriv,
} from 'node:crypto'
import { readFile, writeFile, rename } from 'node:fs/promises'
import { historyRanges, month, day, iso, cents } from '../shared/engine.mjs'

const digest = (v) => createHash('sha256').update(v).digest('hex')
const pack = (v) => Buffer.from(JSON.stringify(v)).toString('base64url')
const iban = (v) => (v ? digest(v.replaceAll(' ', '').toUpperCase()) : undefined)
export function client(appId, key, transport = fetch) {
  return async (path, body, method = body ? 'POST' : 'GET') => {
    const iat = Math.floor(Date.now() / 1000)
    const data =
      pack({ typ: 'JWT', alg: 'RS256', kid: appId }) +
      '.' +
      pack({ iss: 'enablebanking.com', aud: 'api.enablebanking.com', iat, exp: iat + 300 })
    const jwt = data + '.' + sign('RSA-SHA256', Buffer.from(data), key).toString('base64url')
    const res = await transport('https://api.enablebanking.com' + path, {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      headers: { Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!res.ok) throw Error('Enable Banking HTTP ' + res.status)
    return res.status === 204 ? {} : res.json()
  }
}
export async function vault(file, secret) {
  const key = Buffer.from(secret, 'hex')
  if (key.length !== 32) throw Error('FM_KEY muss 64 Hexzeichen enthalten.')
  let data = { links: [], accounts: [] }
  try {
    const raw = await readFile(file)
    const dec = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12))
    dec.setAuthTag(raw.subarray(12, 28))
    data = JSON.parse(Buffer.concat([dec.update(raw.subarray(28)), dec.final()]))
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
  return {
    data,
    async save() {
      const iv = randomBytes(12),
        enc = createCipheriv('aes-256-gcm', key, iv)
      const bytes = Buffer.concat([enc.update(JSON.stringify(data)), enc.final()])
      await writeFile(file + '.tmp', Buffer.concat([iv, enc.getAuthTag(), bytes]), { mode: 0o600 })
      await rename(file + '.tmp', file)
    },
  }
}
function euro(v) {
  if (v?.currency !== 'EUR') throw Error('Keine EUR-Daten')
  return cents(v.amount)
}
export function historyStart(today, range) {
  if (typeof range !== 'string' || !Object.hasOwn(historyRanges, range))
    throw Error('Ungültiger Zeitraum')
  const n = parseInt(range, 10)
  return range.endsWith('y') ? month(today, -12 * n) : day(today, -n)
}
const fingerprint = (r) => digest(JSON.stringify([r.date, r.amount, r.name, r.note]))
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
export async function download(api, a, old, today, range = '1y', historical = false) {
  const from =
    old?.updated && !historical
      ? day((old.syncThrough || old.updated).slice(0, 10), -14)
      : historyStart(today, range)
  const url = '/accounts/' + encodeURIComponent(a.uid)
  const { balances } = await api(url + '/balances')
  const bal = ['ITBD', 'CLBD', 'XPCD', 'ITAV', 'CLAV']
    .map((k) => balances.find((b) => b.balance_type === k))
    .find(Boolean)
  if (!bal) throw Error('Kein gebuchter Saldo')
  const balance = euro(bal.balance_amount)
  // A short manual request must not create a gap after a long offline period.
  const prior = (old?.syncThrough || old?.updated)?.slice(0, 10)
  const syncThrough = historical && prior && prior < from ? prior : today
  const rows = new Map((old?.rows || []).map((r) => [r.bankId, r]))
  const transactions = [],
    reservations = [],
    seen = new Set()
  let cursor
  do {
    // An upper date bound can exclude authorizations with a future value date.
    const q = new URLSearchParams({ date_from: from })
    if (historical) {
      q.set('date_to', today)
      q.set('transaction_status', 'BOOK')
    }
    if (cursor) q.set('continuation_key', cursor)
    const page = await api(url + '/transactions?' + q)
    transactions.push(...page.transactions.filter((t) => !t.status || t.status === 'BOOK'))
    if (!historical)
      reservations.push(...page.transactions.filter((t) => ['PDNG', 'HOLD'].includes(t.status)))
    cursor = page.continuation_key
    if (cursor && seen.has(cursor)) throw Error('Wiederholte Seite')
    seen.add(cursor)
  } while (cursor)
  const nextId = bankIds(old?.rows || [], transactions)
  const normalize = (t, pending = false) => {
    const date = t.booking_date || t.value_date || t.transaction_date || (pending ? today : null)
    if (
      !date ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !['CRDT', 'DBIT'].includes(t.credit_debit_indicator)
    )
      throw Error('Unvollständige Buchung')
    const debit = t.credit_debit_indicator === 'DBIT'
    const amount = Math.abs(euro(t.transaction_amount)) * (debit ? -1 : 1)
    const note = [t.remittance_information || ''].flat().join(' ').trim()
    const name = (debit ? t.creditor : t.debtor)?.name?.trim() || note || 'Bankbuchung'
    const peer = iban((debit ? t.creditor_account : t.debtor_account)?.iban)
    const bankId = pending
      ? t.entry_reference
        ? digest(String(t.entry_reference))
        : undefined
      : nextId(t, { date, amount, name, note })
    const mcc = String(
      t.merchant_category_code ??
        t.mcc ??
        t.card_transaction?.merchant_category_code ??
        rows.get(bankId)?.mcc ??
        '',
    )
    return {
      bankId,
      date,
      amount,
      name,
      note,
      peer,
      own: a.own,
      ...(/^\d{4}$/.test(mcc) ? { mcc } : {}),
    }
  }
  for (const t of transactions) {
    const row = normalize(t)
    rows.set(row.bankId, row)
  }
  // Replace only after a complete fetch. Unreferenced identical holds may be distinct purchases.
  const pending = [],
    references = new Set()
  let skipped = 0
  if (historical)
    pending.push(...(old?.pending || []).filter((r) => !r.bankId || !rows.has(r.bankId)))
  for (const t of reservations) {
    let row
    try {
      row = normalize(t, true)
    } catch {
      skipped++
      continue
    }
    if (row.bankId && (rows.has(row.bankId) || references.has(row.bankId))) continue
    references.add(row.bankId)
    pending.push({ ...row, account: a.id, pending: true, status: t.status })
  }
  const updated = new Date().toISOString()
  const pendingReport = historical
    ? old?.pendingReport
    : {
        checked: updated,
        lastSeen: reservations.length ? updated : old?.pendingReport?.lastSeen,
        PDNG: reservations.filter((t) => t.status === 'PDNG').length,
        HOLD: reservations.filter((t) => t.status === 'HOLD').length,
        skipped,
      }
  return {
    id: a.id,
    own: a.own,
    pending,
    pendingReport,
    name: a.name,
    kind: a.kind,
    bank: true,
    syncThrough,
    balance,
    balanceType: bal.balance_type,
    rows: [...rows.values()],
    updated,
  }
}
export function banking(api, store, redirect, getRange = () => '1y') {
  const { data } = store
  let busy = false,
    running = null,
    banks = []
  const pending = new Map()
  // After reconnecting, the bank cache can be empty while older imports still exist in SQLite.
  const previous = (a, i) => data.accounts[i] || { rows: store.previousRows?.(a.id) || [] }
  async function exclusive(fn, wait = false) {
    while (wait && busy) await running.catch(() => {})
    if (busy) throw Error('Beschäftigt')
    busy = true
    running = (async () => {
      try {
        return await fn()
      } finally {
        busy = false
      }
    })()
    return running
  }
  async function revoke(session) {
    try {
      await api('/sessions/' + encodeURIComponent(session), null, 'DELETE')
    } catch (e) {
      if (!['Enable Banking HTTP 404', 'Enable Banking HTTP 410'].includes(e.message)) throw e
    }
  }
  const enabled = (a) => !store.isExcluded?.(a.id)
  async function refresh(force) {
    let successful = 0,
      total = 0
    const range = getRange()
    for (const link of data.links) {
      if (!force && Date.now() - link.attempt < 8 * 3600000) continue
      link.attempt = Date.now()
      link.error = ''
      const accounts = link.accounts.filter(enabled)
      total += accounts.length
      if (accounts.length && Date.parse(link.until) <= Date.now())
        link.error = 'Zustimmung abgelaufen. Bitte erneut verbinden.'
      else
        for (const a of accounts) {
          if (!enabled(a)) {
            total--
            continue
          }
          const i = data.accounts.findIndex((x) => x.id === a.id)
          try {
            const fresh = await download(api, a, previous(a, i), iso(new Date()), range)
            if (!enabled(a)) {
              total--
              continue
            }
            successful++
            if (i < 0) data.accounts.push(fresh)
            else data.accounts[i] = fresh
          } catch (e) {
            link.error =
              (/^(Enable Banking HTTP \d+|Kein gebuchter Saldo|Keine EUR-Daten)$/.test(e.message)
                ? e.message
                : 'Abruf fehlgeschlagen') +
              ' · ' +
              a.name
          }
        }
      await store.save()
    }
    return { successful, total }
  }
  return {
    sync: (force = false) => exclusive(() => refresh(force)),
    backfill: (id, range) =>
      exclusive(async () => {
        if (typeof range !== 'string' || !Object.hasOwn(historyRanges, range))
          throw Error('Ungültiger Zeitraum')
        const link = data.links.find((l) => l.accounts.some((a) => a.id === id))
        if (!link) throw Error('Konto nicht verbunden')
        if (!(Date.parse(link.until) > Date.now())) throw Error('Zustimmung abgelaufen')
        const a = link.accounts.find((a) => a.id === id)
        if (!enabled(a)) throw Error('Konto nicht verbunden')
        const i = data.accounts.findIndex((x) => x.id === id)
        const old = data.accounts[i]
        const baseline = previous(a, i)
        const fresh = await download(api, a, baseline, iso(new Date()), range, true)
        if (!enabled(a)) throw Error('Konto nicht verbunden')
        if (old) data.accounts[i] = fresh
        else data.accounts.push(fresh)
        try {
          await store.save()
        } catch (e) {
          if (old) data.accounts[i] = old
          else data.accounts.pop()
          throw e
        }
        const earliest = fresh.rows.reduce((d, r) => (!d || r.date < d ? r.date : d), null)
        return { added: fresh.rows.length - baseline.rows.length, earliest }
      }),
    snapshot: () => ({
      accounts: data.accounts,
      links: data.links.map(({ id, name, until, error, skipped, accounts }) => ({
        id,
        name,
        until,
        error,
        skipped,
        accounts: accounts.map(({ id, name }) => ({ id, name })),
      })),
      busy,
    }),
    async list(country) {
      if (!/^[A-Z]{2}$/.test(country)) throw Error()
      banks = (await api('/aspsps?country=' + country + '&service=AIS&psu_type=personal')).aspsps
      return banks.map((b) => b.name).sort()
    },
    async start(name, country) {
      const b = banks.find((x) => x.name === name && x.country === country)
      if (!b) throw Error()
      const state = randomUUID(),
        nonce = randomUUID()
      const until = new Date(
        Date.now() + 1000 * (b.maximum_consent_validity || 86400) * 0.98,
      ).toISOString()
      const res = await api('/auth', {
        aspsp: { name, country },
        state,
        redirect_url: redirect,
        access: { valid_until: until },
        psu_type: 'personal',
        language: 'de',
      })
      if (new URL(res.url).protocol !== 'https:') throw Error()
      for (const [key, p] of pending) if (p.exp < Date.now()) pending.delete(key)
      pending.set(state, { nonce, name, country, until, exp: Date.now() + 900000 })
      return { url: res.url, nonce }
    },
    // The bank redirect cannot be repeated without a new consent, so wait for a running sync.
    finish: (state, nonce, code) =>
      exclusive(async () => {
        const p = pending.get(state)
        if (!p || p.exp < Date.now() || nonce !== p.nonce || !code) throw Error()
        pending.delete(state)
        const res = await api('/sessions', { code })
        const accounts = res.accounts
          .filter((a) => a.uid && (!a.currency || a.currency === 'EUR'))
          .map((a) => {
            const own = iban(a.account_id?.iban)
            const id = digest(
              [p.country, p.name, a.identification_hash || own || a.uid, a.currency].join('|'),
            )
            const kind = a.cash_account_type === 'SVGS' ? 'Sparkonto' : 'Girokonto'
            return {
              id,
              uid: a.uid,
              own,
              name:
                (a.name || a.product || p.name) +
                ' · ' +
                (a.account_id?.iban?.slice(-4) || id.slice(0, 4)),
              kind,
            }
          })
        for (const link of data.links)
          link.accounts = link.accounts.filter((a) => !accounts.some((x) => x.id === a.id))
        const replaced = data.links.filter(
          (l) => !l.accounts.length && l.session && l.session !== res.session_id,
        )
        data.links = data.links.filter((l) => l.accounts.length)
        data.links.push({
          id: randomUUID(),
          session: res.session_id,
          name: p.name,
          accounts,
          until: res.access?.valid_until || p.until,
          skipped: res.accounts.length - accounts.length,
        })
        await store.save()
        // The new connection is already stored. A failed cleanup only leaves the old consent to expire.
        await Promise.all(
          replaced.map((l) =>
            revoke(l.session).catch(() =>
              console.warn('Alte Bankfreigabe konnte nicht beendet werden.'),
            ),
          ),
        )
      }, true),
    disconnect: (id) =>
      exclusive(async () => {
        const link = data.links.find((l) => l.id === id)
        if (!link) throw Error()
        await revoke(link.session)
        data.links = data.links.filter((l) => l !== link)
        data.accounts = data.accounts.filter((a) => !link.accounts.some((x) => x.id === a.id))
        await store.save()
      }),
  }
}
