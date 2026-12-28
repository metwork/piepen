import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { findShop, shopIndex, shopSlug } from '../shared/merchants.mjs'
import { providers, providerSlug } from '../web/payment-providers.mjs'
import { embeddedLogos } from '../scripts/logos.mjs'
import { brandLogos } from '../web/logos.mjs'
import { shopFiles } from '../web/shop-files.mjs'
import { shopSites } from '../scripts/shop-sites.mjs'
import { isIcon } from './icon-file.mjs'

const directory = shopIndex({ tags: {}, cycles: {}, rows: [], accounts: [], plans: {} }).list

test('Merchant websites name merchants of the directory', () => {
  const shared = Object.values(Object.groupBy(directory, (s) => s.name)).filter((g) => g.length > 1)
  const names = new Set(directory.map((s) => s.name))
  // Countries can have different merchants of the same name. These stand under their identifiers.
  for (const shops of shared) {
    names.delete(shops[0].name)
    for (const { id } of shops) names.add(id)
  }
  assert.ok(names.has('jumbo ch') && names.has('jumbo nl'))
  for (const name of Object.keys(shopSites)) assert.ok(names.has(name), name)
  const slugs = [...Object.keys(shopSites).map(shopSlug), ...providers.map((p) => p.slug)]
  assert.equal(new Set(slugs).size, slugs.length)
  assert.equal(shopSlug("Domino's Pizza"), 'dominos-pizza')
  assert.equal(shopSlug('Müller Drogerie'), 'mueller-drogerie')
})
test('Payment services are found in booking names', () => {
  for (const [name, slug] of [
    ['PayPal Europe S.a.r.l. et Cie S.C.A', 'paypal'],
    ['Klarna Bank AB', 'klarna'],
    ['SUMUP *BAECKEREI', 'sumup'],
    ['Stripe Payments Europe', 'stripe'],
    ['Riverty GmbH', 'riverty'],
    ['SQ *BAECKEREI', 'square'],
  ])
    assert.equal(providerSlug(name), slug, name)
  assert.equal(providerSlug('REWE Markt'), undefined)
})
test('Common payees are found without false matches', () => {
  for (const [name, shop] of [
    ['AOK Bayern', 'AOK'],
    ['Rundfunk ARD, ZDF, DRadio', 'Rundfunkbeitrag'],
    ['DHL Paket GmbH', 'DHL'],
    ['TK Maxx Berlin', 'TK Maxx'],
    ['DKV Mobility Services', undefined],
    ['GLS Gemeinschaftsbank', undefined],
  ])
    assert.equal(findShop({ name, note: '' }, {})?.name, shop, name)
})
test('The app only loads the drawn logos of merchants without an icon', () => {
  const hasIcon = (name) => Object.hasOwn(shopFiles, shopSlug(name))
  assert.deepEqual(Object.keys(brandLogos).filter(hasIcon), [])
  assert.deepEqual(
    Object.keys(embeddedLogos).filter((name) => !hasIcon(name)),
    [],
  )
  const names = new Set(directory.map((s) => s.brand))
  for (const name of Object.keys({ ...brandLogos, ...embeddedLogos }))
    assert.ok(names.has(name), name)
})
test('Every shipped merchant icon is listed and exists', () => {
  const slugs = new Set([...Object.keys(shopSites).map(shopSlug), ...providers.map((p) => p.slug)])
  for (const [slug, look] of Object.entries(shopFiles)) {
    assert.ok(slugs.has(slug), slug)
    assert.ok(['full', 'padded'].includes(look))
    assert.ok(isIcon('shops/' + slug), slug)
  }
  const files = readdirSync(new URL('../web/shops/', import.meta.url))
  assert.equal(files.length, Object.keys(shopFiles).length)
})
