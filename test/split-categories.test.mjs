// "Geschenke & Spenden" and "Internet & Mobilfunk" became two categories each, "Mieteinnahmen" and
// "Kino" are new. How Piepen tells them apart, and what happens to older data.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  category,
  categoryInfo,
  contracts,
  day,
  irregular,
  learn,
  month,
  parentOf,
  prepare,
} from '../shared/engine.mjs'

const today = '2026-12-23'
const [gifts, phone] = ['Geschenke & Spenden', 'Internet & Mobilfunk']
const [home, mobile] = ['Internet & Telefon', 'Mobilfunk']
const booking = (name, note = '', more) => ({
  account: 'main',
  date: '2026-12-01',
  amount: -2000,
  name,
  note,
  ...more,
})
const received = (name, note, more) => booking(name, note, { amount: 50000, ...more })
// Data of the version before.
const older = (rows, more) =>
  prepare({
    shopSchema: 8,
    accounts: [{ id: 'main', name: 'Girokonto', kind: 'Girokonto', balance: 100000 }],
    rows: rows.sort((a, b) => b.date.localeCompare(a.date)),
    tags: {},
    cycles: {},
    plans: {},
    ...more,
  })
const empty = older([])

test('The new categories belong to their main categories', () => {
  const places = {
    Mieteinnahmen: 'Einnahmen',
    Spenden: 'Finanzen',
    Geschenke: 'Lifestyle',
    Kino: 'Freizeit',
    [mobile]: 'Lifestyle',
    [home]: 'Wohnen',
  }
  for (const [name, main] of Object.entries(places)) assert.equal(parentOf(empty, name), main, name)
})

test('A phone bill is told apart by what it is for, otherwise by the company', () => {
  for (const [name, note, expected] of [
    ['Telekom Deutschland GmbH', 'Mobilfunk Kundenkonto 4711', mobile],
    ['Telekom Deutschland GmbH', 'Festnetz Vertragskonto 4711', home],
    ['Telekom Deutschland GmbH', 'MagentaZuhause', home],
    ['Telekom Deutschland GmbH', 'Mobilfunk, Rechnung im Internet', mobile],
    ['Vodafone GmbH', 'GigaZuhause CableMax', home],
    ['Vodafone West GmbH', 'Kundennummer 4711', home],
    ['1&1 Telecom GmbH', 'DSL Rechnung', home],
    ['congstar', 'Homespot', home],
    ['NetCologne', 'Mobil', mobile],
    // The purpose says nothing.
    ['Vodafone GmbH', 'Rechnung 4711', mobile],
    ['1&1 Telecom GmbH', 'Rechnung 4711', mobile],
    ['Deutsche Glasfaser', 'Rechnung 4711', home],
    ['M-net', '', home],
    // Somebody who is no company.
    ['Alex Beispiel', 'Handyvertrag Mai', mobile],
    ['Alex Beispiel', 'Internet', home],
    ['Alex Beispiel', 'Anteil Internet Januar 2026', home],
    ['Musterstadt Telekommunikation', '', home],
    // These only look alike.
    ['Alex Beispiel', 'Miete, Internet und Strom', 'Miete'],
    ['Testladen', 'Internet-Zahlung 4711', 'Sonstiges'],
    ['Testladen', 'www.testladen.example Internet Nr 4711', 'Sonstiges'],
    ['DSL Bank', 'Rate 4711', 'Sonstiges'],
    ['CO2 Ausgleich', '', 'Sonstiges'],
  ])
    assert.equal(category(booking(name, note), empty), expected, name + ' ' + note)
  // The code of the bank stands for the company.
  for (const [note, expected] of [
    ['', mobile],
    ['Festnetz', home],
  ])
    assert.equal(category(booking('Testladen', note, { mcc: '4814' }), empty), expected)
  // Confirming one bill leaves the others alone.
  assert.deepEqual(categoryInfo(booking('Vodafone GmbH', 'Festnetz 4711'), empty), {
    cat: home,
    match: 'Festnetz',
    byWording: true,
  })
})

test('Rent received is income of its own', () => {
  for (const [note, expected] of [
    ['Miete Mai', 'Mieteinnahmen'],
    ['MONATSMIETE', 'Mieteinnahmen'],
    ['Kaltmiete und Nebenkosten', 'Mieteinnahmen'],
    ['Untermiete', 'Mieteinnahmen'],
    ['Mietanteil Mai', 'Mieteinnahmen'],
    ['Rückzahlung Miete', 'Erstattungen'],
    ['Danke', 'Einnahmen'],
  ])
    assert.equal(category(received('Alex Beispiel', note), empty), expected, note)
  assert.equal(category(booking('Vermieter Muster', 'Miete Mai'), empty), 'Miete')
  // Other income is hardly ever a contract when it comes at irregular intervals.
  const dates = [0, 25, 75, 115].map((n) => day('2026-12-01', -n))
  const suggested = (note) => {
    const s = older(dates.map((date) => received('Alex Beispiel', note, { date })))
    return irregular(s, today, contracts(s, today)).length
  }
  assert.deepEqual([suggested('Miete'), suggested('Danke')], [1, 0])
})

