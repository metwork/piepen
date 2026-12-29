// Banks without a field for the payee write it into the text of the booking.
import test from 'node:test'
import assert from 'node:assert/strict'
import { categoryInfo, contracts, paymentKey, prepare } from '../shared/engine.mjs'
import { payeeInText } from '../shared/payee-in-text.mjs'
import { spokenIn } from '../shared/shop-words.mjs'
import { download } from './download.mjs'

const today = '2026-12-28'
// Without anybody on the other side the bank repeats the purpose.
const booking = (note, more) => ({
  account: 'main',
  date: '2026-12-01',
  amount: -2500,
  name: note,
  note,
  ...more,
})
const state = (rows, more) =>
  prepare({
    accounts: [{ id: 'main', name: 'Girokonto', kind: 'Girokonto', balance: 0, country: 'FR' }],
    rows,
    tags: {},
    cycles: {},
    plans: {},
    ...more,
  })
// Half a year of a payment, the latest one first.
const months = ['DECEMBRE', 'NOVEMBRE', 'OCTOBRE', 'SEPTEMBRE', 'AOUT', 'JUILLET']
const monthly = (textOf, more) =>
  months.map((name, i) =>
    booking(textOf(name, 48213377 - 7919 * i), {
      date: `2026-${12 - i}-05`.replace(/-(\d)-/, '-0$1-'),
      ...more,
    }),
  )

test('The payee stands between how somebody paid and all kinds of numbers', () => {
  for (const [text, payee] of [
    // Cards
    ['CARTE 12/03/26 TESTLADEN CB*1234', 'TESTLADEN'],
    ['PAIEMENT PAR CARTE X1234 TESTLADEN LYON 12/03', 'TESTLADEN LYON'],
    ['CARTE 12/03/26 A LA BONNE TABLE CB*1234', 'A LA BONNE TABLE'],
    ['TESTLADEN CARTE 12/03/26 9,99 EUR', 'TESTLADEN'],
    ['Kartenzahlung Bäckerei Muster 12.03.2026 08:15', 'Bäckerei Muster'],
    ['Bezahlung Karte MC/000001234POS 1234 K001 12.12. 23:59TESTLADEN\\\\WIEN\\1', 'TESTLADEN'],
    ['POSC 12MAR TESTLADEN DUBLIN', 'TESTLADEN DUBLIN'],
    ['Card Payment to Testladen on 12 Mar', 'Testladen'],
    ['COMPRA TARJ. 5402XXXXXXXX1234 TESTLADEN-MADRID', 'TESTLADEN-MADRID'],
    ['PAGO MOVIL EN TESTLADEN, MADRID ES, TARJ. :*123456', 'TESTLADEN'],
    ['TESTLADEN ROMA Carta N. ***** 123 Data operazione 06/11/26', 'TESTLADEN ROMA'],
    ['Pag. del 06/11/26 ora 12:34 presso: TESTLADEN Carta N ***** 123', 'TESTLADEN'],
    ['BEA, Google Pay CCV*Testladen,PAS123 NR:AB1234, 12.03.26/12:30 UTRECHT', 'Testladen'],
    ['PIRKUMS 424242******4242 28.10.24 13:37 22.99 EUR (111111) TESTLADEN', 'TESTLADEN'],
    ['(..1234) 2026-01-02 09:32 Testladen\\Poordi 3\\Tallinn\\10156     ESTEST', 'Testladen'],
    ['ΑΓΟΡΑ ΜΕ ΚΑΡΤΑ TESTLADEN', 'TESTLADEN'],
    [
      'BETALING MET DEBETKAART NUMMER 1234 56XX XXXX 1234 TESTLADEN LEUVEN 12/03/2026 BANCONTACT',
      'TESTLADEN LEUVEN',
    ],
    [
      'PAGAMENTO CONTACTLESS NEL PAESE MASTERCARD DEL 12/03/2026 CARTA *1234 DI EUR 9,99 TESTLADEN',
      'TESTLADEN',
    ],
    ['TESTLADEN >AMSTERDAM 12.03.2026 12U30 KV005 A1B2C3 MCC:5411', 'TESTLADEN'],
    ['COMPRA 1234 TESTLADEN CONTACTLESS LISBOA PT', 'TESTLADEN'],
    ['TESTLADEN 1234 K1 12.03. UM 12:30', 'TESTLADEN'],
    ['EC-Kartenzahlung TESTLADEN//Musterstadt/DE 2026-12-03T12:30:00', 'TESTLADEN'],
    ['CNC TESTLADEN 12/03 1', 'TESTLADEN'],
    ['CARTE 12/03/26 PIZZERIA NUMERO UNO CB*1234', 'PIZZERIA NUMERO UNO'],
    // Debits
    ['PRLV SEPA TESTFIRMA 1234567890', 'TESTFIRMA'],
    ['PRELEVEMENT EUROPEEN 1234567890 DE: TESTFIRMA SA ID: FR00ZZZ123456', 'TESTFIRMA SA'],
    ['Addebito diretto disposto a favore di Testfirma S.P.A. MANDATO 1234', 'Testfirma S.P.A.'],
    [
      'SEPA Incasso algemeen Incassant: NL00ZZZ123456780000 Naam: Testfirma B.V. Machtiging: 1',
      'Testfirma B.V.',
    ],
    ['TESTFIRMA SEPA DD', 'TESTFIRMA'],
    ['EUROPESE DOMICILIËRING VAN TESTFIRMA NV MANDAAT NUMMER : 1234', 'TESTFIRMA NV'],
    ['ADEUDO A SU CARGO N 2026123456789 TESTFIRMA', 'TESTFIRMA'],
    ['SEPA-BASISLASTSCHRIFT Testfirma GmbH SVWZ+Rechnung 1234', 'Testfirma GmbH'],
    // Transfers
    ['SEPA-Überweisung an Alex Beispiel', 'Alex Beispiel'],
    ['Payment from Alex Beispiel', 'Alex Beispiel'],
    ['VIREMENT EN VOTRE FAVEUR DE TESTFIRMA', 'TESTFIRMA'],
    ['Transferencia De Testfirma, Concepto Nomina', 'Testfirma'],
    ['TRF P/ Alex Beispiel', 'Alex Beispiel'],
    ['TRF. P/O ALEX BEISPIEL', 'ALEX BEISPIEL'],
    ['*MOBI ALEX BEISPIEL', 'ALEX BEISPIEL'],
    ['VIREMENT SEPA EMIS /MOTIF LOYER /BEN ALEX BEISPIEL /REFDO /REFBEN', 'ALEX BEISPIEL'],
    ['VIR EUROPEEN EMIS LOGITEL POUR: ALEX BEISPIEL 12 34 BQ 1234 MOTIF: LOYER', 'ALEX BEISPIEL'],
    [
      'INSTANTOVERSCHRIJVING IN EURO VAN REKENING BE00 1234 5678 9012 BIC TESTBE2X TESTFIRMA NV MEDEDELING : LOON',
      'TESTFIRMA NV',
    ],
    ['Auftraggeber: Testfirma GmbH Buchungstext: Gehalt Dezember', 'Testfirma GmbH'],
    ['HAI INVIATO UN BONIFICO A Alex Beispiel - cena', 'Alex Beispiel'],
    [
      '/TRTP/SEPA OVERBOEKING/IBAN/NL00TEST0123456789/NAME/Testfirma B.V./REMI/Dank',
      'Testfirma B.V.',
    ],
  ])
    assert.equal(payeeInText(text), payee, text)
})

