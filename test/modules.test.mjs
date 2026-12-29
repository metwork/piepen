// How the files of the program belong together.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const read = (file) => readFileSync(new URL(file, root), 'utf8')
const modules = ['server/', 'shared/', 'web/', 'web/ui/'].flatMap((folder) =>
  readdirSync(new URL(folder, root))
    .filter((name) => name.endsWith('.mjs'))
    .map((name) => folder + name),
)
const uses = new Map(
  modules.map((file) => [
    file,
    [...read(file).matchAll(/^(?:import|export) [^'"]*from '(\.[^']+)'/gm)]
      .map(([, path]) => new URL(path, new URL(file, root)).href.slice(root.href.length))
      .filter((path) => modules.includes(path)),
  ]),
)

test('No module leads back to itself through the ones it uses', () => {
  const finished = new Set()
  const follow = (file, path) => {
    assert(!path.includes(file), [...path.slice(path.indexOf(file)), file].join(' → '))
    if (finished.has(file)) return
    for (const next of uses.get(file)) follow(next, [...path, file])
    finished.add(file)
  }
  assert(uses.get('web/app.mjs').length)
  for (const file of modules) follow(file, [])
})

// A touch screen keeps them on whatever was tapped last.
test('Styles for hovering are only for a pointer', () => {
  const pointerOnly = /^( *)@media \(hover: hover\) \{[\s\S]*?^\1\}/gm
  for (const file of readdirSync(new URL('web/styles/', root)))
    assert.doesNotMatch(read('web/styles/' + file).replace(pointerOnly, ''), /:hover/, file)
})

test('The page loads every stylesheet', () => {
  const linked = [...read('web/index.html').matchAll(/href="styles\/([^"]+)"/g)].map(([, f]) => f)
  assert.deepEqual(linked.toSorted(), readdirSync(new URL('web/styles/', root)).toSorted())
})
