// The words that say what a payment is for, in all languages.
import test from 'node:test'
import assert from 'node:assert/strict'
import { categoryInfo, labelNames, parentOf } from '../shared/engine.mjs'
import { fold, latin } from '../shared/letters.mjs'
import { findShop } from '../shared/merchants.mjs'
import { fees, keptBack, offices, otherMeanings, purposeWords } from '../shared/purpose-words.mjs'
import { spokenIn } from '../shared/shop-words.mjs'

const state = (country) => ({
  accounts: [{ id: 'a', country }],
  rows: [],
  tags: {},
  plans: {},
  labels: {},
})
const states = new Map(
  ['XX', ...new Set(Object.values(spokenIn).join(' ').split(' ')), 'IS'].map((country) => [
    country,
    state(country),
  ]),
)
const partner = 'Alex Beispiel'
// Without anybody on the other side the bank repeats the purpose.
const info = (country, name, note, amount = -900) =>
  categoryInfo({ name: name || note, note, amount, account: 'a' }, states.get(country))
const found = (...booking) => info(...booking).cat

const entries = Object.entries(purposeWords).flatMap(([language, kinds]) =>
  Object.entries(kinds).flatMap(([kind, list]) =>
    list.split(', ').map((item) => {
      const [, term, mark, codes] = /^-?([^?]+)(\??)(.*)$/.exec(item)
      const countries = (codes || spokenIn[language]).split(' ')
      // English is written in every country.
      const local = !!codes || (!!mark && language !== 'en')
      return { kind, term, countries, local, ordinary: !!mark && !codes }
    }),
  ),
)
// In capital letters, without marks and with the month.
const spellings = (term) => [term, latin(term.toLowerCase()).toUpperCase() + ' 12/2026']
const amountOf = (kind) =>
  parentOf(state('DE'), kind) === 'Einnahmen' || kind === 'Erstattungen' ? 900 : -900