test('A text that names nobody stays as it is', () => {
  for (const text of [
    'Alex Beispiel',
    'Testladen 24',
    // Only how somebody paid
    'Kartenzahlung',
    'VISA-Abrechnung 12/2026',
    'Mastercard Abrechnung Dezember',
    'VIREMENT INTERNE',
    'Direct debit returned',
    'Apple Pay Top-Up by *1234',
    'PAYMENT RECEIVED - THANK YOU',
    'PAIEMENT SUR TERMINAL TESTLADEN',
    'Mobi Musterstadt',
    'CNC Technik Muster',
    // The bank itself
    'Kontoabschluss 31.12.2026',
    'Entgelt Kartenzahlung',
    'Transfer fee',
    'CARTE RETRAIT DAB 12/03 LYON',
    'GEA, Betaalpas Geldmaat Teststraat 1,PAS123 NR:123456, 12.03.26/12:30 UTRECHT',
    'Auszahlung Karte MC/000001234AUTOMAT 00012345 K001 31.12. 23:59',
    // One piece is no masked card.
    '1x Testladen Becher, 2x Testladen Teller     KAUF 12.12.2026',
  ])
    assert.equal(payeeInText(text), '', text)
})

test('What the bank charges or pays out is recognized without a payee', () => {
  const rows = [
    booking('Kontofuehrungsentgelt'),
    booking('Auszahlung Karte MC/000001234AUTOMAT 00012345 K001 31.12. 23:59'),
    booking('RETRAIT DAB 12/03 LYON CARTE 1234'),
  ]
  const s = state(rows)
  assert.deepEqual(
    rows.map((r) => [r.name === r.note, categoryInfo(r, s).cat]),
    [
      [true, 'Bankgebühren'],
      [true, 'Bargeld'],
      [true, 'Bargeld'],
    ],
  )
})

