// Connects banks: a person gives a consent on the pages of the bank, which ends after a while or
// when somebody disconnects the bank.
import { randomUUID } from 'node:crypto'
import { newAccount } from './bank-accounts.mjs'
import { RequestError } from './errors.mjs'
import { logError } from './log.mjs'

// "redirect" is the address to which the bank sends the person back.
export function bankConsents(api, store, redirect, getLanguage) {
  const { data } = store
  let banks = []
  // Consents in progress. The store keeps them, so a bank redirect still works after a restart.
  const requests = store.consents || {
    list: [],
    read: () => requests.list,
    write: (l) => (requests.list = l),
  }
  const openRequests = () => requests.read().filter((p) => p.exp >= Date.now())

  async function loadBanks(country) {
    if (typeof country !== 'string' || !/^[A-Z]{2}$/.test(country))
      throw new RequestError('Unknown country.', 400)
    const { aspsps } = await api('/aspsps?country=' + country + '&service=AIS&psu_type=personal')
    banks = [...banks.filter((b) => b.country !== country), ...aspsps]
    return aspsps
  }
  // Opens a consent at the bank. The person continues on the returned page.
  async function start(name, country) {
    const find = () => banks.find((x) => x.name === name && x.country === country)
    // After a restart the list is empty, so it is loaded again before giving up.
    if (!find()) await loadBanks(country)
    const b = find()
    if (!b) throw new RequestError('This bank is no longer available. Please reload the list.', 400)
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
      language: getLanguage(),
    })
    if (new URL(res.url).protocol !== 'https:') throw Error('Bank page not on HTTPS')
    requests.write([
      ...openRequests(),
      { state, nonce, name, country, until, exp: Date.now() + 900000 },
    ])
    return { url: res.url, nonce }
  }
  async function revoke(session) {
    try {
      await api('/sessions/' + encodeURIComponent(session), null, 'DELETE')
    } catch (e) {
      if (!['Enable Banking HTTP 404', 'Enable Banking HTTP 410'].includes(e.message)) throw e
    }
  }
  function connection(id) {
    const link = data.links.find((l) => l.id === id)
    if (!link) throw new RequestError('This bank connection no longer exists.', 404)
    return link
  }
  return {
    async list(country) {
      return (await loadBanks(country)).map((b) => b.name).sort()
    },
    start,
    // A new consent for the same accounts. finish() moves them over and ends the old one.
    async renew(id) {
      const { name, country } = connection(id)
      // Older connections did not store their country.
      return start(name, country || 'DE')
    },
    // Neither this nor disconnecting waits for a running sync, which can take minutes when a
    // bank does not answer. The sync drops what no longer belongs to the connection.
    async finish(state, nonce, code) {
      const p = openRequests().find((x) => x.state === state)
      if (!p || nonce !== p.nonce || !code) throw Error('Unknown or expired consent request')
      requests.write(openRequests().filter((x) => x.state !== state))
      const res = await api('/sessions', { code })
      const accounts = res.accounts
        .filter((a) => a.uid && (!a.currency || a.currency === 'EUR'))
        .map((a) => newAccount(a, p))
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
        country: p.country,
        accounts,
        until: res.access?.valid_until || p.until,
        skipped: res.accounts.length - accounts.length,
      })
      await store.save()
      // The new connection is already stored. A failed cleanup only leaves the old consent to expire.
      await Promise.all(
        replaced.map((l) =>
          revoke(l.session).catch((e) =>
            logError('Old bank consent could not be revoked', e, 'warn'),
          ),
        ),
      )
    },
    async disconnect(id) {
      const link = connection(id)
      await revoke(link.session)
      data.links = data.links.filter((l) => l !== link)
      data.accounts = data.accounts.filter((a) => !link.accounts.some((x) => x.id === a.id))
      await store.save()
    },
  }
}
