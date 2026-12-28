// The merchants of other countries, and the names that mean something else at home.
import test from 'node:test'
import assert from 'node:assert/strict'
import { countryCodes } from '../shared/countries.mjs'
import { directory, everywhere } from '../shared/directory.mjs'
import { category, categoryInfo, learn, prepare } from '../shared/engine.mjs'
import { changeShop, findShop, normalizeShop, shopIndex } from '../shared/merchants.mjs'

const home = (country) =>
  prepare({
    accounts: [{ id: 'main', name: 'main', balance: 0, iban: country + '00123456780000004711' }],
    rows: [],
    tags: {},
    cycles: {},
  })
const debit = (name, note = '', more = {}) => ({
  name,
  note,
  amount: -1200,
  account: 'main',
  date: '2026-03-15',
  ...more,
})
const iban = 'DE00123456780000004711'

// As they stand in card statements: in capitals, without marks and with the number of the branch.
const chains = {
  AT: ['BILLA DANKT 1234: BILLA', 'HOFER 0815: Hofer', 'ASFINAG MAUT: ASFINAG', 'OEBB TICKET: ÖBB'],
  CH: ['COOP-1234 MUSTERSTADT: Coop', 'DENNER 1234 MUSTERSTADT: Denner', 'SBB CFF FFS: SBB'],
  NL: ['ALBERT HEIJN 1234: Albert Heijn', 'JUMBO 1234: Jumbo', 'NS GROEP IZ NS: NS'],
  BE: ['COLRUYT 1234: Colruyt', 'DE LIJN: De Lijn', 'SNCB MOBILE: SNCB'],
  LU: ['CACTUS 12 MUSTERSTADT: Cactus', 'CFL: CFL'],
  FR: ['CB CARREFOUR CITY: Carrefour', 'PAUL 1234: PAUL', 'SNCF INTERNET: SNCF', 'ULYS: Ulys'],
  IT: [
    'ESSELUNGA S.P.A.: Esselunga',
    'IP 12345: IP',
    "AUTOSTRADE PER L ITALIA: Autostrade per l'Italia",
  ],
  ES: ['MERCADONA MUSTERSTADT: Mercadona', 'DIA 1234: Dia', 'RENFE VIAJEROS: Renfe'],
  PT: ['PINGO DOCE: Pingo Doce', 'CONTINENTE BOM DIA: Continente', 'CP: CP', 'WORTEN: Worten'],
  GB: [
    "SAINSBURYS S/MKTS: Sainsbury's",
    'TFL TRAVEL CH: Transport for London',
    'BOOTS 1234: Boots',
  ],
  IE: ['DUNNES STORES: Dunnes Stores', 'CENTRA MUSTERSTADT: Centra', 'LUAS: Luas'],
  DK: ['FOETEX MUSTERSTADT: Føtex', 'NETTO MUSTERSTADT: Netto', 'DSB: DSB'],
  SE: ['ICA NARA: ICA', 'SYSTEMBOLAGET 1234: Systembolaget', 'SJ: SJ', 'HEMKOP: Hemköp'],
  NO: [
    'KIWI 123: KIWI',
    'REMA 1000 MUSTERSTADT: REMA 1000',
    'VY: Vy',
    'BOOTS APOTEK: Boots Apotek',
  ],
  FI: ['K-MARKET MUSTERSTADT: K-Market', 'VR: VR', 'ALKO 1234: Alko', 'PRISMA: Prisma'],
  EE: ['SELVER MUSTERSTADT: Selver', 'RIMI 1234: Rimi', 'ELRON: Elron'],
  LV: ['MAXIMA 1234: Maxima', 'DEPO DIY: Depo', 'RIGAS SATIKSME: Rīgas satiksme'],
  LT: ['IKI 1234: Iki', 'SENUKAI: Senukai', 'VIADA: Viada'],
  PL: ['ZABKA Z1234 K.1: Żabka', 'BIEDRONKA 1234: Biedronka', 'PKP INTERCITY: PKP Intercity'],
  CZ: ['ALBERT 1234: Albert', 'CESKE DRAHY: České dráhy', 'DR. MAX 1234: Dr. Max'],
  SK: ['COOP JEDNOTA: COOP Jednota', 'SLOVNAFT 1234: Slovnaft', 'NAY: NAY'],
  HU: ['CBA MUSTERSTADT: CBA', 'MAV-START: MÁV', 'MOL 1234: MOL'],
  SI: ['MERCATOR 1234: Mercator', 'PETROL 1234: Petrol', 'DARS: DARS'],
  HR: ['KONZUM P-1234: Konzum', 'TISAK 1234: Tisak', 'INA 1234: INA'],
  RO: ['MEGA IMAGE 1234: Mega Image', 'PROFI 1234: Profi', 'CFR CALATORI: CFR Călători'],
  BG: ['ФАНТАСТИКО 12: Fantastico', 'BDZ: BDZ', 'LUKOIL 1234: Lukoil'],
  GR: ['ΣΚΛΑΒΕΝΙΤΗΣ 12: Sklavenitis', 'AB VASILOPOULOS: AB Vassilopoulos', 'JUMBO 12: Jumbo'],
  CY: ['ALPHAMEGA: Alphamega', 'PETROLINA 12: Petrolina', 'PUBLIC: Public'],
  MT: ["WELBEES: Welbee's", 'TALLINJA CARD: Malta Public Transport'],
}
test('Big chains of every country are found on holiday and by those who live there', () => {
  assert.deepEqual(Object.keys(directory), [everywhere, 'DE', ...Object.keys(chains)])
  const german = home('DE')
  for (const [country, lines] of Object.entries(chains))
    for (const line of lines) {
      const [, text, name] = /^(.+): (.+)$/.exec(line)
      const abroad = debit(text, text + '/Musterstadt/' + country + ' 15.03.2026 um 12:30:45')
      assert.equal(findShop(abroad, german)?.name, name, country + ' ' + text)
      assert.equal(findShop(debit(text), home(country))?.name, name, country + ' ' + text)
    }
})
test('The same name is another merchant in another country', () => {
  for (const [name, expected] of [
    ['JUMBO 1234', { CH: 'Baumarkt & Einrichtung', NL: 'Lebensmittel', GR: 'Kinder' }],
    ['GLOBUS 1234', { CH: 'Shopping', CZ: 'Lebensmittel' }],
    ['SPEEDY 1234', { FR: 'Auto', BG: 'Sonstiges' }],
    ['TERNO 1234', { SK: 'Lebensmittel', DE: 'Sonstiges' }],
    ['PRAXIS 1234', { NL: 'Baumarkt & Einrichtung', DE: 'Arzt & Behandlung' }],
  ])
    for (const [country, cat] of Object.entries(expected))
      assert.equal(category(debit(name), home(country)), cat, name + ' ' + country)
})
test('Foreign names are no merchants at home', () => {
  const s = home('DE')
  for (const [name, note, more] of [
    ['Spar- und Bauverein Musterstadt eG', 'Miete', { iban }],
    ['Sparbank Musterstadt', 'Spar-Vertrag 4711'],
    ['Paul Muster', ''],
    ['Paul Muster', '', { iban }],
    ['Albert Muster', ''],
    ['Selver Muster', '', { iban }],
    ['Dr. Max Muster', 'Rechnung 4711'],
    ['Testladen', 'Betrag in Worten: zwölf'],
    ['Testladen', 'Paket an Post Musterstadt'],
    ['Testladen', 'Via Maistra 4/Musterstadt/CH 15.03.2026'],
    ['Iberia Muster', ''],
    ['Avis Muster e.V.', '', { iban }],
    ['DIA FOTO MUSTERSTADT', ''],
    ['VR Bank Musterstadt', '', { iban }],
    ['Kiwi Muster', ''],
    ['Zunder & Kohle Muster', ''],
    ['Normal Null Muster', ''],
  ]) {
    const found = findShop(debit(name, note, more), s)
    assert.equal(found, undefined, name + ' ' + note + ': ' + found?.name)
  }
})
test('A name with "?!" counts in all countries but the ones that follow', () => {
  // In Hungarian "bolt" is a shop.
  assert.equal(category(debit('BOLT 1234'), home('DE')), 'Taxi & Sharing')
  assert.equal(category(debit('BOLT 1234'), home('EE')), 'Taxi & Sharing')
  assert.equal(findShop(debit('BOLT 1234'), home('HU')), undefined)
  assert.equal(findShop(debit('BOLT.EU/O/1234'), home('HU')).name, 'Bolt')
  const marked = Object.values(directory).flatMap((kinds) =>
    Object.values(kinds).flatMap((list) => [...list.matchAll(/([^|;]+)\?!([^|;]*)/g)]),
  )
  assert.ok(marked.length > 10)
  const { list } = shopIndex({})
  for (const [, name, except] of marked) {
    const places = list.map((shop) => shop.places.get(normalizeShop(name))).find(Boolean)
    const left = countryCodes.filter((code) => !places.includes(code))
    assert.deepEqual(left, except.split(' ').filter(Boolean), name)
  }
})
test('An apostrophe can be missing or be a space', () => {
  const s = home('GB')
  for (const [text, name] of [
    ["SAINSBURY'S 1234", "Sainsbury's"],
    ['SAINSBURY S 1234', "Sainsbury's"],
    ['Nando’s Musterstadt', "Nando's"],
    ['NANDOS MUSTERSTADT', "Nando's"],
    ['L OCCITANE', "L'Occitane"],
  ])
    assert.equal(findShop(debit(text), s)?.name, name, text)
})
test('An ambiguous name is found behind a payment service and behind words for a card payment', () => {
  const german = home('DE')
  // The account of the service says nothing about the shop.
  const service = { iban: 'LU00123456780000004711', country: 'LU' }
  for (const [name, note, more] of [
    ['PayPal Europe S.a.r.l. et Cie S.C.A', 'PP.1234.PP/. COS, Ihr Einkauf bei COS', service],
    ['PayPal', 'Ihr Einkauf bei COS', { peer: 'hash of the number' }],
    ['Kartenzahlung', 'COS MUSTERSTADT'],
    ['VISA 1234', 'COS//Musterstadt/DE 15.03.2026'],
    ['SumUp *COS', ''],
    ['www.cos.com', ''],
  ])
    assert.equal(findShop(debit(name, note, more), german)?.name, 'COS', name + ' ' + note)
  // Elsewhere in the purpose it can be anything.
  assert.equal(findShop(debit('Testladen', 'COS'), german), undefined)
  assert.equal(findShop(debit('Kartenzahlung', 'Testladen COS'), german), undefined)
  // Without a payee, banks give the purpose alone.
  for (const [country, text, name] of [
    ['NL', 'BEA, Betaalpas JUMBO 1234,PAS123 NR:12345678', 'Jumbo'],
    ['ES', 'COMPRA TARJ. 1234XXXXXXXX5678 DIA-MUSTERSTADT', 'Dia'],
    ['FR', 'CARTE 15/03 PAUL 1234 MUSTERSTADT', 'PAUL'],
    ['SE', 'KORTKOP 260315 ICA MUSTERSTADT', 'ICA'],
    ['GB', 'CARD PAYMENT TO BOOTS 1234', 'Boots'],
  ])
    assert.equal(findShop(debit(text), home(country))?.name, name, text)
  // "1&1" is a name and not a number.
  assert.equal(findShop(debit('1&1', 'COS'), german).name, '1&1')
})
test('A category chosen for a name stays when the directory learns the merchant', () => {
  const s = home('DE')
  const paid = debit('PayPal', 'PP.1234.PP/. Monoprix, Ihr Einkauf bei Monoprix')
  const card = debit('MONOPRIX 1234', 'MONOPRIX 1234/Musterstadt/FR 15.03.2026')
  // From before, when the shop was unknown.
  s.tags.monoprix = 'Geschenke'
  assert.deepEqual(
    [paid, card].map((r) => category(r, s)),
    ['Geschenke', 'Geschenke'],
  )
  assert.equal(categoryInfo(debit('MONOPRIX PARIS'), s).match, 'Monoprix')
  // From now on the rule belongs to the merchant.
  learn(s, card, 'Haushalt')
  assert.equal(s.tags['shop:monoprix'], 'Haushalt')
  assert.deepEqual(
    [paid, card].map((r) => category(r, s)),
    ['Haushalt', 'Haushalt'],
  )
})
test('Rules that name a merchant do not find other words and towns', () => {
  for (const [name, country, expected = 'Sonstiges'] of [
    ['BAR CENTRALE VERCELLI', 'IT', 'Restaurants'],
    ['STRATOS MUSTERSTADT', 'GR'],
    ['CANVAS MUSTERSTADT', 'GB'],
    ['ZOLDSEGES BOLT', 'HU', 'Lebensmittel'],
    ['WOLTERSDORF MUSTER', 'DE'],
    ['MYFLEXBOX 1234', 'DE'],
    ['JYSKE MUSTER', 'DK'],
  ])
    assert.equal(category(debit(name), home(country)), expected, name)
  const spain = home('ES')
  assert.equal(category(debit('MUSTERWERK', 'TIPO DE CAMBIO 1,0873'), spain), 'Sonstiges')
  assert.equal(
    category(debit('cambio Musterstadt GmbH', '', { iban }), home('DE')),
    'Taxi & Sharing',
  )
  for (const [name, note] of [
    ['LIME*2 RIDES', ''],
    ['Kartenzahlung', 'LIME*RIDE 1234'],
    ['VOI SE 1234', ''],
    ['WOLT 1234', ''],
  ])
    assert.ok(
      ['Taxi & Sharing', 'Restaurants'].includes(category(debit(name, note), home('DE'))),
      name,
    )
})

