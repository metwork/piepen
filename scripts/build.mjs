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
const html = read('index.html')
  .replace(/<link .*>/g, '')
  .replace(
    'piepen-192.png',
    'data:image/png;base64,' + readFileSync('web/piepen-192.png').toString('base64'),
  )
  .replace('</title>', () => '</title><style>' + read('style.css') + '</style>')
  .replace(
    /<script.*<\/script>/,
    () => '<script type="module">' + outputFiles[0].text + '</script>',
  )
writeFileSync('Piepen.html', html)
