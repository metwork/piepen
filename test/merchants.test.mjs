import test from 'node:test'
import assert from 'node:assert/strict'
import {
  paymentTitle,
  shopIndex,
  changeShop,
  findShop,
  removeShop,
  setShopCategory,
  setShopImage,
} from '../shared/merchants.mjs'
import {
  category,
  categoryInfo,
  learn,
  prepare,
  applyBank,
  changeLabel,
  parentOf,
  labelNames,
  cycleKey,
} from '../shared/engine.mjs'
import { embeddedLogos } from '../scripts/logos.mjs'

const state = () => prepare({ balance: 0, rows: [], tags: {}, cycles: {} })
const debit = (name, note = '') => ({
  name,
  note,
  amount: -1200,
  account: 'main',
  date: '2026-03-15',
})
test('Every local shop resolves to its own record and an existing category', () => {
  const s = state(),
    { list } = shopIndex(s)
  assert.ok(list.length >= 500)
  const labels = labelNames(s)
  for (const shop of list) {
    // Some names only count in some countries.
    for (const country of [...shop.places.values()][0] || [undefined])
      assert.equal(findShop({ ...debit(shop.name), country }, s), shop, shop.name)
    assert.ok(labels.includes(shop.cat), shop.cat)
  }
  for (const name of ["McDonald's", 'Anthropic', 'OpenAI', 'Spotify', 'REWE', 'Netflix']) {
    assert.ok(embeddedLogos[name][1].startsWith('M'))
  }
})
test('Processors, different spellings and specific services use broad categories', () => {
  const s = state()
  for (const [name, note, display, cat] of [
    ['McDonald’s 01234 München DE', '', "McDonald's", 'Restaurants'],
    ['SUMUP *MC DONALDS', '', "McDonald's", 'Restaurants'],
    ['Klarna Bank AB', 'KAUF BEI REWE 334', 'REWE', 'Lebensmittel'],
    ['PAYPAL *SPOTIFY', '', 'Spotify', 'Streaming'],
    ['AMZN PRIME VIDEO DE', '', 'Amazon Prime Video', 'Streaming'],
    ['UBER *EATS', '', 'Uber Eats', 'Restaurants'],
    ['STRIPE', 'ANTHROPIC *CLAUDE SUB', 'Anthropic', 'Digitale Dienste'],
    ['GitHub Copilot', '', 'GitHub Copilot', 'Digitale Dienste'],
    ['Lidl Connect', '', 'Lidl Connect', 'Mobilfunk'],
    ['ALDI SUED', '', 'ALDI Süd', 'Lebensmittel'],
  ]) {
    const r = debit(name, note)
    assert.equal(findShop(r, s).name, display)
    assert.equal(category(r, s), cat)
    assert.equal(r.name, name)
  }
  assert.equal(findShop(debit('Nordmann'), s), undefined)
  assert.equal(category({ ...debit('REWE', 'Gehalt'), amount: 200000 }, s), 'Gehalt')
})
test('Merchant corrections stay separate across payments via the same provider', () => {
  const s = state(),
    r = debit('PayPal', 'Spotify Premium')
  learn(s, r, 'Freizeit')
  assert.equal(category(debit('SPOTIFY LTD'), s), 'Freizeit')
  assert.equal(category(debit('PayPal', 'OpenAI'), s), 'Digitale Dienste')
  assert.equal(category({ ...r, cat: 'Gaming' }, s), 'Gaming')
  assert.equal(category({ ...r, transfer: true }, s), 'Umbuchung')
})
test('Custom names and aliases work retroactively, survive serialization and leave contract IDs intact', () => {
  let s = state()
  const r = debit('SumUp *Musterhaus'),
    key = cycleKey(r)
  assert.equal(findShop(r, s), undefined)
  // The category of the merchant also replaces what was learned for the name before.
  learn(s, r, 'Freizeit')
  assert.equal(category(r, s), 'Freizeit')
  changeShop(s, null, 'Mein Markt', 'Lebensmittel', ['Musterhaus'])
  assert.equal(category(r, s), 'Lebensmittel')
  assert.equal(cycleKey(r), key)
  s = prepare(JSON.parse(JSON.stringify(s)))
  assert.equal(findShop(r, s).name, 'Mein Markt')
  assert.throws(() => changeShop(s, null, 'Anderer Markt', 'Lebensmittel', ['REWE']))
  assert.throws(() => changeShop(s, null, 'PayPal', 'Lebensmittel', []))
  removeShop(s, findShop(r, s).id)
  assert.equal(findShop(r, s), undefined)
  const a = debit('Anthropic'),
    id = findShop(a, s).id
  changeShop(s, id, 'Mein Claude', 'Bildung', ['Claude.ai'])
  assert.equal(category(a, s), 'Bildung')
  assert.equal(findShop(a, s).brand, 'Anthropic')
  removeShop(s, id)
  assert.equal(category(a, s), 'Digitale Dienste')
})
test('A category alone makes the same rule as all the settings of a merchant and checks no names', () => {
  const [s, other] = [state(), state()]
  const r = debit('Anthropic')
  const { id, name, aliases } = findShop(r, s)
  s.tags['shop:' + id] = 'Freizeit'
  setShopCategory(s, id, 'Bildung')
  changeShop(other, id, name, 'Bildung', aliases)
  assert.deepEqual(s.shops, other.shops)
  assert.deepEqual([category(r, s), Object.keys(s.tags)], ['Bildung', []])
  // Names that belong to another merchant by now do not stand in the way.
  const own = changeShop(s, null, 'Testladen', 'Lebensmittel', ['Testmarkt'])
  s.shops = { ...s.shops, '@other': { name: 'Testmarkt', cat: 'Kino', aliases: ['Testladen'] } }
  assert.throws(() => changeShop(s, own, 'Testladen', 'Kino', ['Testmarkt']))
  setShopCategory(s, own, 'Kino')
  assert.deepEqual(s.shops[own], { name: 'Testladen', cat: 'Kino', aliases: ['Testmarkt'] })
})
test('A picture of the user makes no rule, stays with its merchant and goes with it', () => {
  let s = state()
  const r = debit('Anthropic')
  const { id } = findShop(r, s)
  setShopImage(s, id, 'data:,a')
  assert.ok(!findShop(r, s).edited)
  assert.equal(category(r, s), 'Digitale Dienste')
  // A new merchant tells its id, so that its picture can follow, and keeps it under another name.
  const own = changeShop(s, null, 'Testladen', 'Lebensmittel', [])
  assert.equal(findShop(debit('Testladen'), s).id, own)
  setShopImage(s, own, 'data:,b')
  assert.equal(changeShop(s, own, 'Musterwerk', 'Lebensmittel', []), own)
  s = prepare(JSON.parse(JSON.stringify(s)))
  assert.deepEqual(s.shopImages, { [id]: 'data:,a', [own]: 'data:,b' })
  setShopImage(s, id, '')
  assert.deepEqual(s.shopImages, { [own]: 'data:,b' })
  removeShop(s, own)
  assert.deepEqual(s.shopImages, {})
})
test('Bank MCC is a fallback and never overrides a confirmed category or merchant', () => {
  const s = state(),
    r = { ...debit('XYZ'), mcc: '5462' }
  assert.ok(categoryInfo(r, s).mcc)
  assert.equal(category(r, s), 'Lebensmittel')
  assert.equal(category({ ...r, mcc: 5814 }, s), 'Restaurants')
  assert.equal(category({ ...r, name: 'Netflix' }, s), 'Streaming')
  assert.equal(category({ ...r, cat: 'Fitness' }, s), 'Fitness')
  assert.equal(category({ ...r, mcc: '0000' }, s), 'Sonstiges')
})
test('Renamed built-ins preserve user decisions and bank refresh preserves merchant settings', () => {
  const s = prepare({
    balance: 0,
    tags: { a: 'Lieferdienste', anthropic: 'KI & Software' },
    cycles: {},
    rows: [{ ...debit('A'), cat: 'Musik & Streaming' }],
  })
  assert.equal(s.tags.a, 'Restaurants')
  assert.equal(s.tags.anthropic, 'Digitale Dienste')
  assert.equal(s.rows[0].cat, 'Streaming')
  changeLabel(s, '', 'Test', { parent: '' })
  changeShop(s, null, 'Muster', 'Test', [])
  changeLabel(s, 'Test', 'Eigene', { parent: '' })
  applyBank(s, [
    { id: 'bank', updated: '2026-03-15', balance: 0, rows: [{ ...debit('Muster'), bankId: '1' }] },
  ])
  assert.equal(
    category(
      s.rows.find((r) => r.bankId === '1'),
      s,
    ),
    'Eigene',
  )
})