test('The name of a month is no part of the payee', () => {
  for (const language of Object.keys(spokenIn)) {
    const format = new Intl.DateTimeFormat(language, { month: 'long', timeZone: 'UTC' })
    for (let month = 0; month < 12; month++) {
      const name = format.format(Date.UTC(2026, month, 15))
      const text = `Dauerauftrag Testladen ${name} 2026`
      assert.equal(payeeInText(text), 'Testladen', language + ': ' + text)
    }
  }
  assert.equal(payeeInText('LOYER MARS'), 'LOYER')
  assert.equal(payeeInText('Transferencia Alex Beispiel alquiler mayo'), 'Alex Beispiel alquiler')
  // Some are first names or belong to a shop.
  assert.equal(payeeInText('Bonifico Beispiel Marco'), 'Beispiel Marco')
  assert.equal(payeeInText('CARTE 12/03/26 CAFE DE MARS CB*1234'), 'CAFE DE MARS')
})

test('The payee becomes the name of the booking, and the text stays its purpose', () => {
  const text = 'CARTE 12/03/26 TESTLADEN CB*1234'
  const held = [booking(text, { pending: true })]
  const accounts = [{ id: 'main', name: 'Girokonto', balance: 0, pending: held }]
  const s = state([booking(text), booking(text, { name: 'Musterwerk' })], { accounts })
  const names = () => [...s.rows, ...s.accounts[0].pending].map((r) => r.name)
  assert.deepEqual(names(), ['TESTLADEN', 'Musterwerk', 'TESTLADEN'])
  assert.ok(s.rows.every((r) => r.note === text))
  // The server compares its reservations with what the bank sends next.
  assert.equal(held[0].name, text)
  const [first] = s.accounts[0].pending
  prepare(s)
  assert.deepEqual(names(), ['TESTLADEN', 'Musterwerk', 'TESTLADEN'])
  assert.equal(s.accounts[0].pending[0], first)
})

test('Payments that are only a text make a contract with a category', () => {
  for (const [textOf, name, cat, amount = -2500] of [
    [(m, n) => 'PRLV SEPA SALLE DE SPORT MUSTER ' + n, 'SALLE DE SPORT MUSTER', 'Sport'],
    [
      (m, n) => `CARTE 05/12/26 SALLE DE SPORT MUSTER CB*${n % 10000}`,
      'SALLE DE SPORT MUSTER',
      'Sport',
    ],
    [(m) => 'VIR SEPA LOYER ' + m, 'LOYER', 'Miete'],
    [(m) => 'VIR SEPA TESTFIRMA SALAIRE ' + m, 'TESTFIRMA SALAIRE', 'Gehalt', 250000],
  ]) {
    const s = state(monthly(textOf, { amount }))
    const found = contracts(s, today)
    assert.deepEqual(
      found.map((c) => [c.name, c.cat, c.rows.length]),
      [[name, cat, 6]],
    )
  }
})

test('A sync brings the same texts again and knows their bookings, also without its cache', async () => {
  const bank = (count) => async (path) =>
    path.endsWith('/balances')
      ? {
          balances: [{ balance_type: 'CLBD', balance_amount: { currency: 'EUR', amount: '9.00' } }],
        }
      : {
          transactions: Array.from({ length: count }, () => ({
            booking_date: today,
            credit_debit_indicator: 'DBIT',
            transaction_amount: { currency: 'EUR', amount: '4.50' },
            remittance_information: ['CARTE 12/03/26', 'TESTLADEN CB*1234'],
          })),
        }
  const load = (count, old) =>
    download(bank(count), { id: 'main', uid: '1', name: 'A' }, old, today)
  const first = await load(2)
  assert.equal(first.rows[0].name, 'CARTE 12/03/26 TESTLADEN CB*1234')
  const saved = state(structuredClone(first.rows).map((r) => ({ ...r, account: 'main' })))
  assert.deepEqual(
    saved.rows.map((r) => r.name),
    ['TESTLADEN', 'TESTLADEN'],
  )
  const ids = (rows) => rows.map((r) => r.bankId).sort()
  const again = await load(3, { ...first, rows: saved.rows })
  assert.equal(again.rows.length, 3)
  assert.ok(ids(first.rows).every((id) => ids(again.rows).includes(id)))
})

// Data of the version before, in which the whole text was the name.
const older = (rows, more) => state(rows, { shopSchema: 11, ...more })