test('Every word leads to its category in the purpose of a payment', () => {
  assert.deepEqual(Object.keys(purposeWords), Object.keys(spokenIn))
  const labels = labelNames(state('DE'))
  for (const { kind, term, countries, local } of entries) {
    assert.ok(labels.includes(kind), kind)
    const amount = amountOf(kind)
    // Words without a "?" count everywhere.
    for (const country of local ? countries : [...countries, 'XX'])
      for (const text of spellings(term)) {
        assert.equal(found(country, partner, text, amount), kind, text + ' in ' + country)
        assert.equal(found(country, '', text, amount), kind, text + ' alone in ' + country)
        if (kind === 'Miete')
          assert.equal(found(country, partner, text, 900), 'Mieteinnahmen', text + ' in ' + country)
      }
  }
})
test('Ordinary words are no names, and those of one language only count in its countries', () => {
  // Another language can write the same word without a "?".
  const everywhere = new Set(entries.filter((x) => !x.local).map((x) => fold(x.term)))
  for (const { kind, term, countries, local, ordinary } of entries) {
    if (everywhere.has(fold(term)) && (local || !ordinary)) continue
    const amount = amountOf(kind)
    if (ordinary)
      for (const country of countries)
        assert.equal(info(country, term, 'Danke', amount).match, undefined, term)
    if (local)
      for (const booking of [
        ['XX', partner, term, amount],
        ['XX', term, 'Danke', amount],
      ])
        assert.equal(info(...booking).match, undefined, term)
  }
  // Without the "?" a name says it as well. It can end with another word.
  assert.equal(found('NL', 'Testfirma Zorgverzekering'), 'Versicherungen')
  assert.equal(found('DE', 'Caf Muster', '', 900), 'Einnahmen')
  assert.equal(found('FR', 'Caf Muster', '', 900), 'Staatliche Leistungen')
})
test('Offices pay benefits and collect contributions', () => {
  for (const item of offices.split(', ')) {
    const [term, codes = 'XX'] = item.split('?')
    for (const country of codes.split(' ')) {
      assert.equal(found(country, term, '4711', 900), 'Staatliche Leistungen', term)
      const paid = found(country, term, '4711')
      const insurer = findShop({ name: term, note: '4711', amount: -900 }, state(country))
      assert.equal(paid, insurer ? 'Versicherungen' : 'Steuern & Abgaben', term)
    }
  }
  // The purpose says more.
  assert.equal(found('IT', 'INPS', 'Pensione gennaio', 900), 'Rente & Pension')
  assert.equal(found('NL', 'SVB', 'Kinderbijslag', 900), 'Kindergeld')
})
test('Taxes that a bank keeps back only count in a debit', () => {
  for (const item of keptBack.split(', ')) {
    const [term, codes = 'XX'] = item.split('?')
    for (const country of codes.split(' '))
      for (const text of spellings(term))
        for (const name of ['', 'Testbank']) {
          assert.equal(found(country, name, text), 'Steuern & Abgaben', text)
          // What is left of a sale or of interest.
          assert.equal(found(country, name, 'Verkauf Testfonds ' + text, 900), 'Einnahmen', text)
          assert.equal(found(country, name, 'Zinsen ' + text, 900), 'Kapitalerträge', text)
        }
  }
})
test('A fee is one of the bank if nobody else is named', () => {
  for (const word of fees.split(', ')) {
    assert.equal(found('XX', '', word + ' 12/2026'), 'Bankgebühren', word)
    assert.equal(found('XX', '', 'Musterwerk ' + word), 'Bankgebühren', word)
  }
  for (const word of ['Fee', 'Frais', 'Kosten', 'Commissione'])
    assert.equal(found('XX', partner, word), 'Sonstiges', word)
  // What a withdrawal cost, and a fee for one.
  for (const [note, expected] of [
    ['Bargeldauszahlung 03.12. Entgelt 0,00', 'Bargeld'],
    ['ATM withdrawal 03 Dec, fee EUR 0.00', 'Bargeld'],
    ['Entgelt Bargeldauszahlung', 'Bankgebühren'],
    ['Gebührenfreie Bargeldauszahlung', 'Bargeld'],
    ['2% foreign ATM withdrawal fee', 'Bankgebühren'],
    ['2% foreign ATM usage fee', 'Bankgebühren'],
    ['Frais retrait DAB', 'Bankgebühren'],
  ])
    for (const name of ['', 'Testbank']) assert.equal(found('IE', name, note), expected, note)
  // The name of a shop can end like this.
  assert.equal(found('FR', '', 'KARTENZAHLUNG LA FEE'), 'Sonstiges')
})
test('Some words mean something else next to others', () => {
  for (const phrase of otherMeanings.split(', '))
    for (const [country] of states)
      for (const amount of [900, -900]) {
        const { cat } = info(country, partner, phrase, amount)
        assert.ok(
          ['Sonstiges', 'Einnahmen', 'Taxi & Sharing', 'Fahrrad', 'Lebensmittel'].includes(cat),
          phrase + ': ' + cat,
        )
      }
  assert.equal(found('NL', partner, 'Huur auto december'), 'Sonstiges')
  assert.equal(found('NL', partner, 'Huur december'), 'Miete')
  assert.equal(found('ES', partner, 'Pago seguro'), 'Sonstiges')
  assert.equal(found('ES', partner, 'Seguro coche'), 'Versicherungen')
})
test('The purpose of a card payment is a shop', () => {
  assert.equal(found('FR', '', 'KARTENZAHLUNG LOYER MUSTER'), 'Sonstiges')
  assert.equal(found('FR', '', 'KARTENZAHLUNG PHARMACIE DU MARCHE'), 'Apotheke')
  assert.equal(found('IT', '', 'KARTENZAHLUNG ASSICURAZIONI MUSTER'), 'Versicherungen')
  // What a rule or the name of a shop said before stays.
  assert.equal(found('FR', 'Pharmacie Mutuelle', 'ACHAT 1234'), 'Apotheke')
  assert.equal(found('GR', 'TAVERNA AGIOS NIKOLAOS'), 'Restaurants')
  assert.equal(found('DE', 'Restaurant Altes Wasserwerk'), 'Restaurants')
})
test('The booking window can say which word it was', () => {
  const { match, term } = info('FR', partner, 'VIR SEPA LOYER DECEMBRE')
  assert.deepEqual([match, term], ['LOYER', 'Loyer'])
  const row = { name: partner, note: 'Rente december', amount: 900, account: 'a' }
  // The answer follows the country, not the first question.
  assert.equal(categoryInfo(row, states.get('DE')).cat, 'Rente & Pension')
  assert.equal(categoryInfo(row, states.get('NL')).cat, 'Kapitalerträge')
  assert.equal(categoryInfo(row, states.get('FR')).cat, 'Einnahmen')
  // The other side can write in its own language.
  const abroad = { ...row, note: 'Loyer', amount: -900, iban: 'FR00123456780000004711' }
  assert.equal(categoryInfo(abroad, states.get('DE')).cat, 'Miete')
})

