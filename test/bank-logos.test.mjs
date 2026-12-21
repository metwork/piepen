import test from 'node:test'
import assert from 'node:assert/strict'
import { bankLogos } from '../server/bank-logos.mjs'

const brands = 'https://enablebanking.com/brands/DE/'
function setup(t, respond) {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-03-01T10:00:00Z') })
  t.mock.method(console, 'warn', () => {})
  const saved = {}
  const db = {
    read: (name, fallback) => saved[name] ?? fallback,
    put: (name, value) => (saved[name] = structuredClone(value)),
  }
  const lists = [],
    downloads = []
  const api = async (path) => {
    lists.push(path)
    return {
      aspsps: [
        { name: 'DKB', country: 'AT', logo: 'https://enablebanking.com/brands/AT/DKB/' },
        { name: 'DKB', country: 'DE', logo: brands + 'DKB/' },
        { name: 'ING', country: 'DE', logo: brands + 'ING/' },
        { name: 'Sparda-Bank Berlin', country: 'DE', logo: brands + 'Sparda/' },
        {
          name: 'Volksbank Test',
          country: 'DE',
          logo: brands + 'Test/',
          group: { name: 'Volksbanken Raiffeisenbanken', logo: brands + 'VR/' },
        },
        { name: 'Elsewhere', country: 'DE', logo: 'https://example.org/logo.png' },
      ],
    }
  }
  const transport = async (url, options) => {
    downloads.push(url)
    assert.equal(options.headers, undefined, 'the API token stays out of logo requests')
    return respond
      ? respond()
      : new Response('image', { headers: { 'Content-Type': 'image/webp' } })
  }
  return { db, lists, downloads, open: () => bankLogos(api, db, transport) }
}
test('Bank logos are downloaded once and survive a restart', async (t) => {
  const { lists, downloads, open } = setup(t)
  const dkb = { id: '1', name: 'DKB' }
  const links = [dkb, { name: 'ING', country: 'DE' }, { name: 'Volksbank Test', country: 'DE' }]
  const logos = open()
  assert.equal(logos.has(dkb), false)
  assert.equal(logos.get(dkb), null)
  await logos.refresh(links)
  assert.equal(lists.length, 2, 'one list per country')
  assert.equal(downloads[0], brands + 'DKB/-/preview/160x160/', 'Germany first without a country')
  assert.match(downloads[1], /\/ING\/-\/crop\//)
  assert.match(downloads[2], /\/VR\/-\/crop\//)
  assert.equal(logos.get(dkb).bytes.toString(), 'image')
  await open().refresh(links)
  assert.equal(downloads.length, 3)
  assert.equal(open().has(dkb), true)
})
test('Logos stored in an older format stay until their replacement arrives', async (t) => {
  const { db, downloads, open } = setup(t)
  const sparda = { name: 'Sparda-Bank Berlin', country: 'DE' }
  db.put('bankLogos', { 'DE|Sparda-Bank Berlin': { type: 'image/png', data: 'b2xk' } })
  const logos = open()
  assert.equal(logos.get(sparda).bytes.toString(), 'old')
  await logos.refresh([sparda])
  assert.match(downloads[0], /\/Sparda\/-\/crop\//)
  assert.equal(logos.get(sparda).bytes.toString(), 'image')
  await open().refresh([sparda])
  assert.equal(downloads.length, 1, 'the new format is kept after a restart')
})
test('Unusable logos are skipped and tried again after an hour', async (t) => {
  const { lists, downloads, open } = setup(
    t,
    () => new Response('<svg/>', { headers: { 'Content-Type': 'image/svg+xml' } }),
  )
  const links = ['DKB', 'Elsewhere', 'Unknown'].map((name) => ({ name, country: 'DE' }))
  const logos = open()
  await logos.refresh(links)
  await logos.refresh(links)
  assert.equal(lists.length, 1)
  assert.equal(downloads.length, 1, 'only addresses at Enable Banking are requested')
  assert.ok(links.every((l) => !logos.has(l)))
  t.mock.timers.tick(3600001)
  await logos.refresh(links)
  assert.equal(downloads.length, 2)
})
