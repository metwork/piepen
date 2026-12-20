import { readFileSync, writeFileSync } from 'node:fs'
import { build } from 'esbuild'
const read = (f) => readFileSync('web/' + f, 'utf8').replaceAll('\r\n', '\n')
const { outputFiles } = await build({
  entryPoints: ['web/app.mjs'],
  bundle: true,
  format: 'esm',
  charset: 'utf8',
  write: false,
})
// Stylesheets are inlined in the order index.html links them.
const styles = [...read('index.html').matchAll(/<link rel="stylesheet" href="([^"]+)">/g)]
  .map((m) => read(m[1]))
  .join('\n')
const html = read('index.html')
  .replace(/<link .*>/g, '')
  .replace(
    'piepen-192.png',
    'data:image/png;base64,' + readFileSync('web/piepen-192.png').toString('base64'),
  )
  .replace('</title>', () => '</title><style>' + styles + '</style>')
  .replace(
    /<script.*<\/script>/,
    () => '<script type="module">' + outputFiles[0].text + '</script>',
  )
writeFileSync('Piepen.html', html)
