import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import { shopIndex, shopSlug } from '../shared/merchants.mjs'
import { providers, providerSlug } from '../web/payment-providers.mjs'
import { shopFiles } from '../web/shop-files.mjs'
import { shopSites } from '../scripts/shop-sites.mjs'

const directory = shopIndex({ tags: {}, cycles: {}, rows: [], accounts: [], plans: {} }).list

test('Merchant websites name merchants of the directory', () => {
  const names = new Set(directory.map((s) => s.name))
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
  const index = shopIndex({})
  for (const [name, shop] of [
    ['AOK Bayern', 'AOK'],
    ['Rundfunk ARD, ZDF, DRadio', 'Rundfunkbeitrag'],
    ['DHL Paket GmbH', 'DHL'],
    ['TK Maxx Berlin', 'TK Maxx'],
    ['DKV Mobility Services', undefined],
    ['GLS Gemeinschaftsbank', undefined],
  ])
    assert.equal(index.lookup({ name, note: '' })?.name, shop, name)
})
test('Every shipped merchant icon is listed and exists', () => {
  const slugs = new Set([...Object.keys(shopSites).map(shopSlug), ...providers.map((p) => p.slug)])
  for (const [slug, look] of Object.entries(shopFiles)) {
    assert.ok(slugs.has(slug), slug)
    assert.ok(['full', 'padded'].includes(look))
    assert.ok(existsSync(new URL('../web/shops/' + slug + '.png', import.meta.url)), slug)
  }
  const files = readdirSync(new URL('../web/shops/', import.meta.url))
  assert.equal(files.length, Object.keys(shopFiles).length)
})
