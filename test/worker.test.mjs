import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { serviceWorker } from '../server/worker.mjs'

test('The service worker lists app files and renames its cache when one changes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'piepen-worker-'))
  mkdirSync(join(dir, 'shops'))
  const file = (name, text) => {
    writeFileSync(join(dir, name), text)
    return pathToFileURL(join(dir, name))
  }
  const assets = new Map([
    ['/sw.js', file('sw.js', readFileSync(new URL('../web/sw.js', import.meta.url), 'utf8'))],
    ['/app.mjs', file('app.mjs', 'one')],
    ['/shops/rewe.png', file('shops/rewe.png', 'png')],
  ])
  const settings = (source) =>
    JSON.parse(/^const \{ cache, files, onDemand \} = (.*)$/m.exec(source)[1])
  const first = settings(serviceWorker(assets))
  assert.deepEqual(first.files, ['./app.mjs'])
  assert.deepEqual(first.onDemand, ['/banks/', '/shops/'])
  assert.match(first.cache, /^piepen-[0-9a-f]{12}$/)
  assert.equal(settings(serviceWorker(assets)).cache, first.cache)
  file('app.mjs', 'two')
  assert.notEqual(settings(serviceWorker(assets)).cache, first.cache)
  file('shops/rewe.png', 'new logo')
  const icons = settings(serviceWorker(assets)).cache
  file('app.mjs', 'one')
  assert.notEqual(icons, first.cache)
})
