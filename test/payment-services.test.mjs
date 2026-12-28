import test from 'node:test'
import assert from 'node:assert/strict'
import { needsReview, trainClassifier, trainingStats } from '../shared/classifier.mjs'
import {
  category,
  categoryInfo,
  insightBase,
  learn,
  partnerKey,
  partnerName,
  payeeName,
  paymentContracts,
  prepare,
  unusual,
  yearReview,
} from '../shared/engine.mjs'
import { payee } from '../shared/payees.mjs'
import { serviceOf } from '../shared/payment-services.mjs'

const paypal = 'PayPal Europe S.a.r.l. et Cie S.C.A'
const purpose = (shop) => `1234567890123/PP.1234.PP/. ${shop}, Ihr Einkauf bei ${shop}`
const booking = (name, note = '', more) => ({
  name,
  note,
  amount: -1200,
  account: 'main',
  date: '2026-03-15',
  ...more,
})
// A purchase through PayPal. Without a shop the purpose leaves a gap where its name belongs.
const pay = (shop = '', more) => booking(paypal, purpose(shop), more)
// A purchase by card. The payment service of the shop collects the money.
const time =
  'DE 15.03.2026 um 12:30:45 Uhr 12345678/123456/ECTL/ 12345/12345/0/1234 REF 12345/123456'
const card = (shop, more) => booking('Adyen N.V.', shop + '/Musterweg 1/Musterstadt/' + time, more)
const state = (rows = [], more) => prepare({ balance: 0, rows, tags: {}, cycles: {}, ...more })

test('The shop behind PayPal is read from every form of the purpose', () => {
  const s = state()
  for (const [note, shop] of [
    [purpose('Testladen'), 'Testladen'],
    ['1234567890123 PP.1234.PP . Testladen, Ihr Einkauf bei Testladen', 'Testladen'],
    ['1234567890123/. Testladen, Ihr Einkauf bei Testladen', 'Testladen'],
    ['. Testladen, Ihr Einkauf bei Testladen/ABBUCHUNG VOM PAYPAL-KONTO', 'Testladen'],
    ['Ihr Einkauf bei Testladen, Artikel-12', 'Testladen'],
    // Banks cut long purposes off and break them into lines.
    ['1234567890123/PP.1234.PP/. Musikhaus Muster Inc., Ihr Einkau', 'Musikhaus Muster Inc.'],
    ['1234567890123/PP.1234.PP/. Musikhaus\n Muster, Ihr  Einkauf bei Mus', 'Musikhaus Muster'],
    ['1234567890123/PP.1234.PP/. Muster, Lena, Ihr Einkauf bei Muster, Lena', 'Muster, Lena'],
    [
      'mandatereference:A1,creditorid:LU00ZZZ0,remittanceinformation:' + purpose('Testladen'),
      'Testladen',
    ],
    ['remittanceinformation:. Musikhaus Muster, Ihr Einkauf bei Mus', 'Musikhaus Muster'],
    // These name no shop.
    ['1234567890123/PP.1234.PP/. , Ihr Einkauf bei', ''],
    ['1234567890123/PP.1234.PP/. ....., Ihr Einkauf bei .....', ''],
    ['PP.1234.PP/ABBUCHUNG VOM PAYPAL-KONTO', ''],
    ['', ''],
    [undefined, ''],
  ])
    assert.equal(payee(booking(paypal, note), s), shop, note)
  // A shop of the directory is also found in other words.
  assert.equal(payee(booking('Klarna Bank AB (publ)', 'Rechnung ZALANDO 12'), s), 'Zalando')
  assert.equal(payee(booking('Testladen', purpose('Musterwerk')), s), 'Testladen')
})