test('Shortened food stand descriptors work without weakening short-word matching', () => {
  const s = state()
  const r = debit('VISA SUMUP *TEST ASIA IMBIS', 'NR XXXX KAUFUMSATZ Apple Pay')
  assert.equal(categoryInfo(r, s).match, 'IMBIS')
  assert.equal(category({ ...r, ml: { cat: 'Shopping', score: 0.99 } }, s), 'Restaurants')
  assert.equal(category(debit('Kartenzahlung', 'Asia-Imbis'), s), 'Restaurants')
  assert.equal(category(debit('SUMUP *SIMBIS'), s), 'Sonstiges')
  assert.equal(category({ ...r, cat: 'Lebensmittel' }, s), 'Lebensmittel')
  assert.equal(paymentTitle(r.name), 'Test Asia Imbis')
  assert.equal(paymentTitle('VISA SUMUP *'), 'VISA SUMUP *')
})

test('Savings, donations, taxes, cash and energy have their own categories', () => {
  const s = state()
  for (const [name, expected] of [
    ['Trade Republic Bank GmbH', 'Sparen'],
    ['Musterbank ETF Sparplan', 'Sparen'],
    ['Forderverein Musterhilfe - Arbeitsgem. fur Nachbarn', 'Mitgliedschaft'],
    ['NABU.Landesverband Musterland', 'Spenden'],
    ['Spende Musterhilfe', 'Spenden'],
    ['Finanzamt München', 'Steuern & Abgaben'],
    ['Rundfunk ARD, ZDF, DRadio', 'Rundfunkbeitrag'],
    ['Geldautomat Sparkasse', 'Bargeld'],
    ['Bargeldlose Zahlung', 'Sonstiges'],
    ['YELLO STROM GMBH', 'Strom & Gas'],
    ['Naturstrom AG', 'Strom & Gas'],
    ['Stadtwerke Musterstadt', 'Strom & Gas'],
    ['Muster Energie GmbH', 'Strom & Gas'],
    ['Drogerie Muster', 'Drogerie'],
    ['dm Drogerie', 'Drogerie'],
    ['Waschsalon Muster', 'Haushalt'],
    ['Kita Sonnenschein', 'Kinderbetreuung'],
    ['D.MUSTER TIERAERZTIN', 'Tierarzt'],
    ['Tierärztliche Klinik Muster', 'Tierarzt'],
    ['Hautärztin Dr. Muster', 'Arzt & Behandlung'],
    ['Kindergartenstr. 5', 'Sonstiges'],
    ['Namecheap', 'Hosting & Server'],
  ])
    assert.equal(category(debit(name), s), expected, name)
  assert.equal(category({ ...debit('XYZ'), mcc: '6011' }, s), 'Bargeld')
  // Interest is income, never savings; a cash deposit is no withdrawal.
  assert.equal(category({ name: 'Tagesgeld Zinsen', amount: 500 }, s), 'Kapitalerträge')
  assert.equal(category({ name: 'Bargeldeinzahlung', amount: 500 }, s), 'Bargeldeinzahlung')
})
test('Income, housing, mobility and health use their subcategories', () => {
  const s = state()
  for (const [name, note, amount, expected] of [
    ['Familienkasse', 'Kindergeld', 25500, 'Kindergeld'],
    ['Bundesagentur fuer Arbeit', '', 90000, 'Staatliche Leistungen'],
    ['Deutsche Rentenversicherung', 'Rente 01/27', 120000, 'Rente & Pension'],
    ['Musterbank', 'Dividende ETF', 1200, 'Kapitalerträge'],
    ['Max Muster', 'Miete Januar', -80000, 'Miete'],
    ['Musterbank', 'Baufinanzierung Rate', -90000, 'Baufinanzierung'],
    ['Santander Consumer Bank', 'Kreditrate', -25000, 'Kredit'],
    ['ARD ZDF Deutschlandradio Beitragsservice', '', -1836, 'Rundfunkbeitrag'],
    ['DB Vertrieb GmbH', '', -5800, 'Bus & Bahn'],
    ['Aral Station 1234', '', -6000, 'Tanken & Laden'],
    ['VISA SB TANK 1234', '', -6000, 'Tanken & Laden'],
    ['SB-Tank Musterstadt', '', -6000, 'Tanken & Laden'],
    ['Free Now', '', -1500, 'Taxi & Sharing'],
    ['EasyPark', '', -300, 'Auto'],
    ['Zalando SE', '', -4999, 'Bekleidung'],
    ['MediaMarkt', '', -19900, 'Elektronik'],
    ['McFIT', '', -2990, 'Sport'],
    ['Thalia', '', -1500, 'Bücher & Zeitungen'],
    ['Musikschule Muster', '', -6000, 'Schule & Förderung'],
    ['Fressnapf', '', -2500, 'Futter & Tierbedarf'],
  ])
    assert.equal(category({ name, note, amount }, s), expected, name)
  // A payment is never income-only: outgoing interest stays out of capital gains.
  assert.notEqual(
    category({ name: 'Musterbank', note: 'Zinsen', amount: -500 }, s),
    'Kapitalerträge',
  )
  assert.equal(parentOf(s, 'Tanken & Laden'), 'Mobilität')
  assert.ok(labelNames(s).includes('Strom & Gas'))
})
test('The dues of a club are a membership unless the payment says what it is for', () => {
  const s = state()
  for (const [name, note, expected] of [
    ['TSV Musterstadt', 'Mitgliedsbeitrag 2026', 'Mitgliedschaft'],
    ['TSV Musterstadt e.V.', 'Beitrag 2026', 'Mitgliedschaft'],
    ['Muster eV', 'Jahresbeitrag', 'Mitgliedschaft'],
    ['Muster', 'MITGLIEDSBEITRAEGE', 'Mitgliedschaft'],
    ['Muster', 'Mitgl.-Beitrag', 'Mitgliedschaft'],
    ['Tennisclub Muster', 'Vereinsbeitrag', 'Mitgliedschaft'],
    ['Sportverein Musterstadt', '', 'Mitgliedschaft'],
    ['Gewerkschaft Muster', '', 'Mitgliedschaft'],
    ['Vereinte Dienstleistungsgewerkschaft', '', 'Mitgliedschaft'],
    // Their names contain words of other categories.
    ['Eisenbahn- und Verkehrsgewerkschaft', '', 'Mitgliedschaft'],
    ['Gewerkschaft Nahrung-Genuss-Gaststätten', '', 'Mitgliedschaft'],
    ['Fitnessstudio Muster', 'Mitgliedsbeitrag', 'Sport'],
    ['McFIT', 'Mitgliedschaft', 'Sport'],
    // Gyms often charge under the name of their company.
    ['RSG Group GmbH', 'Mitgliedsbeitrag', 'Sport'],
    ['Yogastudio Muster', 'Mitgliedschaft', 'Sport'],
    ['Muster Krankenversicherung', 'Mitgliedsbeitrag', 'Versicherungen'],
    ['Muster BKK', 'Mitgliedsbeitrag', 'Versicherungen'],
    ['Meine Krankenkasse', 'Beitrag', 'Versicherungen'],
    ['ADAC e.V.', 'Mitgliedsbeitrag', 'Auto'],
    ['Auto Club Europa e.V.', 'Beitrag', 'Auto'],
    // These only look alike. A "Bauverein" lets flats, and BKK is also the airport of Bangkok.
    ['Alex Beispiel', 'wie vereinbart', 'Sonstiges'],
    ['Muster Vereinsbank', '', 'Sonstiges'],
    ['Bankverein Muster', '', 'Sonstiges'],
    ['Bauverein Muster', 'Nutzungsgebühr', 'Sonstiges'],
    ['Bau-Verein Muster', '', 'Sonstiges'],
    ['Bau- und Sparverein Muster', '', 'Sonstiges'],
    ['Muster', 'Mitgliedsnummer 4711', 'Sonstiges'],
    ['Muster GmbH', 'Beitrag 2026', 'Sonstiges'],
    ['Muster e.V.', 'Elternbeitrag', 'Sonstiges'],
    ['MUSTER SHOP BKK', '', 'Sonstiges'],
  ])
    assert.equal(category(debit(name, note), s), expected, name + ' ' + note)
  assert.equal(parentOf(s, 'Mitgliedschaft'), 'Freizeit')
  // The reason below the category shows whole words.
  for (const word of ['Mitgliedsbeiträge', 'Vereinsbeitrag'])
    assert.equal(categoryInfo(debit('Muster', word + ' 2026'), s).match, word)
  assert.equal(
    category({ name: 'Sportverein Muster', note: 'Honorar', amount: 20000 }, s),
    'Einnahmen',
  )
  for (const [mcc, expected] of [
    ['8641', 'Mitgliedschaft'],
    ['7230', 'Friseur'],
    ['7298', 'Drogerie'],
  ])
    assert.equal(category({ ...debit('XYZ'), mcc }, s), expected, mcc)
  assert.equal(category(debit('Klier'), s), 'Friseur')
  assert.equal(category(debit('Rituals'), s), 'Drogerie')
})
test('Dues and donations to the same payee are told apart', () => {
  const s = state()
  const listed = (cat) => shopIndex(s).list.flatMap((shop) => (shop.cat === cat ? shop.name : []))
  const charities = listed('Spenden')
  // The friends of a pool or a library are a club as well.
  const clubs = [...listed('Mitgliedschaft'), 'Förderverein Hallenbad', 'Förderverein Bücherei']
  const parties =
    'CDU;CSU;SPD;FDP;AfD;Bündnis 90;Partei Die Linke;Volt Deutschland;Bündnis Sahra Wagenknecht'
  for (const name of parties.split(';'))
    assert.equal(category(debit(name), s), 'Mitgliedschaft', name)
  assert.ok(charities.includes('UNICEF'))
  for (const name of [...clubs, ...charities])
    for (const [note, expected] of [
      ['', charities.includes(name) ? 'Spenden' : 'Mitgliedschaft'],
      ['Mitgliedsbeitrag 2026', 'Mitgliedschaft'],
      ['Fördermitglied 4711', 'Mitgliedschaft'],
      ['Beitrag 2026', 'Mitgliedschaft'],
      ['Spende', 'Spenden'],
      ['Spende, Ihr Beitrag für Kinder', 'Spenden'],
      ['Mitgliedsbeitrag und Spende', 'Mitgliedschaft'],
    ])
      assert.equal(category(debit(name, note), s), expected, name + ' ' + note)
  assert.equal(category(debit('Alex Beispiel', 'Beitrag Geschenk'), s), 'Geschenke')
  // Incoming money never pays for a membership.
  for (const [name, note, expected] of [
    ['Förderverein Muster', 'Honorar', 'Einnahmen'],
    ['Alex Beispiel', 'Geschenk Mitgliedschaft', 'Geschenke'],
  ])
    assert.equal(category({ name, note, amount: 20000 }, s), expected, name)
  // The card code of a club or charity only decides without a hint as well.
  for (const [mcc, note, expected] of [
    ['8641', '', 'Mitgliedschaft'],
    ['8641', 'Spende', 'Spenden'],
    ['8398', '', 'Spenden'],
    ['8398', 'Mitgliedsbeitrag', 'Mitgliedschaft'],
  ])
    assert.equal(category({ ...debit('Testladen', note), mcc }, s), expected, mcc + ' ' + note)
  // The reason names the word that decided, otherwise the payee.
  assert.deepEqual(categoryInfo(debit('NABU', 'Mitgliedsbeitrag 2026'), s), {
    cat: 'Mitgliedschaft',
    match: 'Mitgliedsbeitrag',
    byWording: true,
  })
  assert.ok(categoryInfo(debit('NABU'), s).shop)
  // A category chosen for the payee applies to all its payments.
  changeShop(s, 'nabu', 'NABU', 'Spenden', [])
  assert.equal(category(debit('NABU', 'Mitgliedsbeitrag 2026'), s), 'Spenden')
})
test('Merged built-ins keep assignments, colors and subcategories in older data', () => {
  const s = prepare({
    balance: 0,
    shopSchema: 1,
    tags: { a: 'Domains' },
    cycles: {},
    plans: { p: { cat: 'Geschenke' } },
    shops: { '@x': { name: 'X', cat: 'Domains', aliases: [] } },
    labels: {
      Geschenke: { parent: '', color: '#112233' },
      Feste: { parent: 'Geschenke' },
      Domains: { parent: '', color: '#445566' },
      Projekte: { parent: 'Domains' },
    },
    rows: [
      { ...debit('A'), cat: 'Geschenke' },
      { ...debit('B'), cat: 'Haushalt' },
      { ...debit('C'), ml: { cat: 'Domains', score: 0.9 } },
    ],
  })
  assert.deepEqual(
    [s.rows[0].cat, s.rows[1].cat, s.rows[2].ml.cat, s.tags.a, s.plans.p.cat, s.shops['@x'].cat],
    [
      'Geschenke',
      'Haushalt',
      'Hosting & Server',
      'Hosting & Server',
      'Geschenke',
      'Hosting & Server',
    ],
  )
  assert.deepEqual(
    s.labels,
    Object.assign(Object.create(null), {
      Geschenke: { parent: 'Lifestyle', color: '#112233' },
      Spenden: { parent: 'Finanzen', color: '#112233' },
      Feste: { parent: 'Lifestyle' },
      Projekte: { parent: 'Lifestyle' },
    }),
  )
  // A category created later under a former name is the user's own.
  changeLabel(s, '', 'Domains', { parent: '' })
  s.rows[0].cat = 'Domains'
  prepare(s)
  assert.equal(s.rows[0].cat, 'Domains')
})

