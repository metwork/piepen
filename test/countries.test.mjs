// The country of a payment, the names that only count in some countries, and the letters of other
// languages.
import test from 'node:test'
import assert from 'node:assert/strict'
import { homeCountry, paymentCountry } from '../shared/countries.mjs'
import { applyBank, category, categoryInfo, learn, prepare, projected } from '../shared/engine.mjs'
import { latin } from '../shared/letters.mjs'
import { changeShop, findShop, removeShop, shopIndex } from '../shared/merchants.mjs'
import { matchesSearch } from '../shared/search.mjs'

const account = (id, country, more = {}) => ({
  id,
  name: id,
  balance: 0,
  iban: country && country + '00123456780000004711',
  ...more,
})
const state = (...countries) =>
  prepare({
    accounts: countries.map((country, i) => account(i ? 'k' + i : 'main', country)),
    rows: [],
    tags: {},
    cycles: {},
  })
const debit = (name, more = {}) => ({
  name,
  note: '',
  amount: -1200,
  account: 'main',
  date: '2026-03-15',
  ...more,
})

test('A booking tells its country in the text, by the bank or by the account number', () => {
  const s = state('DE')
  const country = (name, note = '', more = {}) => paymentCountry(debit(name, { note, ...more }), s)
  for (const [expected, name, note] of [
    ['ES', 'TESTLADEN', 'TESTLADEN/Musterweg 1/Musterstadt/ES 15.03.2026 um 12:30:45'],
    ['ES', 'TESTLADEN', 'TESTLADEN//Musterstadt/ESP 2026-03-15T12:30:45'],
    ['DK', 'TESTLADEN', 'NR XXXX 1234 MUSTERSTADT  DK  KAUFUMSATZ 13.03'],
    ['NL', 'TESTLADEN MUSTERSTADT NLD', ''],
    ['PT', 'TESTLADEN MUSTERSTADT PT', 'Kartenzahlung'],
    ['CH', 'TESTLADEN', 'Betrag 12,50 CHF / Kurs 0,95'],
    ['CZ', 'TESTLADEN', 'CZK 250,00'],
    ['GB', 'TESTLADEN LONDON UK', ''],
    // Without a hint it is the one of the own account.
    ['DE', 'TESTLADEN', 'Rechnung 4711/12'],
    // A form of company, a number of a creditor and words are no countries.
    ['DE', 'TESTLADEN SE', ''],
    ['DE', 'TESTLADEN', 'MREF/AT98ZZZ00000004711'],
    ['DE', 'TESTLADEN', 'SPORT/FIT 12 EUR'],
    ['DE', 'TESTLADEN', 'EST 2025'],
  ])
    assert.equal(country(name, note), expected, name + ' ' + note)
  assert.equal(country('TESTLADEN', '', { country: 'IT' }), 'IT')
  assert.equal(country('TESTLADEN', '', { iban: 'AT001234567800004711' }), 'AT')
  // Where the purchase was made is closer than where the company is.
  assert.equal(country('TESTLADEN', 'Musterstadt/ES', { country: 'IT' }), 'ES')
})
test('An account without a number is at home where most of the others are', () => {
  const s = state('', 'NL', 'BE', 'NL')
  assert.equal(homeCountry(s), 'NL')
  assert.equal(paymentCountry(debit('TESTLADEN'), s), 'NL')
  assert.equal(paymentCountry(debit('TESTLADEN', { account: 'k2' }), s), 'BE')
  // The bank of an account was chosen by its country. Its numbers can come from another one.
  s.accounts[2].country = 'FR'
  assert.equal(paymentCountry(debit('TESTLADEN', { account: 'k2' }), s), 'FR')
  assert.equal(homeCountry(state()), '')
  // The view of a single account knows of the others.
  const shop = debit('PRAXIS 1234')
  assert.equal(findShop(shop, projected(s, 'main')), findShop(shop, s))
  assert.equal(findShop(shop, s).name, 'Praxis')
})
test('A name that means something else elsewhere only counts in its countries', () => {
  const german = state('DE'),
    dutch = state('NL')
  for (const [name, expected] of [
    ['PRAXIS UTRECHT 1234', 'Baumarkt & Einrichtung'],
    ['Praxis', 'Baumarkt & Einrichtung'],
    ['SumUp *Praxis', 'Baumarkt & Einrichtung'],
    // Only at the start. A doctor stays a doctor.
    ['Testladen Praxis', 'Arzt & Behandlung'],
  ]) {
    assert.equal(category(debit(name), dutch), expected, name)
    assert.equal(category(debit(name), german), 'Arzt & Behandlung', name)
  }
  const abroad = (name, code) =>
    debit(name, { note: name + '/Musterstadt/' + code + ' 15.03.2026' })
  assert.equal(category(abroad('PRAXIS 1234', 'NL'), german), 'Baumarkt & Einrichtung')
  assert.equal(category(abroad('GLOBUS 1234', 'CH'), german), 'Shopping')
  assert.equal(category(abroad('GLOBUS 1234', 'DE'), german), 'Lebensmittel')
  assert.equal(category(abroad('ATM', 'IT'), german), 'Bus & Bahn')
  assert.equal(category(abroad('ATM', 'ES'), german), 'Bargeld')
  assert.equal(category(debit('ATM Milano'), german), 'Bus & Bahn')
  // Not in the purpose, which can say anything.
  assert.equal(findShop(debit('Testladen', { note: 'Praxis' }), dutch), undefined)
})
test('A payee with an account number has to have the exact name', () => {
  const s = state('DE')
  const iban = 'DE00123456780000004711'
  for (const [name, more, found] of [
    ['ACTION 1234 MUSTERSTADT', {}, true],
    ['Action GmbH & Co. KG', { iban }, true],
    ['Action Muster e.V.', { iban }, false],
    ['Action Muster e.V.', { peer: 'hash of the number' }, false],
    ['ACTION 1234 MUSTERSTADT', { iban, note: 'Kartenzahlung' }, true],
  ]) {
    const shop = findShop(debit(name, more), s)
    assert.equal(shop?.name, found ? 'Action' : undefined, name)
    // Rules and pictures from before keep their merchant.
    if (found) assert.equal(shop.id, 'action deutschland')
  }
  assert.equal(findShop(debit('ACTION 1234'), state('US')), undefined)
})
test('A change by the user applies in the same countries, an own merchant everywhere', () => {
  const s = state('DE')
  const dutch = debit('PRAXIS 1234', { note: '/Musterstadt/NL 15.03.2026' })
  const { id } = findShop(dutch, s)
  assert.equal(id, 'praxis nl')
  assert.equal(changeShop(s, id, 'Mein Baumarkt', 'Haushalt', ['Praxisladen']), id)
  assert.equal(category(dutch, s), 'Haushalt')
  assert.equal(findShop(debit('PRAXISLADEN'), s).name, 'Mein Baumarkt')
  assert.equal(category(debit('PRAXIS 1234'), s), 'Arzt & Behandlung')
  removeShop(s, id)
  assert.equal(category(dutch, s), 'Baumarkt & Einrichtung')
  learn(s, dutch, 'Wohnen')
  assert.equal(category(debit('PRAXIS 5678', { note: '/Teststadt/NL 16.03.2026' }), s), 'Wohnen')
  assert.equal(category(debit('PRAXIS 5678'), s), 'Arzt & Behandlung')
  // The name is free for a merchant of one's own, and that one goes first.
  const own = changeShop(s, null, 'Praxis', 'Gesundheit', [])
  assert.equal(own, '@praxis')
  assert.equal(findShop(dutch, s).id, own)
  assert.equal(categoryInfo(debit('Testladen Praxis'), s).cat, 'Gesundheit')
})
test('Within one country each spelling names one merchant, and each merchant has its identifier', () => {
  const { list } = shopIndex({})
  assert.equal(new Set(list.map((shop) => shop.id)).size, list.length)
  const owners = new Map()
  for (const shop of list)
    for (const spelling of shop.spellings)
      for (const country of shop.places.get(spelling) || ['']) {
        const key = spelling + '|' + country
        assert.ok(!owners.has(key), spelling + ': ' + owners.get(key) + ' and ' + shop.name)
        owners.set(key, shop.name)
        if (country) assert.match(country, /^[A-Z]{2}$/, shop.name)
      }
})
test('Letters of all languages are written with those from a to z', () => {
  for (const [text, expected] of [
    ['małpka', 'malpka'],
    ['føtex, løvbjerg', 'fotex, lovbjerg'],
    ['œuvre', 'oeuvre'],
    ['straße', 'strasse'],
    ['đuro, čačak', 'duro, cacak'],
    ['φαρμακείο, ούζο', 'farmakeio, ouzo'],
    ['ΣΚΛΑΒΕΝΙΤΗΣ'.toLowerCase(), 'sklavenitis'],
    ['хлебарница', 'hlebarnitsa'],
    ['plain text 123', 'plain text 123'],
  ])
    assert.equal(latin(text), expected)
})
test('A merchant is found with, without and instead of the marks of its letters', () => {
  const s = state('DE')
  for (const [name, writings] of [
    ['Małpka Muster', ['MALPKA MUSTER 12', 'Małpka Muster']],
    ['Brød & Kaffe', ['BROD & KAFFE', 'BROED OG KAFFE BROED & KAFFE', 'Brød & Kaffe']],
    ['Smörgås Muster', ['SMORGAS MUSTER', 'SMOERGAAS MUSTER', 'Smörgås Muster']],
    ['Φούρνος Μαρία', ['FOURNOS MARIA 0012', 'ΦΟΥΡΝΟΣ ΜΑΡΙΑ']],
    ['Пекарна Роза', ['PEKARNA ROZA', 'ПЕКАРНА РОЗА']],
  ]) {
    const id = changeShop(s, null, name, 'Lebensmittel', [])
    for (const text of writings) assert.equal(findShop(debit(text), s)?.id, id, text)
  }
  assert.equal(findShop(debit('MULLER DROGERIE'), s).name, 'Müller Drogerie')
  assert.equal(findShop(debit('OBB PERSONENVERKEHR'), s).name, 'ÖBB')
  // The kinds of shops and the search know the letters as well.
  assert.equal(category(debit('Frisør Muster'), s), 'Friseur')
  const row = debit('Małpka Φούρνος')
  for (const query of ['malpka', 'MAŁPKA', 'fournos', 'φούρνος'])
    assert.ok(matchesSearch(row, row.name, query), query)
  assert.ok(!matchesSearch(row, row.name, 'mapka'))
})
test('Transfers between own accounts are found although one bank leaves out the marks', () => {
  const s = applyBank(state(), [
    {
      ...account('a', 'PL'),
      own: 'hash of a',
      updated: '1',
      rows: [
        {
          bankId: '1',
          date: '2026-03-01',
          amount: -5000,
          name: 'Łukasz Beispiel',
          peer: 'hash of b',
        },
        { bankId: '2', date: '2026-03-10', amount: -7000, name: 'LUKASZ BEISPIEL', note: '' },
      ],
    },
    {
      ...account('b', 'PL'),
      own: 'hash of b',
      updated: '1',
      rows: [
        { bankId: '1', date: '2026-03-01', amount: 5000, name: 'Łukasz Beispiel', note: '' },
        { bankId: '2', date: '2026-03-11', amount: 7000, name: 'Łukasz Beispiel', note: '' },
      ],
    },
  ])
  assert.ok(s.rows.every((r) => r.transfer))
})