test('The purpose of a card payment starts with the shop', () => {
  const s = state()
  for (const [note, shop] of [
    ['Testladen/Musterweg 1/Musterstadt/' + time, 'Testladen'],
    ['Musikhaus Muster/Musterstadt/' + time, 'Musikhaus Muster'],
    // Some banks leave out a space or write the date in another way.
    ['Testladen/Musterweg 1/Musterst/DEU15.03.2026 um 12:30:45 Uhr', 'Testladen'],
    ['Testladen 12/ Musterstadt/DE 15-03-2026T12:30:45  Folgenr. 001', 'Testladen 12'],
    ['Testladen//Musterstadt/DE 15-03-2026T12:30:45  Folgenr. 001', 'Testladen'],
    ['mandatereference:A/1,creditorid:,remittanceinformation:Testladen/Ort/' + time, 'Testladen'],
    // A slash or a time alone is no card payment.
    ['Testladen/Musterstadt', ''],
    ['Rechnung 12/2026/vom 15.03.2026', ''],
    ['Auszahlung DE 15.03.2026 um 12:30:45 Uhr', ''],
    ['/Musterweg 1/Musterstadt/' + time, ''],
  ])
    for (const name of ['Adyen N.V.', 'SumUp', 'SG VR Payment GmbH'])
      assert.equal(payee(booking(name, note), s), shop, note)
  assert.equal(payee(booking('Musterwerk', card('Testladen').note), s), 'Musterwerk')
})

test('A name only counts as a payment service if it names no shop', () => {
  for (const name of [
    paypal,
    'PAYPAL',
    'PayPal (Europe) S.à r.l. et Cie, S.C.A.',
    'PayPal (Europe) S.a.r.l. et Cie., S.C.A. 22-24 Boulevard Royal, L-2449 Luxembourg',
  ])
    assert.equal(serviceOf(name), 'paypal', name)
  assert.equal(serviceOf('Klarna Bank AB (publ)'), 'klarna')
  assert.equal(serviceOf('Unzer E-Com GmbH'), 'unzer')
  for (const name of ['SG VR Payment GmbH', 'VR-Payment', 'vr-payment'])
    assert.equal(serviceOf(name), 'vr-payment', name)
  for (const name of [
    'PAYPAL *TESTLADEN',
    'SumUp *Kiosk 12',
    'PayPal-Testladen',
    'Paypalast',
    'SG Musterstadt',
    'VR Bank Musterstadt',
    '',
  ])
    assert.equal(serviceOf(name), '', name)
})

test('A category chosen behind PayPal applies to its shop only', () => {
  const s = state()
  learn(s, pay('Testladen'), 'Bekleidung')
  assert.deepEqual(
    [
      pay('Testladen'),
      booking('PayPal', '. TESTLADEN, Ihr Einkauf bei TESTLADEN/ABBUCHUNG VOM PAYPAL-KONTO'),
      // The same shop paid directly or by card.
      booking('Testladen'),
      card('Testladen 1234'),
      pay('Musterwerk'),
      card('Musterwerk'),
      pay(),
    ].map((r) => category(r, s)),
    [...Array(4).fill('Bekleidung'), ...Array(3).fill('Sonstiges')],
  )
  assert.deepEqual({ ...s.tags }, { testladen: 'Bekleidung' })
  learn(s, pay('Testladen'), '')
  assert.deepEqual({ ...s.tags }, {})
})

test('Bookings that name no shop share a rule in every spelling of the service', () => {
  const s = state()
  learn(s, pay(), 'Shopping')
  assert.deepEqual(
    [pay(), booking('PayPal'), pay('Testladen'), booking('Klarna Bank AB')].map((r) =>
      category(r, s),
    ),
    ['Shopping', 'Shopping', 'Sonstiges', 'Sonstiges'],
  )
  // Agreeing with the general category settles them the same way, and only them.
  learn(s, booking('PayPal'), '')
  assert.ok(needsReview(pay(), s))
  learn(s, pay(), 'Sonstiges')
  assert.deepEqual(
    [pay(), booking('PayPal'), pay('Testladen')].map((r) => needsReview(r, s)),
    [false, false, true],
  )
})

test('A refund says nothing about the purchases at a known shop', () => {
  const s = state()
  const refund = pay('Zalando SE', { amount: 1200 })
  learn(s, refund, 'Shopping')
  assert.equal(category(refund, s), 'Shopping')
  assert.equal(category(pay('Zalando SE'), s), 'Bekleidung')
  learn(s, pay('Zalando SE'), 'Geschenke')
  assert.equal(category(booking('Zalando'), s), 'Geschenke')
})