test('Older data moves to the new main categories and keeps own placements', () => {
  const s = prepare({
    balance: 0,
    shopSchema: 2,
    tags: { a: 'Sparen & Anlegen', b: 'Lebensmittel' },
    cycles: {},
    plans: { p: { cat: 'Einkommen' } },
    labels: {
      'Haus & Wohnung': { parent: '', color: '#112233' },
      Haushalt: { parent: 'Haus & Wohnung', color: '#445566' },
      Streaming: { parent: 'Hobby' },
      Hobby: { parent: '' },
      Garten: { parent: 'Haus & Wohnung' },
      Kinder: { parent: 'Alltag' },
      Domains: { parent: '' },
    },
    rows: [
      { ...debit('A'), cat: 'Haus & Wohnung' },
      { ...debit('B'), cat: 'Domains' },
    ],
  })
  assert.deepEqual(
    [s.tags.a, s.tags.b, s.plans.p.cat, s.rows[0].cat, s.rows[1].cat],
    ['Sparen', 'Lebensmittel', 'Einnahmen', 'Wohnen', 'Domains'],
  )
  assert.deepEqual(
    { ...s.labels },
    {
      Haushalt: { parent: 'Wohnen', color: '#445566' },
      Streaming: { parent: 'Hobby' },
      Hobby: { parent: '' },
      Garten: { parent: 'Wohnen' },
      Kinder: { parent: '' },
      Domains: { parent: '' },
      Wohnen: { parent: '', color: '#112233' },
    },
  )
  const mains = labelNames(s).filter((n) => !parentOf(s, n) && n !== 'Hobby' && n !== 'Domains')
  assert.deepEqual(
    mains.sort((a, b) => a.localeCompare(b, 'de')),
    [
      'Drogerie',
      'Einnahmen',
      'Essen & Trinken',
      'Finanzen',
      'Freizeit',
      'Gesundheit',
      'Haustiere',
      'Kinder',
      'Lifestyle',
      'Mobilität',
      'Sonstiges',
      'Sparen',
      'Versicherungen',
      'Wohnen',
    ],
  )
})

