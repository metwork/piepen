// Collects icons from the websites of banks or merchants and stores them as PNG files in web/banks/ or
// web/shops/. Run it by hand and review the result before committing: websites change.
// Usage: node scripts/icons.mjs banks|shops [--all | slug ...]
// Without more it only looks for the icons that are missing.
import { mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { banks } from '../web/bank-list.mjs'
import { providers } from '../web/payment-providers.mjs'
import { shopSlug } from '../shared/merchants.mjs'
import { iconImage } from './icon-image.mjs'
import { shopSites } from './shop-sites.mjs'

const targets = {
  banks: { list: banks, folder: 'banks', module: 'bank-files', name: 'bankFiles', noun: 'banks' },
  shops: {
    list: [
      ...Object.entries(shopSites).map(([name, site]) => ({
        slug: shopSlug(name),
        name,
        ...(typeof site === 'string' ? { site } : site),
      })),
      ...providers,
    ],
    folder: 'shops',
    module: 'shop-files',
    name: 'shopFiles',
    noun: 'merchants and payment services',
  },
}
const [group_, ...only] = process.argv.slice(2)
const target = targets[group_]
if (!target) {
  console.log('Usage: node scripts/icons.mjs banks|shops [--all | slug ...]')
  process.exit(1)
}
const record = new URL('../web/' + target.module + '.mjs', import.meta.url)
const files = { ...(await import(record.href))[target.name] }
const wanted = target.list.filter(({ slug }) =>
  only.length ? only.includes(slug) || only.includes('--all') : !Object.hasOwn(files, slug),
)
const folder = new URL('../web/' + target.folder + '/', import.meta.url)
const headers = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  Accept: 'text/html,*/*',
}
const get = (url, ms = 15000) =>
  fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(ms) })
const attribute = (tag, name) =>
  new RegExp('\\b' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i')
    .exec(tag)
    ?.slice(1)
    .find((x) => x != null)
    ?.replaceAll('&amp;', '&')

// All icons a start page declares, plus the usual fixed addresses.
async function candidates(site) {
  const res = await get('https://' + site + (site.includes('/') ? '' : '/'))
  const html = (await res.text()).slice(0, 1000000)
  const list = []
  list.status = res.status
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = (attribute(tag, 'rel') || '').toLowerCase()
    const href = attribute(tag, 'href')
    if (!href) continue
    if (/(^|\s)(apple-touch-icon(-precomposed)?|icon|shortcut icon)($|\s)/.test(rel))
      list.push({ url: new URL(href, res.url).href, touch: rel.includes('apple') })
    if (rel === 'manifest')
      try {
        const manifest = new URL(href, res.url)
        for (const i of (await (await get(manifest.href)).json()).icons || [])
          list.push({ url: new URL(i.src, manifest).href, touch: true })
      } catch {}
  }
  for (const path of ['/apple-touch-icon.png', '/favicon.svg', '/favicon.ico'])
    list.push({ url: new URL(path, res.url).href, touch: path.includes('apple') })
  return list
}

async function collect(entry) {
  const seen = new Set()
  const found = []
  let gap
  const listed = (entry.icons || []).map((url) => ({ url, touch: true }))
  // A site that refuses automated requests can still serve its listed icons.
  let failure
  const declared = await candidates(entry.site).catch((e) => {
    failure = e
    return []
  })
  // Google's favicon cache keeps icons of sites that refuse scripts or load their icons by
  // script. It returns the size it has, so small icons are still left out.
  const cache =
    'https://t1.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=256&url=' +
    encodeURIComponent('https://' + entry.site)
  for (const c of [...listed, ...declared, { url: cache, last: true }]) {
    if (c.last && found.length) break
    if (seen.has(c.url) || !c.url.startsWith('https:')) continue
    seen.add(c.url)
    try {
      const res = await get(c.url)
      if (!res.ok) continue
      const bytes = Buffer.from(await res.arrayBuffer())
      if (bytes.length > 2000000) continue
      const icon = await iconImage(bytes)
      // App icons are made for small squares, then vector graphics, then the largest image.
      const app = c.touch && icon.size > 100
      if (icon.png) found.push({ ...icon, rank: (app ? 2e4 : icon.drawn ? 1e4 : 0) + icon.size })
      else gap ??= icon.reason
    } catch {}
  }
  const best = found.sort((a, b) => b.rank - a.rank)[0]
  if (best) return best
  if (failure) throw failure
  // Explains a gap: a refusing site, a picture of no use, or none at all.
  throw Error(
    declared.status >= 400
      ? 'website refuses the request (HTTP ' + declared.status + ')'
      : gap || 'no icons found',
  )
}

mkdirSync(folder, { recursive: true })
// Several merchants can share a website. Each website is fetched once.
const bySite = new Map()
for (const entry of wanted) bySite.set(entry.site, [...(bySite.get(entry.site) || []), entry])
const queue = [...bySite.values()]
let added = 0
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let group; (group = queue.shift());) {
      const names = group.map((e) => e.name).join(', ')
      try {
        const icon = await collect(group[0])
        for (const entry of group) {
          writeFileSync(new URL(entry.slug + '.png', folder), icon.png)
          files[entry.slug] = icon.look
          added++
        }
        console.log('✓ ' + names)
      } catch (e) {
        const reason =
          e.cause || e.name === 'TimeoutError'
            ? 'website not reachable (' + (e.cause?.code || e.name) + ')'
            : e.message
        console.log('– ' + names + ': ' + reason)
      }
    }
  }),
)
for (const name of readdirSync(folder))
  if (!Object.hasOwn(files, name.replace(/\.png$/, ''))) unlinkSync(new URL(name, folder))
const sorted = Object.fromEntries(
  target.list.filter((e) => files[e.slug]).map((e) => [e.slug, files[e.slug]]),
)
writeFileSync(
  record,
  '// Generated by scripts/icons.mjs. "full" icons fill their tile.\nexport const ' +
    target.name +
    ' = ' +
    JSON.stringify(sorted, null, 1) +
    '\n',
)
console.log(
  added +
    ' new icons. ' +
    Object.keys(sorted).length +
    ' of ' +
    target.list.length +
    ' ' +
    target.noun +
    ' have an icon.',
)