test('The former rule for everything behind PayPal becomes one for each shop', () => {
  const chosen = (shop, cat, more) => pay(shop, { cat, ...more })
  const rows = [
    chosen('Testladen', 'Elektronik', { date: '2026-01-05' }),
    chosen('Testladen', 'Haushalt', { date: '2026-02-05' }),
    pay('Testladen', { date: '2026-03-05' }),
    pay('Musterwerk'),
    pay(),
    // Neither a choice for one booking only nor a refund makes a rule.
    chosen('Studio Muster', 'Sport', { noTraining: true }),
    pay('Studio Muster'),
    chosen('Testfirma', 'Erstattungen', { amount: 1200 }),
    pay('Testfirma'),
    // The shop has a rule already, or its own place in the directory.
    chosen('Testdienst', 'Urlaub'),
    pay('Testdienst'),
    chosen('Netflix', 'Geschenke'),
    pay('Netflix'),
  ]
  const tags = {
    [paypal.toLowerCase()]: 'Bekleidung',
    'paypal|-1': 'Sonstiges',
    testdienst: 'Bildung',
    'paypal *kiosk': 'Lebensmittel',
  }
  const s = state(rows, { shopSchema: 5, tags })
  const rules = {
    testladen: 'Haushalt',
    testdienst: 'Bildung',
    'paypal *kiosk': 'Lebensmittel',
  }
  assert.deepEqual({ ...s.tags }, rules)
  assert.deepEqual(
    s.rows.filter((r) => !r.cat).map((r) => category(r, s)),
    ['Haushalt', 'Sonstiges', 'Sonstiges', 'Sonstiges', 'Sonstiges', 'Bildung', 'Streaming'],
  )
  // What the user chose for a booking stays.
  assert.equal(category(s.rows[0], s), 'Elektronik')
  // It happens once. A rule chosen later for the bookings without a shop stays.
  learn(s, pay(), 'Shopping')
  assert.deepEqual({ ...prepare(structuredClone(s)).tags }, { ...rules, paypal: 'Shopping' })
})

test('A payment service that never names a shop keeps its rule', () => {
  const s = state([pay('Testladen'), booking('Klarna Bank AB', 'Rechnung 12')], {
    shopSchema: 5,
    tags: { 'klarna bank ab': 'Shopping', 'klarna bank ab|1': 'Einnahmen', paypal: 'Urlaub' },
  })
  assert.deepEqual({ ...s.tags }, { klarna: 'Shopping', 'klarna|1': 'Einnahmen' })
  assert.equal(category(s.rows[1], s), 'Shopping')
})

test('The version that only knew the shops behind PayPal left the other rules broad', () => {
  const rows = [
    // Settled by that version. Since then the user may have changed the rule again.
    pay('Testladen', { cat: 'Elektronik' }),
    pay(),
    card('Musterwerk', { cat: 'Haushalt' }),
    card('Musterwerk'),
    card('Testfirma'),
    booking('SG VR Payment GmbH', 'Rechnung 12'),
  ]
  const tags = { paypal: 'Shopping', adyen: 'Bekleidung', 'sg vr payment gmbh': 'Urlaub' }
  const s = state(rows, { shopSchema: 6, tags })
  assert.deepEqual(
    { ...s.tags },
    { paypal: 'Shopping', musterwerk: 'Haushalt', 'vr-payment': 'Urlaub' },
  )
  assert.deepEqual(
    s.rows.map((r) => category(r, s)),
    ['Elektronik', 'Shopping', 'Haushalt', 'Haushalt', 'Sonstiges', 'Urlaub'],
  )
  assert.equal(s.shopSchema, 10)
})

test('A category for income that applied to payments as well is left to money received', () => {
  const rows = ['Lena Muster', 'Jonas Muster', 'Testfirma'].flatMap((name) => [
    booking(name, '', { amount: 1200 }),
    booking(name),
  ])
  // What was agreed for one direction only or chosen for a known shop stays.
  const others = {
    testfirma: 'Urlaub',
    'alex beispiel|1': 'Einnahmen',
    'alex beispiel|-1': 'Sonstiges',
    'shop:rewe': 'Einnahmen',
  }
  const tags = { 'lena muster': 'Einnahmen', 'jonas muster': 'Zuschuss', ...others }
  const labels = { Zuschuss: { parent: 'Einnahmen' } }
  const s = state(rows, { shopSchema: 7, tags, labels })
  assert.deepEqual(
    s.rows.map((r) => category(r, s)),
    ['Einnahmen', 'Sonstiges', 'Zuschuss', 'Sonstiges', 'Urlaub', 'Urlaub'],
  )
  const moved = { 'lena muster|+': 'Einnahmen', 'jonas muster|+': 'Zuschuss' }
  assert.deepEqual({ ...s.tags }, { ...others, ...moved })
  // It happens once. The user can still choose it for a payment.
  learn(s, s.rows[1], 'Einnahmen')
  assert.equal(category(prepare(structuredClone(s)).rows[1], s), 'Einnahmen')
})

