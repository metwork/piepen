// Collects icons from the websites of banks or merchants and stores them as 96 px PNG files
// in web/banks/ or web/shops/. Run it by hand and review the result before committing:
// websites change.
// Usage: node scripts/icons.mjs banks|shops [slug ...]
import { mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { banks } from '../web/bank-list.mjs'
import { providers } from '../web/payment-providers.mjs'
import { shopSlug } from '../shared/merchants.mjs'
import { shopSites } from './shop-sites.mjs'

const targets = {
  banks: { list: banks, folder: 'banks', module: 'bank-files', name: 'bankFiles', noun: 'Banken' },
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
    noun: 'Händlern und Zahlungsdiensten',
  },
}
const [group_, ...only] = process.argv.slice(2)
const target = targets[group_]
if (!target) {
  console.log('Aufruf: node scripts/icons.mjs banks|shops [Kürzel ...]')
  process.exit(1)
}
const size = 96
// Classic app icons have 57 px. Smaller images look blurred at the size the app shows.
const minimum = 57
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

function kind(b) {
  if (b[0] === 0x89 && b[1] === 0x50) return 'png'
  if (b[0] === 0 && b[1] === 0 && b[2] === 1) return 'ico'
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpg'
  if (b.subarray(0, 4).toString() === 'RIFF') return 'webp'
  if (/<svg[\s>]/i.test(b.subarray(0, 4000).toString())) return 'svg'
  return null
}
// The largest PNG image inside an ICO file. Older bitmap entries are too small to matter.
function fromIco(b) {
  let best = null
  for (let i = 0; i < b.readUInt16LE(4); i++) {
    const length = b.readUInt32LE(6 + i * 16 + 8),
      offset = b.readUInt32LE(6 + i * 16 + 12)
    const entry = b.subarray(offset, offset + length)
    if (kind(entry) === 'png' && (!best || entry.length > best.length)) best = entry
  }
  return best
}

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

async function render(bytes) {
  const type = kind(bytes)
  const source = type === 'ico' ? fromIco(bytes) : bytes
  if (!type || !source) return null
  const image = sharp(source, { density: 300 })
  const meta = await image.metadata()
  if (type !== 'svg' && Math.min(meta.width, meta.height) < minimum)
    return { small: Math.min(meta.width, meta.height) }
  const png = await image
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9, palette: true })
    .toBuffer()
  // Square icons, also with rounded corners, fill the tile. Others get a white tile with
  // padding. Points near the corners tell a rounded square from a circle.
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const opaque = ([x, y]) => data[(y * info.width + x) * info.channels + 3] > 200
  const near = 12,
    far = size - 1 - near,
    edge = 2,
    middle = size / 2
  const full = [
    [middle, edge],
    [middle, size - 1 - edge],
    [edge, middle],
    [size - 1 - edge, middle],
    [near, near],
    [far, near],
    [near, far],
    [far, far],
  ].every(opaque)
  return { png, full, type, width: meta.width }
}

async function collect(entry) {
  const seen = new Set()
  const found = []
  let small = 0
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
    'https://t1.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=128&url=' +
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
      const icon = await render(bytes)
      if (icon?.small) {
        small = Math.max(small, icon.small)
        continue
      }
      // App icons are made for small squares, then vector graphics, then the largest image.
      if (icon)
        found.push({
          ...icon,
          rank: (c.touch ? 2e4 : 0) + (icon.type === 'svg' ? 1e4 : icon.width),
        })
    } catch {}
  }
  const best = found.sort((a, b) => b.rank - a.rank)[0]
  if (best) return best
  if (failure) throw failure
  // Explains a gap: a refusing site, only small images, or none at all.
  const reason = Error(
    declared.status >= 400
      ? 'Webseite verweigert den Abruf (HTTP ' + declared.status + ')'
      : small
        ? 'nur kleine Icons bis ' + small + ' px'
        : 'keine Icons gefunden',
  )
  reason.gap = true
  throw reason
}

mkdirSync(folder, { recursive: true })
// Several merchants can share a website. Each website is fetched once.
const bySite = new Map()
for (const entry of target.list.filter((e) => !only.length || only.includes(e.slug)))
  bySite.set(entry.site, [...(bySite.get(entry.site) || []), entry])
const queue = [...bySite.values()]
const results = {}
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let group; (group = queue.shift());) {
      const names = group.map((e) => e.name).join(', ')
      try {
        const icon = await collect(group[0])
        {
          for (const entry of group) {
            writeFileSync(new URL(entry.slug + '.png', folder), icon.png)
            results[entry.slug] = icon.full ? 'full' : 'padded'
          }
          console.log('✓ ' + names)
        }
      } catch (e) {
        const reason = e.gap
          ? e.message
          : 'Webseite nicht erreichbar (' + (e.cause?.code || e.name) + ')'
        console.log('– ' + names + ': ' + reason)
      }
    }
  }),
)
// A partial run keeps the other entries as they are.
const path = new URL('../web/' + target.module + '.mjs', import.meta.url)
let files = results
if (only.length) {
  const old = await import(path.href + '?' + Date.now()).catch(() => ({}))
  files = { ...old[target.name] }
  for (const slug of only) delete files[slug]
  Object.assign(files, results)
}
for (const name of readdirSync(folder))
  if (!Object.hasOwn(files, name.replace(/\.png$/, ''))) unlinkSync(new URL(name, folder))
const sorted = Object.fromEntries(
  target.list.filter((e) => files[e.slug]).map((e) => [e.slug, files[e.slug]]),
)
writeFileSync(
  path,
  '// Generated by scripts/icons.mjs. "full" icons fill their tile.\nexport const ' +
    target.name +
    ' = ' +
    JSON.stringify(sorted, null, 1) +
    '\n',
)
console.log(
  Object.keys(sorted).length +
    ' von ' +
    target.list.length +
    ' ' +
    target.noun +
    ' haben ein Icon.',
)
