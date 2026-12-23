import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runInNewContext } from 'node:vm'
import { serviceWorker } from '../server/worker.mjs'

test('The service worker lists app files and renames its cache when one changes', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'piepen-worker-'))
  t.after(() => rmSync(dir, { recursive: true }))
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

test('A push says what happened and opens the matching page', () => {
  const handlers = {},
    shown = []
  const self = {
    addEventListener: (type, run) => (handlers[type] = run),
    registration: { showNotification: (title, { body, data }) => shown.push([body, data.url]) },
  }
  runInNewContext(readFileSync(new URL('../web/sw.js', import.meta.url), 'utf8'), { self })
  for (const alerts of [
    ['consentEnding'],
    ['consentEnding', 'consentEnded'],
    ['expense'],
    ['price', 'expense'],
  ])
    handlers.push({ data: { json: () => ({ alerts }) }, waitUntil() {} })
  assert.deepEqual(shown, [
    ['Eine Bankfreigabe endet bald.', '/#accounts'],
    ['Eine Bankfreigabe endet bald. Eine Bankfreigabe ist beendet.', '/#accounts'],
    ['Ungewöhnliche Ausgabe erkannt.', '/#transactions'],
    ['Ein Vertrag wurde teurer. Ungewöhnliche Ausgabe erkannt.', '/#contracts'],
  ])
})