test('The model learns from the shops and never from the payment service', () => {
  const rows = []
  for (let i = 0; i < 15; i++) {
    const suffix = ' ' + String.fromCharCode(97 + i).repeat(4)
    rows.push(pay('Naturkost' + suffix, { cat: 'Lebensmittel' }))
    rows.push(booking('Radstation' + suffix, '', { cat: 'Mobilität' }))
  }
  const s = state(rows)
  assert.deepEqual(trainingStats(s), { count: 30, merchants: 30, categories: 2 })
  // Without a shop there is nothing to learn, and paid directly it is the same shop.
  s.rows.push(pay('', { cat: 'Shopping' }), booking('Naturkost aaaa', '', { cat: 'Lebensmittel' }))
  assert.deepEqual(trainingStats(s), { count: 31, merchants: 30, categories: 2 })
  s.rows.push(pay('Naturkost Nord'), pay('Radstation Nord'), pay())
  const { predictions } = trainClassifier(s)
  assert.deepEqual(
    predictions.map(([i, { cat }]) => [i, cat]),
    [
      [32, 'Lebensmittel'],
      [33, 'Mobilität'],
    ],
  )
})

test('Lists and analyses go by the shop while contracts keep the payment service', () => {
  const s = state()
  const names = (r) => [payeeName(r, s), partnerName(r, s)]
  assert.deepEqual(names(pay('Testladen GmbH')), ['testladen', paypal.toLowerCase()])
  assert.deepEqual(names(booking('Testladen GmbH')), ['testladen', 'testladen'])
  assert.deepEqual(names(pay('Netflix')), ['Netflix', 'Netflix'])
  assert.deepEqual(names(pay()), ['paypal', paypal.toLowerCase()])
  assert.deepEqual(names(booking('PayPal')), ['paypal', 'paypal'])
  // Another key would lose what was set for existing contracts.
  assert.equal(partnerKey(pay('Testladen'), s), paypal.toLowerCase() + '|-1')
  assert.equal(categoryInfo(pay('Testladen'), s).cat, 'Sonstiges')
})

test('Analyses count every shop behind PayPal on its own', () => {
  const today = '2026-12-15'
  const months = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11']
  const s = state([
    ...months.flatMap((m, i) => [
      booking('Gehalt', '', { date: `2026-${m}-01`, amount: 300000 }),
      // Different days, so nothing of it looks like a contract.
      pay('Musterwerk', { date: `2026-${m}-${10 + ((i * 7) % 17)}`, amount: -2000 - i * 90 }),
    ]),
    pay('Musterwerk', { date: '2026-12-10', amount: -30000 }),
    // Two shops at the same price are no double debit, twice the same shop is.
    pay('Testladen', { date: '2026-12-08', amount: -4500 }),
    pay('Testfirma', { date: '2026-12-08', amount: -4500 }),
    pay('Testfirma', { date: '2026-12-09', amount: -4500 }),
    pay('', { date: '2026-12-11', amount: -9900 }),
  ])
  const base = insightBase(s, today, paymentContracts(s, today))
  const { high, doubled, fresh } = unusual(base)
  assert.deepEqual(
    high.map(({ r, partner }) => [payee(r, s), partner]),
    [['Musterwerk', true]],
  )
  assert.deepEqual(
    doubled.map((pair) => pair.map((r) => payee(r, s))),
    [['Testfirma', 'Testfirma']],
  )
  assert.deepEqual(
    fresh.map(({ name, total }) => [name, total]),
    [
      ['testfirma', 9000],
      ['testladen', 4500],
    ],
  )
  assert.deepEqual(
    yearReview(base, 2026).merchants.map(({ name, entries }) => [name, entries.length]),
    [
      ['musterwerk', 12],
      ['paypal', 1],
      ['testfirma', 2],
      ['testladen', 1],
    ],
  )
})
