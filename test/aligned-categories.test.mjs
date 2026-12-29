// "Reisen" is now "Urlaub" and "Futter & Bedarf" is now "Futter & Tierbedarf", as in Finanzguru.
// Bicycles have a category of their own. What Piepen files there, and what happens to older data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { category, contracts, labelNames, month, parentOf, prepare } from '../shared/engine.mjs'

const booking = (name, note = '', more) => ({
  account: 'main',
  date: '2026-12-01',
  amount: -2000,
  name,
  note,
  ...more,
})
// Data of the version before.
const older = (more) =>
  prepare({
    shopSchema: 9,
    accounts: [{ id: 'main', name: 'Girokonto', kind: 'Girokonto', balance: 100000 }],
    rows: [],
    tags: {},
    cycles: {},
    plans: {},
    ...more,
  })
const [travel, pets] = ['Reisen', 'Futter & Bedarf']

test('Bicycles have a category of their own', () => {
  const s = older()
  assert.equal(parentOf(s, 'Fahrrad'), 'Mobilität')
  for (const [name, note, expected] of [
    ['Fahrradladen Muster', '', 'Fahrrad'],
    ['Fahrradklinik Muster', '', 'Fahrrad'],
    ['Zweirad Muster GmbH', '', 'Fahrrad'],
    ['Radsport Muster', '', 'Fahrrad'],
    ['Muster Bikes', '', 'Fahrrad'],
    ['Alex Beispiel', 'Fahrräder', 'Fahrrad'],
    ['Alex Beispiel', 'E-Bike', 'Fahrrad'],
    ['Alex Beispiel', 'Mountainbike', 'Fahrrad'],
    ['Alex Beispiel', 'Pedelec', 'Fahrrad'],
    ['Alex Beispiel', 'Lastenrad', 'Fahrrad'],
    ['Muster Bicycles', '', 'Fahrrad'],
    ['Swapfiets', '', 'Fahrrad'],
    ['Testdienst', 'JobRad Rate 4711', 'Fahrrad'],
    // Typing errors
    ['Alex Beispiel', 'Fahrad Lena', 'Fahrrad'],
    ['Farradladen Muster', '', 'Fahrrad'],
    // Rented ones are sharing, as rented cars are.
    ['Fahrradverleih Muster', '', 'Taxi & Sharing'],
    ['E-Bike-Vermietung Muster', '', 'Taxi & Sharing'],
    ['Alex Beispiel', 'Leihräder', 'Taxi & Sharing'],
    ['Testdienst', 'Bikesharing', 'Taxi & Sharing'],
    ['Testdienst', 'Call a Bike', 'Taxi & Sharing'],
    // These are about something else.
    ['Testversicherung', 'Fahrrad 4711', 'Versicherungen'],
    ['Testdienst', 'Fahrradversicherung', 'Versicherungen'],
    ['Fahrrad-Club Muster', 'Mitgliedsbeitrag 2026', 'Mitgliedschaft'],
    ['Radsportverein Muster', 'Mitgliedsbeitrag 2026', 'Mitgliedschaft'],
    ['Alex Beispiel', 'Geschenk Fahrrad', 'Geschenke'],
    ['Biker Treff Muster', '', 'Sonstiges'],
    ['Muster & Konrad Vermietung', '', 'Sonstiges'],
    ['Bikepark Muster', '', 'Sonstiges'],
    ['Motorrad Muster', '', 'Sonstiges'],
  ])
    assert.equal(category(booking(name, note), s), expected, name + ' ' + note)
  assert.equal(category(booking('Testladen', '', { mcc: '5940' }), s), 'Fahrrad')
})

test('A purpose can name the vacation, but holiday pay stays income', () => {
  const s = older()
  for (const [note, amount, expected] of [
    ['Urlaub Mai', -2000, 'Urlaub'],
    ['Anteil Sommerurlaub', 2000, 'Urlaub'],
    ['Urlaubs-Kasse', 2000, 'Urlaub'],
    ['Urlaubsgeld', 2000, 'Einnahmen'],
    ['Urlaubs- und Weihnachtsgeld', 2000, 'Einnahmen'],
    ['Urlaubs-/Weihnachtsgeld', 2000, 'Einnahmen'],
    ['Urlaubs u. Weihnachtsgeld', 2000, 'Einnahmen'],
    ['Urlaubsabgeltung', 2000, 'Einnahmen'],
    ['Urlaubsvergütung', 2000, 'Einnahmen'],
    ['Urlaubsentgelt', 2000, 'Einnahmen'],
  ])
    assert.equal(category(booking('Alex Beispiel', note, { amount }), s), expected, note)
})

test('Purchases at a bike shop are no contract, the rate of a leasing company is one', () => {
  const found = (name, amounts) => {
    const rows = amounts.map((amount, i) =>
      booking(name, '', { amount, date: month('2026-12-10', -i) }),
    )
    return contracts(older({ rows }), '2026-12-23').length
  }
  assert.equal(found('Fahrradladen Muster', [-2000, -4500, -3100, -800]), 0)
  assert.equal(found('JobRad', [-2000, -2000, -2000, -2000]), 1)
})