test('Cinemas have a category of their own', () => {
  for (const [name, note, expected] of [
    ['Kinopolis', '', 'Kino'],
    ['CinemaxX Musterstadt', '', 'Kino'],
    ['Cineplex Musterstadt', '', 'Kino'],
    ['Autokino Muster', '', 'Kino'],
    ['Filmtheater Muster', '', 'Kino'],
    ['Alex Beispiel', 'Kinokarten', 'Kino'],
    ['Heimkino Muster', '', 'Sonstiges'],
  ])
    assert.equal(category(booking(name, note), empty), expected, name)
  assert.equal(category(booking('Testladen', '', { mcc: '7832' }), empty), 'Kino')
})

test('Contracts with one phone company keep their ids and get a category each', () => {
  const series = (name, note, amount, from) =>
    Array.from({ length: 6 }, (_, i) => booking(name, note, { amount, date: month(from, -i) }))
  const s = older([
    ...series('Telekom Deutschland GmbH', 'Festnetz Vertragskonto 4711', -4500, '2026-12-05'),
    ...series('Telekom Deutschland GmbH', 'Mobilfunk Kundenkonto 4712', -2000, '2026-12-18'),
    ...series('Deutsche Glasfaser Holding GmbH', 'Rechnung', -5000, '2026-12-11'),
  ])
  const ids = ['deutsche telekom|-1|2026-07-05|-4500', 'deutsche telekom|-1|2026-07-18|-2000']
  assert.deepEqual(
    Object.fromEntries(contracts(s, today).map((c) => [c.id, category(c.rows[0], s, c.id)])),
    { [ids[0]]: home, [ids[1]]: mobile, 'deutsche glasfaser|-1': home },
  )
  // Both had the same category before, chosen by the user.
  s.shopSchema = 8
  s.plans = { [ids[0]]: { cat: phone }, [ids[1]]: { cat: phone } }
  prepare(s)
  assert.deepEqual(s.plans, { [ids[0]]: { cat: home }, [ids[1]]: { cat: mobile } })
})

test('Bookings of the former categories go to the part they speak for', () => {
  const cases = [
    [gifts, booking('Alex Beispiel', 'Geschenk Lena'), 'Geschenke'],
    [gifts, booking('Alex Beispiel', 'Spende für den Lauf'), 'Spenden'],
    [gifts, booking('UNICEF', 'Lastschrift 4711'), 'Spenden'],
    [gifts, booking('NABU', 'Mitgliedsbeitrag 2026'), 'Spenden'],
    [gifts, booking('TSV Musterstadt', 'Mitgliedsbeitrag 2026'), 'Spenden'],
    [gifts, booking('Musterhilfe e.V.', 'Dauerauftrag'), 'Spenden'],
    [gifts, booking('Testladen', '', { mcc: '8398' }), 'Spenden'],
    [gifts, booking('Buchladen Muster', 'Kartenzahlung'), 'Geschenke'],
    // Other bookings of the same payee tell more.
    [gifts, booking('Studio Muster', 'Dauerauftrag'), 'Spenden'],
    [gifts, booking('Studio Muster', 'Spende Mai', { date: '2026-05-01' }), 'Spenden'],
    [gifts, booking('Studio Muster', 'Spende Juni', { date: '2026-06-01' }), 'Spenden'],
    [gifts, booking('Studio Muster', 'Geschenk', { date: '2026-04-01' }), 'Geschenke'],
    [phone, booking('Telekom Deutschland GmbH', 'Festnetz 4711'), home],
    [phone, booking('Telekom Deutschland GmbH', 'Rechnung 4711'), mobile],
    [phone, booking('Testdienst', 'PremiumSIM Tarif, Handy'), mobile],
    [phone, booking('Testdienst Süd', 'Rechnung 4711'), home],
    ['Sport', booking('Testdienst West', 'Spende'), 'Sport'],
  ]
  for (const field of ['cat', 'fileCat']) {
    const rows = cases.map(([old, r]) => ({ ...r, [field]: old }))
    older([...rows])
    assert.deepEqual(
      rows.map((r) => r[field]),
      cases.map(([, , expected]) => expected),
      field,
    )
  }
  const guess = { ...booking('Alex Beispiel', 'Handy'), ml: { cat: phone, score: 0.9 } }
  older([guess])
  assert.deepEqual(guess.ml, { cat: mobile, score: 0.9 })
})

