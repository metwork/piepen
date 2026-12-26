// Renews the version of the program and builds Piepen.html, the demo in a single file.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { build } from 'esbuild'
import { findShop, shopSlug } from '../shared/merchants.mjs'
import { brandLogos } from '../web/logos.mjs'
import { shopFiles } from '../web/shop-files.mjs'
import { embeddedLogos } from './logos.mjs'

const text = (f) => readFileSync(f, 'utf8').replaceAll('\r\n', '\n')
const read = (f) => text('web/' + f)
const image = (f) => 'data:image/png;base64,' + readFileSync('web/' + f).toString('base64')

// The version names the day of the last change to the program, with a number from the second one
// that day. The fingerprint tells whether a file has changed since, so the check on GitHub fails if
// the version was not renewed.
async function renewVersion() {
  const module = 'shared/version.mjs'
  const { version, fingerprint } = await import('../' + module)
  const files = ['server', 'shared', 'web'].flatMap((folder) =>
    readdirSync(folder, { recursive: true }).map((f) => folder + '/' + f.replaceAll('\\', '/')),
  )
  const hash = createHash('sha256')
  for (const f of ['package-lock.json', 'server.mjs', ...files.sort()]) {
    if (f === module || !/\.(css|html|js|json|mjs|png|webmanifest)$/.test(f)) continue
    hash.update(f).update(f.endsWith('.png') ? readFileSync(f) : text(f))
  }
  const current = hash.digest('hex').slice(0, 12)
  if (current === fingerprint) return
  const today = new Date().toLocaleDateString('sv').replaceAll('-', '.')
  const [day, n = 1] = version.split('-')
  const next = day === today ? day + '-' + (Number(n) + 1) : today
  writeFileSync(
    module,
    text(module)
      .replace("'" + version + "'", "'" + next + "'")
      .replace("'" + fingerprint + "'", "'" + current + "'"),
  )
}
await renewVersion()

// The merchants of the example data that have an icon. Without anything saved in the browser the
// app state holds the example data.
async function exampleIcons() {
  globalThis.localStorage = { getItem: () => null }
  const { app } = await import('../web/ui/state.mjs')
  const brands = app.data.rows.map((r) => findShop(r, app.data)?.brand).filter(Boolean)
  return [...new Set(brands.map(shopSlug))].filter((slug) => Object.hasOwn(shopFiles, slug)).sort()
}
// Replaces web/shop-icons.mjs. All other merchants get a drawn logo or their initials, so there are
// more of these than in web/logos.mjs.
const embeddedIcons = {
  name: 'embedded-icons',
  setup({ onLoad }) {
    onLoad({ filter: /[\\/]shop-icons\.mjs$/ }, async () => {
      const slugs = await exampleIcons()
      const table = (value) => JSON.stringify(Object.fromEntries(slugs.map((s) => [s, value(s)])))
      return {
        contents:
          'export const shopFiles = ' +
          table((slug) => shopFiles[slug]) +
          '\nconst images = ' +
          table((slug) => image('shops/' + slug + '.png')) +
          '\nexport const shopIcon = (slug) => images[slug]',
      }
    })
    onLoad({ filter: /[\\/]web[\\/]logos\.mjs$/ }, () => ({
      contents: 'export const brandLogos = ' + JSON.stringify({ ...embeddedLogos, ...brandLogos }),
    }))
  },
}
const { outputFiles } = await build({
  entryPoints: ['web/app.mjs'],
  bundle: true,
  format: 'esm',
  charset: 'utf8',
  write: false,
  plugins: [embeddedIcons],
})
// Stylesheets are inlined in the order index.html links them.
const styles = [...read('index.html').matchAll(/<link rel="stylesheet" href="([^"]+)">/g)]
  .map((m) => read(m[1]))
  .join('\n')
const html = read('index.html')
  .replace(/<link .*>/g, '')
  .replace('piepen-192.png', image('piepen-192.png'))
  .replace('</title>', () => '</title><style>' + styles + '</style>')
  .replace(
    /<script.*<\/script>/,
    () => '<script type="module">' + outputFiles[0].text + '</script>',
  )
writeFileSync('Piepen.html', html)