test('Rules that were learned for a text go on with the payee in it', () => {
  const rows = [
    booking('PRLV SEPA TESTFIRMA 1234567890'),
    booking('VIR SEPA LOYER MARS', { amount: 70000 }),
    booking('VIR SEPA LOYER AVRIL', { amount: -80000 }),
    booking('Alex Beispiel'),
    // The rule stands for how somebody paid. The user chose it at one of the two.
    booking('PAIEMENT CB 0503 TESTLADEN CARTE 1234', { cat: 'Haushalt' }),
    booking('PAIEMENT CB 0603 MUSTERWERK CARTE 1234'),
    // Nobody is named here, so the rule stays as well.
    booking('VIREMENT 1234567'),
    booking('VIREMENT 1234568 DE MUSTERHILFE'),
  ]
  const tags = {
    'prlv sepa testfirma': 'Versicherungen',
    'vir sepa loyer mars|+': 'Mieteinnahmen',
    'vir sepa loyer avril': 'Miete',
    'alex beispiel': 'Geschenke',
    'paiement cb': 'Haushalt',
    virement: 'Spenden',
    'shop:own:1': 'Shopping',
  }
  const s = older(rows, { tags })
  assert.deepEqual(
    { ...s.tags },
    {
      testfirma: 'Versicherungen',
      'loyer|+': 'Mieteinnahmen',
      loyer: 'Miete',
      'alex beispiel': 'Geschenke',
      testladen: 'Haushalt',
      virement: 'Spenden',
      musterhilfe: 'Spenden',
      'shop:own:1': 'Shopping',
    },
  )
  assert.equal(s.shopSchema, 12)
  assert.deepEqual(
    rows.map((r) => categoryInfo(r, s).cat),
    [
      'Versicherungen',
      'Mieteinnahmen',
      'Miete',
      'Geschenke',
      'Haushalt',
      'Sonstiges',
      'Spenden',
      'Spenden',
    ],
  )
})

test('Contracts that were known by a text go on with the payee in it', () => {
  const gym = monthly((m, n) => 'PRLV SEPA STUDIO MUSTER ' + n)
  const rent = monthly((m) => 'VIR SEPA LOYER ' + m, { amount: -80000 })
  const extra = booking('Alex Beispiel', { contractId: 'prlv sepa studio muster|-1' })
  const s = older([...gym, ...rent, extra], {
    cycles: { 'prlv sepa studio muster|-1': 1, 'vir sepa loyer decembre|-1': 1 },
    plans: {
      'prlv sepa studio muster|-1': { title: 'Studio', cat: 'Sport' },
      'vir sepa loyer decembre|-1': {
        title: 'Wohnung',
        cat: 'Miete',
        source: { name: 'VIR SEPA LOYER DECEMBRE', account: 'main', amount: -80000 },
        start: '2026-07-05',
        amount: 80000,
      },
    },
    mergedContracts: { 'alt|-1': 'prlv sepa studio muster|-1' },
    separateContracts: [['prlv sepa studio muster|-1', 'vir sepa loyer decembre|-1']],
    excludedPayments: [JSON.stringify(['prlv sepa studio muster|-1', '2027-01-05']), 'broken'],
    dismissedDebits: [JSON.stringify(['prlv sepa studio muster|-1', '2026-06-05'])],
  })
  assert.deepEqual(
    contracts(s, today).map((c) => [c.id, c.name, c.cat, c.manual, c.rows.length]),
    [
      ['loyer|-1', 'Wohnung', 'Miete', true, 6],
      ['studio muster|-1', 'Studio', 'Sport', true, 7],
    ],
  )
  assert.equal(s.plans['loyer|-1'].source.name, 'LOYER')
  assert.deepEqual(s.mergedContracts, { 'alt|-1': 'studio muster|-1' })
  assert.deepEqual(s.separateContracts, [['studio muster|-1', 'loyer|-1']])
  const [, studio] = contracts(s, today)
  assert.deepEqual(s.excludedPayments, [paymentKey(studio, '2027-01-05'), 'broken'])
  assert.deepEqual(s.dismissedDebits, [paymentKey(studio, '2026-06-05')])
})

test('A series keeps its name, and nobody gets a contract that stood for several payees', () => {
  const series = monthly((m, n) => 'PRELEVEMENT ' + n + ' DE: TESTFIRMA', { amount: -3500 })
  const other = monthly((m, n) => 'PRELEVEMENT ' + n + ' DE: MUSTERWERK', { amount: -900 })
  const first = 'prelevement|-1|2026-07-05|-3500'
  const s = older([...series, ...other], {
    cycles: { [first]: 1, 'prelevement|-1': 0 },
    plans: { [first]: { title: 'Police' } },
  })
  assert.deepEqual({ ...s.cycles }, { 'testfirma|-1|2026-07-05|-3500': 1, 'prelevement|-1': 0 })
  assert.deepEqual(
    contracts(s, today).map((c) => c.name),
    ['Police', 'MUSTERWERK'],
  )
})

test('The rules and contracts only move once', () => {
  const s = older([booking('PRLV SEPA TESTFIRMA 1234567890')])
  s.tags['prlv sepa testfirma'] = 'Versicherungen'
  s.rows.push(booking('PRLV SEPA TESTFIRMA 1234567891'))
  prepare(s)
  assert.equal(s.rows[1].name, 'TESTFIRMA')
  assert.deepEqual(Object.keys(s.tags), ['prlv sepa testfirma'])
})