test('Learned rules and merchants of the former categories go along', () => {
  const rows = [
    booking('Alex Beispiel', 'Geschenk'),
    booking('Alex Beispiel', 'Spende'),
    booking('Studio Muster', 'Spende'),
    received('Lena Muster', 'Geschenk'),
    booking('Lena Muster', 'Spende Mai'),
    booking('Lena Muster', 'Spende Juni'),
    booking('Telekom Deutschland GmbH', 'Festnetz 4711'),
    booking('Telekom Deutschland GmbH', 'Mobilfunk 4712'),
    booking('NABU', 'Mitgliedsbeitrag 2026'),
    booking('Testfirma', 'Handy 4711'),
  ]
  const s = older(rows, {
    tags: {
      'alex beispiel': gifts,
      'studio muster': gifts,
      'lena muster|+': gifts,
      'jonas muster': gifts,
      'handyladen muster': phone,
      'shop:deutsche telekom': phone,
      'congstar|+': phone,
      'shop:vodafone': phone,
      'shop:nabu': gifts,
      testladen: 'Shopping',
    },
    shops: {
      '@testfirma': { name: 'Testfirma', cat: phone, aliases: [] },
      '@sim muster': { name: 'SIM Muster', cat: phone, aliases: [] },
      '@musterwerk': { name: 'Musterwerk', cat: phone, aliases: [] },
      vodafone: { name: 'Meine Vodafone', cat: phone, aliases: ['Vodafone'] },
      unicef: { name: 'UNICEF', cat: gifts, aliases: [] },
      '@testladen': { name: 'Testladen', cat: 'Shopping', aliases: [] },
    },
  })
  assert.deepEqual(
    { ...s.tags },
    {
      'alex beispiel': 'Geschenke',
      'studio muster': 'Spenden',
      'lena muster|+': 'Geschenke',
      'jonas muster': 'Geschenke',
      'handyladen muster': mobile,
      'congstar|+': mobile,
      'shop:vodafone': mobile,
      'shop:nabu': 'Spenden',
      testladen: 'Shopping',
    },
  )
  // The phone company has no rule any more, because its bills say what they are for.
  assert.deepEqual(
    rows.filter((r) => r.name.startsWith('Telekom')).map((r) => category(r, s)),
    [home, mobile],
  )
  assert.deepEqual(
    Object.values(s.shops).map((shop) => shop.cat),
    [mobile, mobile, home, mobile, 'Spenden', 'Shopping'],
  )
  assert.equal(category(booking('Meine Vodafone'), s), mobile)
})

test('Contracts of the former categories go by their title, their bookings and their partner', () => {
  const paid = (name, note, amount, more) => booking(name, note, { amount, ...more })
  const s = older(
    [
      paid('Testfirma', 'Festnetz', -3000),
      paid('Testfirma', 'Handy', -1000, { date: '2026-11-01' }),
      paid('Testfirma', 'Festnetz', -3000, { date: '2026-10-01' }),
      paid('Testdienst', 'Rechnung', -1500, { contractId: 'testfirma|-1#2' }),
      paid('Testdienst', 'Mobil', -1500, { date: '2026-11-01', contractId: 'testfirma|-1#2' }),
      paid('Studio Muster', 'Spende', -500),
    ],
    {
      plans: {
        'alex beispiel|-1': { cat: phone, title: 'Handy Lena' },
        'testfirma|-1|2026-11-01|-1000': { cat: phone },
        'testfirma|-1|2026-12-01|-3000|own': { cat: phone, title: 'Vertrag' },
        'testfirma|-1#2': { cat: phone },
        'studio muster|-1': { cat: gifts },
        // Its first payment is no longer there.
        'studio muster|-1|2025-05-01|-700': { cat: gifts },
        'vodafone|-1#2': {
          cat: phone,
          source: { name: 'Vodafone', account: 'main', amount: -2000 },
        },
        'jonas muster|-1': { cat: phone },
        'testladen|-1': { cat: 'Shopping' },
        'lena muster|-1': { title: 'Ohne Kategorie' },
      },
    },
  )
  assert.deepEqual(
    Object.values(s.plans).map((plan) => plan.cat),
    [mobile, mobile, home, mobile, 'Spenden', 'Spenden', mobile, home, 'Shopping', undefined],
  )
})

