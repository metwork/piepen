// The words that say what kind of shop somebody paid, in all languages.
import test from 'node:test'
import assert from 'node:assert/strict'
import { categoryInfo, labelNames } from '../shared/engine.mjs'
import { latin } from '../shared/letters.mjs'
import { shopWords, spokenIn } from '../shared/shop-words.mjs'

const state = (country) => ({
  accounts: [{ id: 'a', country }],
  rows: [],
  tags: {},
  plans: {},
  labels: {},
})
const paid = (name, more = {}) => ({ name, note: '', amount: -900, account: 'a', ...more })
const found = (name, country, more) => categoryInfo(paid(name, more), state(country)).cat
const entries = Object.entries(shopWords).flatMap(([language, categories]) =>
  Object.entries(categories).flatMap(([cat, list]) =>
    list.split(', ').map((item) => ({
      cat,
      term: item.replace('?', ''),
      countries: spokenIn[language].split(' '),
      local: item.endsWith('?'),
    })),
  ),
)

test('Every word leads to its category, also in capital letters without marks', () => {
  assert.deepEqual(Object.keys(shopWords), Object.keys(spokenIn))
  const labels = labelNames(state('DE'))
  for (const { cat, term, countries, local } of entries) {
    assert.ok(labels.includes(cat), cat)
    // Words without a "?" count everywhere.
    for (const country of local ? countries : [...countries, 'XX'])
      for (const name of [term, latin(term.toLowerCase()).toUpperCase() + ' MUSTER 1234'])
        assert.equal(found(name, country), cat, name + ' in ' + country)
  }
})
test('A word with another meaning elsewhere only counts for purchases in its countries', () => {
  for (const [name, country, cat] of [
    ['KAPPER JANSEN', 'NL', 'Friseur'],
    ['Glacier du Port', 'FR', 'Restaurants'],
    ['BAR CENTRALE', 'IT', 'Restaurants'],
    ['ABC 1234 BUDAPEST', 'HU', 'Lebensmittel'],
  ]) {
    assert.equal(found(name, country), cat, name)
    assert.equal(found(name, 'DE'), 'Sonstiges', name)
    // The text of the payment names the country as well.
    assert.equal(found(name, 'DE', { note: name + '/Musterstadt/' + country + ' 15.03.2026' }), cat)
    // It can be the surname of somebody who gets a transfer. A purpose can say anything.
    assert.equal(found(name, country, { iban: country + '00123456780000004711' }), 'Sonstiges')
    assert.equal(found('Alex Beispiel', country, { note: name }), 'Sonstiges')
  }
  // The answer follows the country, not the first question.
  const row = paid('KAPPER JANSEN')
  assert.equal(categoryInfo(row, state('DE')).cat, 'Sonstiges')
  assert.equal(categoryInfo(row, state('BE')).cat, 'Friseur')
})
test('Several words, joined words and the reference count as well', () => {
  for (const [name, cat] of [
    ['STAZIONE DI SERVIZIO MUSTER', 'Tanken & Laden'],
    ['Salle de Sport Muster', 'Sport'],
    ['PETROL STATION 12', 'Tanken & Laden'],
    ['PetrolStation 12', 'Tanken & Laden'],
    ['Auberge de Jeunesse', 'Urlaub'],
    ['Auberge Muster', 'Restaurants'],
    ['STADSBAKKERIJ MUSTER', 'Lebensmittel'],
    ['Lounasravintola Muster', 'Restaurants'],
    ['ΨΑΡΟΤΑΒΕΡΝΑ', 'Restaurants'],
    ['Clinique Vétérinaire', 'Tierarzt'],
    ['Eläinklinikka Muster', 'Tierarzt'],
    ['City Bike Rental', 'Taxi & Sharing'],
    ['Cipőbolt', 'Bekleidung'],
    ['TAXA 4711 KOBENHAVN', 'Sonstiges'],
  ])
    assert.equal(found(name, 'DE'), cat, name)
  assert.equal(found('Kartenzahlung', 'DE', { note: 'BOULANGERIE MUSTER 1234' }), 'Lebensmittel')
  assert.equal(found('BOULANGERIE MUSTER', 'DE', { amount: 900 }), 'Einnahmen')
  const info = categoryInfo(paid('FOURNOS 12'), state('GR'))
  assert.deepEqual(info, { cat: 'Lebensmittel', match: 'FOURNOS', term: 'Φούρνος', exact: true })
})
test('Only German words may contain a typo', () => {
  assert.equal(found('Apohtheke', 'DE'), 'Apotheke')
  assert.equal(found('Boulangrie', 'FR'), 'Sonstiges')
})