test('Folded subcategories move to their broader category once', () => {
  const s = prepare({
    balance: 0,
    shopSchema: 3,
    tags: { a: 'KI-Abos', b: 'Körperpflege' },
    cycles: {},
    plans: { x: { cat: 'Finanz-Apps' } },
    labels: { Software: { color: '#123456' }, Eigenes: { parent: 'Cloud-Dienste' } },
    rows: [{ ...debit('A'), cat: 'Software', ml: { cat: 'Cloud-Dienste', score: 0.9 } }],
  })
  assert.equal(s.tags.a, 'Digitale Dienste')
  assert.equal(s.tags.b, 'Drogerie')
  assert.equal(s.plans.x.cat, 'Digitale Dienste')
  assert.equal(s.rows[0].cat, 'Digitale Dienste')
  assert.equal(s.rows[0].ml.cat, 'Digitale Dienste')
  assert.equal(s.labels.Software, undefined)
  assert.equal(s.labels['Digitale Dienste'], undefined)
  // The broader one is a subcategory itself, and there are two levels.
  assert.equal(s.labels.Eigenes.parent, 'Lifestyle')
  for (const name of ['KI-Abos', 'Software', 'Cloud-Dienste', 'Finanz-Apps', 'Körperpflege'])
    assert.equal(labelNames(s).includes(name), false, name)
  // Known AI subscriptions keep their lenient contract detection.
  assert.equal(findShop(debit('Anthropic'), s).kind, 'KI-Abos')
})

test('Kommunikation keeps its assignments and custom color through all later versions', () => {
  const s = prepare({
    balance: 0,
    shopSchema: 4,
    tags: { a: 'Kommunikation' },
    cycles: {},
    plans: { x: { cat: 'Kommunikation' } },
    labels: { Kommunikation: { color: '#123456' } },
    rows: [{ ...debit('A'), cat: 'Kommunikation' }],
  })
  const [home, mobile] = ['Internet & Telefon', 'Mobilfunk']
  assert.deepEqual([s.tags.a, s.plans.x.cat, s.rows[0].cat], [home, home, home])
  assert.deepEqual(
    { ...s.labels },
    { [home]: { color: '#123456' }, [mobile]: { color: '#123456' } },
  )
  assert.deepEqual([parentOf(s, home), parentOf(s, mobile)], ['Wohnen', 'Lifestyle'])
})
