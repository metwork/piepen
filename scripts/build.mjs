import { readFileSync, writeFileSync } from 'node:fs'
import { build } from 'esbuild'
import { findShop, shopSlug } from '../shared/merchants.mjs'
import { shopFiles } from '../web/shop-files.mjs'

const read = (f) => readFileSync('web/' + f, 'utf8').replaceAll('\r\n', '\n')
const image = (f) => 'data:image/png;base64,' + readFileSync('web/' + f).toString('base64')

// The merchants of the example data that have an icon. Without anything saved in the browser the
// app state holds the example data.
async function exampleIcons() {
  globalThis.localStorage = { getItem: () => null }
  const { app } = await import('../web/ui/state.mjs')
  const brands = app.data.rows.map((r) => findShop(r, app.data)?.brand).filter(Boolean)
  return [...new Set(brands.map(shopSlug))].filter((slug) => Object.hasOwn(shopFiles, slug)).sort()
}
// Replaces web/shop-icons.mjs. All other merchants get a drawn logo or their initials.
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
