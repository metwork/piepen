import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { publish } from '../server/files.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url))

test('The worker lists the app files, and each change of a file gives the app another name', () => {
  const contents = new Map([
    ['/', Buffer.from('page')],
    ['/sw.js', read('web/sw.js')],
    ['/app.mjs', Buffer.from('one')],
    ['/shared/version.mjs', read('shared/version.mjs')],
    ['/shops/rewe.png', Buffer.from('icon')],
  ])
  const { files, program } = publish(contents)
  const line = (path, pattern) => pattern.exec(files.get(path).body.toString())[1]
  const worker = JSON.parse(line('/sw.js', /^const \{ cache, files, onDemand \} = (.*)$/m))
  assert.deepEqual(worker, {
    cache: 'piepen-' + program,
    files: ['./', './app.mjs', './shared/version.mjs'],
    onDemand: ['/banks/', '/shops/'],
  })
  assert.match(program, /^[0-9a-f]{12}$/)
  assert.equal(line('/shared/version.mjs', /^export const fingerprint = '(.*)'$/m), program)
  assert.equal(publish(contents).program, program)
  const names = new Set([program])
  for (const path of contents.keys()) {
    const changed = Buffer.concat([contents.get(path), Buffer.from('\n')])
    names.add(publish(new Map(contents).set(path, changed)).program)
  }
  assert.equal(names.size, contents.size + 1)
  // Devices store the headers with the files, so all of them are sent again after a change.
  const strict = publish(contents, new Map([['Referrer-Policy', 'same-origin']]))
  assert.notEqual(strict.program, program)
  for (const [path, { tag }] of files) assert.notEqual(strict.files.get(path).tag, tag, path)
})

test('A push shows its text and opens the start page, where the news stand', () => {
  const handlers = {},
    shown = []
  const self = {
    addEventListener: (type, run) => (handlers[type] = run),
    registration: { showNotification: (title, { body, data }) => shown.push([body, data.url]) },
  }
  runInNewContext(read('web/sw.js').toString(), { self })
  for (const alerts of [['consentEnding'], ['price', 'expense']])
    handlers.push({ data: { json: () => ({ alerts, body: alerts.join() }) }, waitUntil() {} })
  assert.deepEqual(shown, [
    ['consentEnding', '/#overview'],
    ['price,expense', '/#overview'],
  ])
})