test('A renamed category keeps everything that belongs to it', () => {
  const rows = [
    booking('Alex Beispiel', '', { cat: travel }),
    booking('Alex Beispiel', '', { fileCat: travel }),
    booking('Alex Beispiel', '', { ml: { cat: travel, score: 0.9 } }),
    booking('Alex Beispiel', '', { cat: pets }),
    booking('Alex Beispiel', '', { cat: 'Sport' }),
    booking('Testladen'),
  ]
  const s = older({
    // A step before this one looks for merchants already.
    shopSchema: 8,
    rows: [...rows],
    tags: { testfirma: travel, 'shop:zooplus': pets, musterwerk: 'Sport' },
    plans: { 'testfirma|-1': { cat: travel }, 'musterwerk|-1': { title: 'Ohne Kategorie' } },
    shops: { '@testladen': { name: 'Testladen', cat: travel, aliases: [] } },
    labels: {
      [travel]: { parent: '', color: '#112233', symbol: '*' },
      [pets]: { color: '#445566' },
      Zelten: { parent: travel },
    },
    budgets: { [travel]: 5000, Sport: 1000 },
    pendingChoices: [booking('Testfirma', '', { cat: travel })],
  })
  assert.equal(s.pendingChoices[0].cat, 'Urlaub')
  assert.deepEqual(
    rows.map((r) => r.cat || r.fileCat || r.ml?.cat || category(r, s)),
    ['Urlaub', 'Urlaub', 'Urlaub', 'Futter & Tierbedarf', 'Sport', 'Urlaub'],
  )
  assert.equal(rows[2].ml.score, 0.9)
  assert.deepEqual(
    { ...s.tags },
    { testfirma: 'Urlaub', 'shop:zooplus': 'Futter & Tierbedarf', musterwerk: 'Sport' },
  )
  assert.deepEqual(s.plans, {
    'testfirma|-1': { cat: 'Urlaub' },
    'musterwerk|-1': { title: 'Ohne Kategorie' },
  })
  assert.deepEqual(
    { ...s.labels },
    {
      Urlaub: { parent: '', color: '#112233', symbol: '*' },
      'Futter & Tierbedarf': { color: '#445566' },
      Zelten: { parent: 'Urlaub' },
    },
  )
  assert.deepEqual({ ...s.budgets }, { Urlaub: 5000, Sport: 1000 })
  assert.equal(parentOf(s, 'Futter & Tierbedarf'), 'Haustiere')
  for (const name of [travel, pets]) assert.equal(labelNames(s).includes(name), false, name)
})

test('An own category with one of the new names becomes one with the former', () => {
  const s = older({
    rows: [booking('Alex Beispiel', '', { cat: 'Urlaub' }), booking('A', '', { cat: travel })],
    labels: {
      Urlaub: { parent: '', color: '#112233' },
      [travel]: { parent: 'Freizeit', color: '#445566' },
      Fahrrad: { parent: 'Freizeit', symbol: '*' },
    },
    budgets: { Urlaub: 1000, [travel]: 2000 },
  })
  assert.deepEqual(
    s.rows.map((r) => r.cat),
    ['Urlaub', 'Urlaub'],
  )
  assert.deepEqual(
    { ...s.labels },
    {
      Urlaub: { parent: '', color: '#112233' },
      Fahrrad: { parent: 'Freizeit', symbol: '*' },
    },
  )
  assert.deepEqual({ ...s.budgets }, { Urlaub: 3000 })
})

test('Every category keeps a place that exists', () => {
  const places = (labels, shopSchema = 9) => {
    const s = older({ labels, shopSchema })
    return Object.fromEntries(Object.entries(s.labels).map(([name, meta]) => [name, meta.parent]))
  }
  // The own one stood below the former one.
  assert.deepEqual(
    places({ [travel]: { parent: '' }, Urlaub: { parent: travel }, Dienst: { parent: travel } }),
    { Urlaub: '', Dienst: 'Urlaub' },
  )
  // The own one is a subcategory, so nothing can stand below it.
  assert.deepEqual(
    places({ [travel]: { parent: '' }, Urlaub: { parent: 'Kinder' }, Dienst: { parent: travel } }),
    { Urlaub: 'Kinder', Dienst: 'Kinder' },
  )
  // The same happened when a category became two.
  const gifts = 'Geschenke & Spenden'
  const former = { [gifts]: { parent: '' }, Geschenke: { parent: gifts } }
  assert.deepEqual(places(former, 8), { Geschenke: '', Spenden: '' })
  // Data from before the main categories of today.
  assert.deepEqual(places({ [travel]: { parent: 'Freizeit & Kultur' } }, 2), { Urlaub: 'Freizeit' })
})

test('An earlier import gets the category for bicycles', () => {
  const rows = [
    booking('Testladen', '', { fileCat: 'Mobilität' }),
    booking('Testladen', '', { fileCat: 'Auto' }),
    // The user decided this.
    booking('Testladen', '', { cat: 'Mobilität' }),
    booking('Testladen', '', { cat: 'Mobilität', fileCat: 'Mobilität' }),
  ]
  const s = older({ rows: [...rows] })
  assert.deepEqual(
    rows.map((r) => category(r, s)),
    ['Fahrrad', 'Auto', 'Mobilität', 'Mobilität'],
  )
})

test('The former names are only looked for once', () => {
  const s = older({ rows: [booking('Alex Beispiel')] })
  assert.equal(s.shopSchema, 12)
  // Later they are the user's own.
  s.labels[travel] = { parent: '' }
  s.rows[0].cat = travel
  s.rows[0].fileCat = 'Mobilität'
  prepare(s)
  assert.deepEqual([s.rows[0].cat, s.rows[0].fileCat], [travel, 'Mobilität'])
  assert.deepEqual({ ...s.labels }, { [travel]: { parent: '' } })
})
