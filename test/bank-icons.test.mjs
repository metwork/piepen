import test from 'node:test'
import assert from 'node:assert/strict'
import { countryCodes } from '../shared/countries.mjs'
import { banks, bankSlug } from '../web/bank-list.mjs'
import { bankFiles } from '../web/bank-files.mjs'
import { isIcon } from './icon-file.mjs'

test('Bank names find their own icon before broader patterns', () => {
  for (const [name, slug] of [
    ['Sparkasse KölnBonn', 'sparkasse'],
    ['Landesbank Berlin - Berliner Sparkasse', 'sparkasse'],
    ['Hamburger Sparkasse', 'haspa'],
    ['Volksbank Mittelhessen', 'vr'],
    ['Raiffeisenbank im Hochtaunus', 'vr'],
    ['VR Bank Nürnberg', 'vr'],
    ['Sparda-Bank Berlin', 'sparda'],
    ['comdirect bank', 'comdirect'],
    ['Commerzbank', 'commerzbank'],
    ['Santander Consumer Bank', 'santander'],
    ['Openbank', 'openbank'],
    ['ING', 'ing'],
    ['Volkswagen Bank', 'volkswagen-bank'],
    ['Deutsche Bank', 'deutsche-bank'],
    ['Deutsche Kreditbank', 'dkb'],
    ['easybank', 'barclays'],
    ['Revolut', 'revolut'],
    ['Edekabank', 'vr'],
    ['Genossenschaftsbank München', 'vr'],
    ['Spar- und Kreditbank Hammah', 'vr'],
    ['VR-MainBank', 'vr'],
    ['VSK Goch-Kevelaer-Weeze', 'sparkasse'],
    ['Bremer LB', 'nord-lb'],
    ['DAB BNP Paribas', 'dab'],
    ['Fürst Fugger Privatbank', 'fugger-bank'],
  ])
    assert.equal(bankSlug(name), slug, name)
  assert.equal(bankSlug('Ingolstädter Bank'), undefined)
  assert.equal(bankSlug('Unbekannte Bank'), undefined)
  assert.equal(bankSlug('DZ BANK'), undefined)
})
test('A bank gets the icon of its own country', () => {
  for (const [name, country, slug] of [
    ['Raiffeisenbank Musterstadt', 'DE', 'vr'],
    ['Raiffeisenbank Musterstadt', 'AT', 'raiffeisen'],
    ['Postbank', 'DE', 'postbank'],
    ['Postbank', 'BG', 'postbank-bg'],
    ['UniCredit Bank', 'DE', 'hypovereinsbank'],
    ['UniCredit Bank', 'SK', 'unicredit'],
    ['Sparkasse', 'IT', 'sparkasse-bozen'],
    ['Sparkasse', 'FI', undefined],
    ['Revolut', 'MT', 'revolut'],
    ["Caisse d'épargne Bretagne", 'FR', 'caisse-epargne'],
    ['Caixa Turís'.normalize('NFD'), 'ES', 'cajamar'],
  ])
    assert.equal(bankSlug(name, country), slug, name + ' ' + country)
  for (const { slug, countries = '' } of banks)
    for (const code of countries.split(' ').filter(Boolean))
      assert.ok(countryCodes.includes(code), slug + ' ' + code)
})
test('Every shipped icon belongs to a listed bank and exists', () => {
  assert.equal(new Set(banks.map((b) => b.slug)).size, banks.length)
  for (const [slug, look] of Object.entries(bankFiles)) {
    assert.ok(
      banks.some((b) => b.slug === slug),
      slug,
    )
    assert.ok(['full', 'padded'].includes(look))
    assert.ok(isIcon('banks/' + slug), slug)
  }
})
