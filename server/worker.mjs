import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

// Icons are many and rarely needed at once, so the worker stores them when first shown.
const onDemand = ['/banks/', '/shops/']
const marker = /^const \{ cache, files, onDemand \} = .*$/m

// Fills web/sw.js with the list of app files and a cache name derived from their content.
// Any changed file renames the cache, so browsers fetch the new version without a manual bump.
export function serviceWorker(assets) {
  const hash = createHash('sha256')
  const files = []
  for (const [path, file] of [...assets].sort(([a], [b]) => a.localeCompare(b))) {
    if (path === '/sw.js') continue
    hash.update(path).update(readFileSync(file))
    if (!onDemand.some((prefix) => path.startsWith(prefix))) files.push('.' + path)
  }
  const source = readFileSync(assets.get('/sw.js'), 'utf8')
  if (!marker.test(source)) throw Error('sw.js lacks the cache line')
  const cache = 'piepen-' + hash.digest('hex').slice(0, 12)
  return source.replace(
    marker,
    () => 'const { cache, files, onDemand } = ' + JSON.stringify({ cache, files, onDemand }),
  )
}