test('Rent received moves from the rent one pays to its own category', () => {
  const rows = [
    received('Alex Beispiel', 'Danke', { cat: 'Miete' }),
    received('Vermieter Muster', 'Rückzahlung', { cat: 'Miete' }),
    booking('Vermieter Muster', 'Danke', { cat: 'Miete' }),
    received('Lena Muster', 'Danke'),
    received('Jonas Muster', 'Danke'),
    booking('Jonas Muster', 'Danke'),
  ]
  const s = older([...rows], {
    tags: {
      'lena muster': 'Miete',
      'jonas muster': 'Miete',
      'testfirma|+': 'Miete',
      'vermieter muster': 'Miete',
      testdienst: 'Miete',
    },
    plans: {
      'alex beispiel|1': { cat: 'Miete' },
      'alex beispiel|1|2026-12-01|50000|own': { cat: 'Miete' },
      'vermieter muster|-1': { cat: 'Miete' },
    },
  })
  assert.deepEqual(
    rows.map((r) => r.cat),
    ['Mieteinnahmen', 'Miete', 'Miete', undefined, undefined, undefined],
  )
  // Only a rule for somebody who does nothing but pay is about rent received.
  assert.deepEqual(
    { ...s.tags },
    {
      'lena muster|+': 'Mieteinnahmen',
      'jonas muster': 'Miete',
      'testfirma|+': 'Mieteinnahmen',
      'vermieter muster': 'Miete',
      testdienst: 'Miete',
    },
  )
  assert.deepEqual(
    Object.values(s.plans).map((plan) => plan.cat),
    ['Mieteinnahmen', 'Mieteinnahmen', 'Miete'],
  )
})

test('An earlier import gets the new categories where the bookings tell', () => {
  const rows = [
    received('Alex Beispiel', 'Miete Mai', { fileCat: 'Einnahmen' }),
    received('Alex Beispiel', 'Danke', { fileCat: 'Einnahmen' }),
    booking('Kinopolis', '', { fileCat: 'Freizeit' }),
    booking('Musterwerk', '', { fileCat: 'Freizeit' }),
    booking('Kinopolis', '', { fileCat: 'Shopping' }),
    // The user decided these, so they stay.
    received('Alex Beispiel', 'Miete Juni', { cat: 'Einnahmen' }),
    booking('Kinopolis', '', { cat: 'Freizeit' }),
  ]
  older([...rows])
  assert.deepEqual(
    rows.map((r) => r.cat || r.fileCat),
    ['Mieteinnahmen', 'Einnahmen', 'Kino', 'Freizeit', 'Shopping', 'Einnahmen', 'Freizeit'],
  )
})

test('Colors, own places and budgets of the former categories are not lost', () => {
  const rows = [
    booking('Alex Beispiel', 'Geschenk', { amount: -6000 }),
    booking('UNICEF', '', { amount: -5000 }),
    received('Alex Beispiel', 'Geschenk'),
    booking('Deutsche Glasfaser', '', { amount: -3000 }),
    booking('ALDI TALK', '', { amount: -4000 }),
  ]
  const s = older(rows, {
    labels: {
      [gifts]: { parent: 'Lifestyle', color: '#112233', symbol: '*' },
      [phone]: { parent: '', color: '#445566' },
      Tarife: { parent: phone },
      Hochzeiten: { parent: gifts },
    },
    budgets: { [gifts]: 6000, [phone]: 7000, Freizeit: 8000 },
  })
  assert.deepEqual(
    { ...s.labels },
    {
      Geschenke: { parent: 'Lifestyle', color: '#112233', symbol: '*' },
      Spenden: { parent: 'Finanzen', color: '#112233', symbol: '*' },
      // The user made it a main category, so both are.
      [home]: { parent: '', color: '#445566' },
      [mobile]: { parent: '', color: '#445566' },
      Tarife: { parent: home },
      Hochzeiten: { parent: 'Lifestyle' },
    },
  )
  // A budget stays with the part that costs more.
  assert.deepEqual({ ...s.budgets }, { Geschenke: 6000, [mobile]: 7000, Freizeit: 8000 })
})

test('An own category with one of the new names keeps its looks and its place', () => {
  const own = { parent: '', color: '#112233' }
  const s = older([booking('Alex Beispiel', '', { cat: 'Spenden' })], {
    labels: { Spenden: { ...own }, [gifts]: { parent: 'Lifestyle', color: '#445566' } },
    budgets: { Spenden: 1000, Geschenke: 2000, [gifts]: 3000 },
  })
  assert.deepEqual(s.labels.Spenden, own)
  assert.equal(s.rows[0].cat, 'Spenden')
  assert.deepEqual({ ...s.budgets }, { Spenden: 1000, Geschenke: 2000 })
})

test('The former categories are only looked for once', () => {
  const s = older([received('Alex Beispiel', 'Danke'), booking('Alex Beispiel', 'Handy')])
  assert.equal(s.shopSchema, 10)
  // Later the names are the user's own.
  s.rows[0].cat = 'Miete'
  s.labels[phone] = { parent: '' }
  learn(s, s.rows[1], phone)
  const saved = structuredClone(s)
  prepare(saved)
  assert.deepEqual([saved.rows[0].cat, category(saved.rows[1], saved)], ['Miete', phone])
})
