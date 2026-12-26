// The files of the app. Everything in web/ and shared/ is public. They are read once at startup, so
// all of them belong together even while an update replaces them on the disk.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const folders = {
  '/': 'web/',
  '/ui/': 'web/ui/',
  '/styles/': 'web/styles/',
  '/banks/': 'web/banks/',
  '/shops/': 'web/shops/',
  '/shared/': 'shared/',
  '/shared/languages/': 'shared/languages/',
}
const types = {
  html: 'text/html',
  mjs: 'text/javascript',
  js: 'text/javascript',
  css: 'text/css',
  svg: 'image/svg+xml',
  png: 'image/png',
  webmanifest: 'application/manifest+json',
}
// Icons are many and rarely needed at once, so devices store them when they are first shown.
const onDemand = ['/banks/', '/shops/']
// Every answer has these headers.
export const security = new Map([
  ['Referrer-Policy', 'no-referrer'],
  ['X-Content-Type-Options', 'nosniff'],
  [
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  ],
])

// Maps each address to the content of its file. Nothing else can be requested.
export function readFiles() {
  const contents = new Map()
  for (const [prefix, name] of Object.entries(folders)) {
    const folder = new URL('../' + name, import.meta.url)
    for (const entry of readdirSync(folder, { withFileTypes: true }))
      if (entry.isFile())
        contents.set(prefix + entry.name, readFileSync(new URL(entry.name, folder)))
  }
  return contents.set('/', contents.get('/index.html'))
}

const digest = (...parts) => {
  const hash = createHash('sha256')
  for (const part of parts) hash.update(part)
  return hash.digest('hex')
}
function fillIn(contents, path, line, text) {
  const source = contents.get(path).toString()
  if (!line.test(source)) throw Error(path + ' lacks the line to fill in')
  contents.set(path, Buffer.from(source.replace(line, () => text)))
}
// Prepares the files for sending. The page and its service worker learn the fingerprint of all
// files, so any changed file reaches the devices without a manual version bump. The headers count
// too, because devices store them with the files.
export function publish(contents, headers = security) {
  const rules = JSON.stringify([...headers])
  const sorted = [...contents].sort(([a], [b]) => a.localeCompare(b))
  const program = digest(rules, ...sorted.flat()).slice(0, 12)
  const ready = new Map(contents)
  fillIn(ready, '/shared/version.mjs', /(?<=^export const fingerprint = ).*$/m, `'${program}'`)
  const settings = {
    cache: 'piepen-' + program,
    files: sorted
      .map(([path]) => path)
      .filter((path) => path !== '/sw.js' && !onDemand.some((prefix) => path.startsWith(prefix)))
      .map((path) => '.' + path),
    onDemand,
  }
  fillIn(
    ready,
    '/sw.js',
    /(?<=^const \{ cache, files, onDemand \} = ).*$/m,
    JSON.stringify(settings),
  )
  const files = new Map()
  for (const [path, body] of ready)
    files.set(path, {
      body,
      type: types[path.split('.').pop()] || types.html,
      tag: digest(rules, body),
    })
  return { files, program }
}

export const acceptsGzip = (req) => /\bgzip\b/.test(req.headers['accept-encoding'])
// Browsers ask each time whether a file has changed. Only then it is sent again.
export function sendFile(file, req, res) {
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('ETag', 'W/"' + file.tag + '"')
  res.setHeader('Vary', 'Accept-Encoding')
  if (req.headers['if-none-match']?.includes(file.tag)) return res.writeHead(304).end()
  res.setHeader('Content-Type', file.type)
  // Pictures are packed already.
  if (file.type === types.png || !acceptsGzip(req)) return res.end(file.body)
  res.setHeader('Content-Encoding', 'gzip')
  res.end((file.packed ??= gzipSync(file.body)))
}