// As they collect their bills.
const providers = {
  AT: [
    'Wien Energie Vertrieb GmbH & Co KG: Wien Energie',
    'VERBUND AG: Verbund',
    'A1 Telekom Austria AG: A1 Telekom Austria',
    'WIENER STAEDTISCHE Versicherung AG: Wiener Städtische',
  ],
  CH: ['Swisscom (Schweiz) AG: Swisscom', 'CSS Kranken-Versicherung AG: CSS'],
  NL: [
    'KPN B.V.: KPN',
    'Odido Netherlands B.V.: Odido',
    'VGZ Zorgverzekeraar N.V.: VGZ',
    'Vitens NV: Vitens',
  ],
  BE: ['PROXIMUS NV: Proximus', 'Luminus NV: Luminus', 'P&V Assurances: P&V'],
  LU: ['ENOVOS LUXEMBOURG S.A.: Enovos', 'POST Telecom S.A.: POST Telecom'],
  FR: [
    'EDF clients particuliers: EDF',
    'FREE: Free',
    'FREE MOBILE: Free',
    'SAUR: SAUR',
    'MAIF: MAIF',
  ],
  IT: [
    'TIM S.p.A.: TIM',
    'ENEL ENERGIA SPA: Enel',
    'HERA COMM S.P.A.: Hera',
    'WINDTRE SPA: WindTre',
  ],
  ES: [
    'TELEFONICA DE ESPANA SAU: Movistar',
    'ENDESA ENERGIA SAU: Endesa',
    'OCASO S.A. SEGUROS Y REASEGUROS: Ocaso',
  ],
  PT: ['EDP COMERCIAL: EDP', 'NOS COMUNICACOES SA: NOS', 'EPAL SA: EPAL'],
  IE: ['ELECTRIC IRELAND: Electric Ireland', 'eir: eir', 'VHI HEALTHCARE DAC: Vhi'],
  FI: ['DNA Oyj: DNA', 'Helen Oy: Helen Oy', 'LAHITAPIOLA: LähiTapiola'],
  EE: ['Telia Eesti AS: Telia', 'If P&C Insurance AS: If', 'AS Tallinna Vesi: Tallinna Vesi'],
  LV: ['SIA Tet: Tet', 'AS Latvenergo: Elektrum', 'SIA RIGAS UDENS: Rīgas ūdens'],
  LT: [
    'UAB Ignitis: Ignitis',
    'UAB Bite Lietuva: Bitė',
    'AB Lietuvos draudimas: Lietuvos draudimas',
  ],
  SK: ['Slovak Telekom, a.s.: Slovak Telekom', 'ZSE Energia, a.s.: ZSE'],
  SI: ['GEN-I, d.o.o.: GEN-I', 'Zavarovalnica Triglav, d.d.: Zavarovalnica Triglav'],
  HR: ['HEP ELEKTRA D.O.O.: HEP', 'CROATIA OSIGURANJE D.D.: Croatia osiguranje'],
  GR: ['ΔΕΗ ΑΕ: DEI', 'ΕΥΔΑΠ ΑΕ: EYDAP', 'COSMOTE: Cosmote'],
  BG: ['ЕЛЕКТРОХОЛД ПРОДАЖБИ ЕАД: Electrohold', 'ДЗИ: DZI'],
  CY: ['CYTA: Cyta', 'EPIC LTD: Epic'],
  MT: ['MELITA LIMITED: Melita', 'ARMS LTD: ARMS'],
}
test('Providers of the countries with the euro are found by their direct debits', () => {
  for (const [country, lines] of Object.entries(providers))
    for (const line of lines) {
      const [, text, name] = /^(.+): (.+)$/.exec(line)
      const r = debit(text, 'Mandat 4711', { iban: country + '00123456780000004711' })
      assert.equal(findShop(r, home(country))?.name, name, country + ' ' + text)
      // Somebody can have a home in another country.
      assert.equal(findShop(r, home('DE'))?.name, name, country + ' ' + text)
    }
})
test('More words after the short name of a provider make it another merchant', () => {
  for (const [country, name, expected] of [
    ['IT', 'HERA S.P.A.', 'Strom & Gas'],
    ['IT', 'HERA RISTORANTE', 'Restaurants'],
    ['FR', 'FREE SAS', 'Mobilfunk'],
    ['FR', 'FREE LANCE MUSTERSTADT', 'Sonstiges'],
    ['ES', 'OCASO SA', 'Versicherungen'],
    ['ES', 'OCASO BAR', 'Restaurants'],
    ['NL', 'ZIGGO BV', 'Internet & Telefon'],
    ['NL', 'ZIGGO DOME', 'Veranstaltungen'],
    ['IT', 'ENEL X WAY 1234', 'Tanken & Laden'],
    ['DE', 'HERA', 'Sonstiges'],
  ])
    assert.equal(category(debit(name), home(country)), expected, name)
  const s = home('IT')
  changeShop(s, 'hera it', 'Meine Energie', 'Strom & Gas', ['Hera'])
  assert.equal(findShop(debit('HERA SPA'), s)?.name, 'Meine Energie')
  assert.equal(findShop(debit('HERA RISTORANTE'), s), undefined)
})
test('The words of each language tell the connection at home from a mobile plan', () => {
  for (const [country, name, note, expected] of [
    ['FR', 'ORANGE', 'Livebox Fibre', 'Internet & Telefon'],
    ['FR', 'ORANGE', 'Forfait mobile', 'Mobilfunk'],
    ['FR', 'ORANGE', 'Facture 4711', 'Mobilfunk'],
    ['IT', 'TIM', 'ADSL casa', 'Internet & Telefon'],
    ['NL', 'KPN', 'Glasvezel december', 'Internet & Telefon'],
    ['NL', 'Ziggo', 'Factuur 4711', 'Internet & Telefon'],
    ['FI', 'DNA', 'Laajakaista', 'Internet & Telefon'],
    ['PT', 'MEO', 'Carregamento telemovel', 'Mobilfunk'],
  ])
    assert.equal(category(debit(name, note), home(country)), expected, name + ' ' + note)
})
