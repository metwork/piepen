import { logError } from './log.mjs'

const retryDelay = 3600000
const maxBytes = 200000
const imageTypes = ['image/webp', 'image/png', 'image/jpeg']
const cooperative = 'Volksbanken Raiffeisenbanken'
// Raise this when the choice of logo or crop changes, so stored logos are fetched again.
const format = 2

// Most logos are wide wordmarks. Some common German ones contain a symbol or letter that
// also works in a small square, so only that part is requested.
function source(bank) {
  if (bank.group?.name === cooperative && bank.group.logo)
    return [bank.group.logo, '-/crop/27%25x100%25/0%25,50%25/']
  if (/^ING\b/.test(bank.name)) return [bank.logo, '-/crop/36%25x100%25/100%25,50%25/']
  // The "S" of the Sparda-Bank banner. The next letter follows closely on the right.
  if (/^Sparda-Bank\b/.test(bank.name)) return [bank.logo, '-/crop/14%25x100%25/7%25,0%25/']
  return [bank.logo, '']
}
const keyOf = (link) => (link.country || '') + '|' + link.name

// Downloads each bank's logo once and keeps it, so browsers never contact Enable Banking.
export function bankLogos(api, db, transport = fetch) {
  const saved = db.read('bankLogos', {})
  const current = saved.format === format
  const stored = current ? saved.logos : saved
  // Logos from an older format stay visible until their replacement arrives.
  const stale = new Set(current ? [] : Object.keys(stored))
  const retry = new Map()
  let running = false

  async function download(bank) {
    const [logo, crop] = source(bank)
    const url = new URL(logo)
    if (url.origin !== 'https://enablebanking.com') throw Error('Unexpected logo address')
    const res = await transport(url.href.replace(/\/?$/, '/') + crop + '-/preview/160x160/', {
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
    })
    if (!res.ok) throw Error('Logo HTTP ' + res.status)
    const type = (res.headers.get('Content-Type') || '').split(';')[0]
    if (!imageTypes.includes(type)) throw Error('Unexpected logo type')
    const bytes = Buffer.from(await res.arrayBuffer())
    if (!bytes.length || bytes.length > maxBytes) throw Error('Unexpected logo size')
    return { type, data: bytes.toString('base64') }
  }

  return {
    has: (link) => Object.hasOwn(stored, keyOf(link)),
    get(link) {
      if (!Object.hasOwn(stored, keyOf(link))) return null
      const { type, data } = stored[keyOf(link)]
      return { type, bytes: Buffer.from(data, 'base64') }
    },
    async refresh(links) {
      if (running) return
      const missing = new Map(
        links
          .filter((l) => !Object.hasOwn(stored, keyOf(l)) || stale.has(keyOf(l)))
          .filter((l) => !(retry.get(keyOf(l)) > Date.now()))
          .map((l) => [keyOf(l), l]),
      )
      if (!missing.size) return
      running = true
      try {
        for (const key of missing.keys()) retry.set(key, Date.now() + retryDelay)
        const lists = new Map()
        for (const [key, link] of missing) {
          // Connections from older versions have no country. Search everywhere, Germany first.
          const country = link.country || ''
          try {
            if (!lists.has(country))
              lists.set(
                country,
                (
                  await api(
                    '/aspsps?' +
                      (country ? 'country=' + country + '&' : '') +
                      'service=AIS&psu_type=personal',
                  )
                ).aspsps,
              )
            const found = lists.get(country).filter((b) => b.name === link.name)
            const bank = found.find((b) => b.country === 'DE') || found[0]
            if (!bank) {
              stale.delete(key)
              continue
            }
            stored[key] = await download(bank)
            stale.delete(key)
            db.put('bankLogos', { format, logos: stored })
          } catch (e) {
            logError('Bank logo unavailable', e, 'warn')
          }
        }
      } finally {
        running = false
      }
    },
  }
}