// As the banks of these countries write them. A plus stands for money that comes in, and what comes
// before the bar is the other side.
const statements = {
  FR: `
- RETRAIT DAB 03/12 10H15 MUSTERSTADT = Bargeld
- COTISATION MENSUELLE CARTE 1234 = Bankgebühren
- FRAIS TENUE DE COMPTE = Bankgebühren
- COMMISSION D INTERVENTION = Bankgebühren
+ VERSEMENT ESPECES 03/12 = Bargeldeinzahlung
- Alex Beispiel | VIR SEPA LOYER DECEMBRE = Miete
+ Alex Beispiel | VIR SEPA LOYER DECEMBRE = Mieteinnahmen
+ TESTFIRMA | VIREMENT SALAIRE DECEMBRE 2026 = Gehalt
- DIRECTION GENERALE DES FINANCES PUBLIQUES | IMPOT REVENU = Steuern & Abgaben
- DGFIP | 4711 = Steuern & Abgaben
+ CPAM MUSTERSTADT | VIR 1234 = Erstattungen
+ CAF DE MUSTERSTADT | VIR 1234 = Staatliche Leistungen
+ CAF DE MUSTERSTADT | ALLOCATIONS FAMILIALES = Kindergeld
- ECHEANCE PRET 1234 = Kredit
- ECHEANCE PRET IMMOBILIER 1234 = Baufinanzierung
- ASSURANCE HABITATION = Versicherungen
- MUTUELLE MUSTER | PRLV 1234 = Versicherungen
- SYNDIC MUSTER | CHARGES T4 = Wohnen
- Alex Loyer | Merci = Sonstiges
- Alex Beispiel | Commission photo = Sonstiges`,
  IT: `
- PRELIEVO BANCOMAT DEL 03/12 = Bargeld
- CANONE MENSILE CONTO = Bankgebühren
- IMPOSTA DI BOLLO = Bankgebühren
- COMMISSIONI SU BONIFICO = Bankgebühren
- CANONE RAI 2026 = Rundfunkbeitrag
- DELEGA F24 = Steuern & Abgaben
- Alex Beispiel | AFFITTO DICEMBRE = Miete
- CONDOMINIO VIA MUSTER 1 | RATA 4 = Wohnen
+ TESTFIRMA SRL | ACCREDITO STIPENDIO = Gehalt
+ INPS | PENSIONE GENNAIO = Rente & Pension
+ INPS | ASSEGNO UNICO = Kindergeld
- INPS | CONTRIBUTI = Steuern & Abgaben
+ VERSAMENTO CONTANTI ATM = Bargeldeinzahlung
- RATA MUTUO N. 12 = Baufinanzierung
+ INTERESSI E COMPETENZE = Kapitalerträge
+ Alex Salaris | Grazie = Einnahmen`,
  ES: `
- RETIRADA DE EFECTIVO EN CAJERO = Bargeld
- COMISION DE MANTENIMIENTO = Bankgebühren
+ INGRESO EN EFECTIVO = Bargeldeinzahlung
+ TESTFIRMA SL | NOMINA DICIEMBRE = Gehalt
- Alex Beispiel | ALQUILER DICIEMBRE = Miete
- AGENCIA TRIBUTARIA | IRPF 2026 = Steuern & Abgaben
- COM. PROP. MUSTER | RECIBO COMUNIDAD = Wohnen
- RECIBO HIPOTECA = Baufinanzierung
+ SEPE | PRESTACION = Staatliche Leistungen
- TGSS | CUOTA = Steuern & Abgaben`,
  PT: `
- LEVANTAMENTO MB 1234 = Bargeld
- COM MANUTENCAO CONTA = Bankgebühren
- IMPOSTO DE SELO = Bankgebühren
- PRESTACAO CREDITO HABITACAO = Baufinanzierung
- Alex Beispiel | RENDA DEZEMBRO = Miete
+ TESTFIRMA LDA | ORDENADO DEZEMBRO = Gehalt
- AUTORIDADE TRIBUTARIA | 4711 = Steuern & Abgaben`,
  NL: `
- Geldmaat Musterstraat 1 = Bargeld
- Kosten OranjePakket = Bankgebühren
+ Creditrente = Kapitalerträge
+ Rente spaarrekening = Kapitalerträge
+ Testfirma BV | Salaris december 2026 = Gehalt
- Belastingdienst | Voorlopige aanslag = Steuern & Abgaben
+ Belastingdienst | Voorschot zorgtoeslag = Staatliche Leistungen
- Testverzekeraar | Zorgpremie december = Versicherungen
- VvE Musterstraat | Bijdrage december = Wohnen
- Gemeentebelastingen Musterstadt | 4711 = Steuern & Abgaben
+ Alex van Loon | Bedankt = Einnahmen`,
  IE: `
- ATM WITHDRAWAL 03DEC = Bargeld
+ CASH LODGEMENT = Bargeldeinzahlung
- QUARTERLY FEE = Bankgebühren
- FEE-QTR TO 26FEB = Bankgebühren
- Alex Beispiel | RENT DECEMBER = Miete
- Alex Beispiel | Rent a car = Taxi & Sharing
+ Testfirma Ltd | PAYROLL DEC = Gehalt
- Revenue Commissioners | LPT = Steuern & Abgaben
- Testfirma Insurance | 4711 = Versicherungen`,
  AT: `
- Barbehebung Bankomat 03.12. = Bargeld
- Bäckerei Muster | Bankomat Zahlung = Lebensmittel
- ORF Beitrags Service GmbH | 4711 = Rundfunkbeitrag
+ Österreichische Gesundheitskasse | 4711 = Staatliche Leistungen
- Österreichische Gesundheitskasse | 4711 = Versicherungen`,
  CH: `
- Alex Beispiel | Mietzins Dezember = Miete
- Steueramt Musterstadt | 4711 = Steuern & Abgaben`,
  FI: `
- KÄTEISNOSTO = Bargeld
- Alex Beispiel | Vuokra joulukuu = Miete
+ Testfirma Oy | PALKKA 12/2026 = Gehalt
- Asunto Oy Muster | Hoitovastike = Wohnen
+ KELA | 4711 = Staatliche Leistungen`,
  EE: `
- Kaardi kuutasu = Bankgebühren
- Alex Beispiel | Üür detsember = Miete
+ Testfirma OÜ | Töötasu november = Gehalt
- Maksu- ja Tolliamet | 4711 = Steuern & Abgaben`,
  LV: `
- Skaidras naudas izmaksa = Bargeld
- Alex Beispiel | Īre decembris = Miete`,
  LT: `
- Grynųjų pinigų išėmimas = Bargeld
+ Testfirma UAB | Darbo užmokestis = Gehalt`,
  SI: `
- DVIG NA BANKOMATU = Bargeld
+ Testfirma d.o.o. | PLAČA NOVEMBER = Gehalt
+ ZPIZ | POKOJNINA = Rente & Pension`,
  SK: `
- VÝBER Z BANKOMATU = Bargeld
- Poplatok za vedenie účtu = Bankgebühren
- Alex Beispiel | NÁJOM DECEMBER = Miete`,
  HR: `
- ISPLATA GOTOVINE NA BANKOMATU = Bargeld
+ Testfirma d.o.o. | PLAĆA ZA 11/2026 = Gehalt
- Alex Beispiel | NAJAMNINA 12/2026 = Miete
- POREZNA UPRAVA | 4711 = Steuern & Abgaben`,
  GR: `
- ΑΝΑΛΗΨΗ ΑΤΜ = Bargeld
- Alex Beispiel | ΕΝΟΙΚΙΟ ΔΕΚΕΜΒΡΙΟΥ = Miete
- Alex Beispiel | ENOIKIO 12/2026 = Miete
+ TESTFIRMA AE | ΜΙΣΘΟΔΟΣΙΑ = Gehalt
+ e-ΕΦΚΑ | ΣΥΝΤΑΞΗ = Rente & Pension
- ΑΑΔΕ | ΕΝΦΙΑ = Steuern & Abgaben`,
  BG: `
- Теглене на АТМ = Bargeld
- Такса превод = Bankgebühren
- Alex Beispiel | Наем декември = Miete
+ Testfirma OOD | Работна заплата = Gehalt`,
  DE: `
- Alex Beispiel | ALQUILER DICIEMBRE = Sonstiges
- VIET NAM RESTAURANT | 4711 = Restaurants
- Hotel Wasserwerk Muster | 4711 = Urlaub
- Kapitalertragsteuer aus EUR 80,00 Habenzins per 29.12.2026 KT 1234567 = Steuern & Abgaben
- SOLIDARITAETSZUSCHLAG AUS EUR 20,00 PER 29.12.2026 = Steuern & Abgaben
- Testbank | Abgeltungssteuer Festgeld = Steuern & Abgaben
- Testbank | Kapitalertragsteuer Tagesgeld 1234567 = Steuern & Abgaben
- Rechnungsabschluss Sollzinsen 5,00 Kapitalertragsteuer 0,02 = Bankgebühren
- Stadtkasse Musterstadt | Zweitwohnungssteuer 2026 = Steuern & Abgaben
- Hausverwaltung Muster | Wohnungsgeld Dezember = Wohnen
+ Habenzins per 29.12.2026 abzgl. Kapitalertragsteuer = Kapitalerträge
+ Erstattung Kapitalertragsteuer 2026 = Erstattungen`,
}
test('Statements of many countries say what a payment is for', () => {
  for (const [country, lines] of Object.entries(statements))
    for (const line of lines.trim().split('\n')) {
      const [, sign, name = '', note, cat] = /^([-+]) (?:(.+) \| )?(.+) = (.+)$/.exec(line)
      assert.equal(found(country, name, note, sign === '+' ? 900 : -900), cat, country + ' ' + line)
    }
})
