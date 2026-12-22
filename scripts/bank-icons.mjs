// Collects bank icons from the banks' own websites and stores them as 96 px PNG files in
// web/banks/. Run it by hand and review the result before committing: websites change.
// Usage: node scripts/bank-icons.mjs [slug ...]
import { mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { banks } from '../web/bank-list.mjs'

const size = 96
const minimum = 96
const folder = new URL('../web/banks/', import.meta.url)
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
  if (type !== 'svg' && Math.min(meta.width, meta.height) < minimum) return null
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

async function collect(bank) {
  const seen = new Set()
  const found = []
  const listed = (bank.icons || []).map((url) => ({ url, touch: true }))
  // A site that refuses automated requests can still serve its listed icons.
  const declared = await candidates(bank.site).catch((e) => {
    if (!listed.length) throw e
    return []
  })
  for (const c of [...listed, ...declared]) {
    if (seen.has(c.url) || !c.url.startsWith('https:')) continue
    seen.add(c.url)
    try {
      const res = await get(c.url)
      if (!res.ok) continue
      const bytes = Buffer.from(await res.arrayBuffer())
      if (bytes.length > 2000000) continue
      const icon = await render(bytes)
      // App icons are made for small squares, then vector graphics, then the largest image.
      if (icon)
        found.push({
          ...icon,
          rank: (c.touch ? 2e4 : 0) + (icon.type === 'svg' ? 1e4 : icon.width),
        })
    } catch {}
  }
  return found.sort((a, b) => b.rank - a.rank)[0]
}

const only = process.argv.slice(2)
mkdirSync(folder, { recursive: true })
const results = {}
const queue = banks.filter((b) => !only.length || only.includes(b.slug))
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let bank; (bank = queue.shift());) {
      try {
        const icon = await collect(bank)
        if (icon) {
          writeFileSync(new URL(bank.slug + '.png', folder), icon.png)
          results[bank.slug] = icon.full ? 'full' : 'padded'
          console.log('✓ ' + bank.name)
        } else console.log('– ' + bank.name + ': kein ausreichend großes Icon gefunden')
      } catch (e) {
        console.log(
          '– ' + bank.name + ': Webseite nicht erreichbar (' + (e.cause?.code || e.name) + ')',
        )
      }
    }
  }),
)
// A partial run keeps the other banks as they are.
let files = results
if (only.length) {
  const { bankFiles } = await import('../web/bank-files.mjs?' + Date.now()).catch(() => ({
    bankFiles: {},
  }))
  files = { ...bankFiles }
  for (const slug of only) delete files[slug]
  Object.assign(files, results)
}
for (const name of readdirSync(folder))
  if (!Object.hasOwn(files, name.replace(/\.png$/, ''))) unlinkSync(new URL(name, folder))
const sorted = Object.fromEntries(
  banks.filter((b) => files[b.slug]).map((b) => [b.slug, files[b.slug]]),
)
writeFileSync(
  new URL('../web/bank-files.mjs', import.meta.url),
  '// Generated by scripts/bank-icons.mjs. "full" icons fill their tile.\nexport const bankFiles = ' +
    JSON.stringify(sorted, null, 1) +
    '\n',
)
console.log(Object.keys(sorted).length + ' von ' + banks.length + ' Banken haben ein Icon.')
