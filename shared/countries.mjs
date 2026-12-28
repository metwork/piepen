// The country of a payment. Some names and words only mean a merchant there.
import { serviceOf } from './payment-services.mjs'
import { isCardPayment } from './purchases.mjs'

// Each line starts with the code of the country, others that statements use for it follow.
const table = (text) =>
  new Map(
    text
      .split(',')
      .map((line) => line.split(' '))
      .flatMap((codes) => codes.map((code) => [code, codes[0]])),
  )
const countries = table(
  'AT AUT,BE BEL,BG BGR,CH CHE,CY CYP,CZ CZE,DE DEU,DK DNK,EE EST,ES ESP,FI FIN,FR FRA,GB GBR UK,' +
    'GR GRC,HR HRV,HU HUN,IE IRL,IS ISL,IT ITA,LI LIE,LT LTU,LU LUX,LV LVA,MT MLT,NL NLD,NO NOR,' +
    'PL POL,PT PRT,RO ROU,SE SWE,SI SVN,SK SVK,TR TUR,US USA',
)
export const countryCodes = [...new Set(countries.values())]
// Outside the euro the amount tells the country.
const currencies = table(
  'BG BGN,CH CHF,CZ CZK,DK DKK,GB GBP,HR HRK,HU HUF,IS ISK,NO NOK,PL PLN,RO RON,SE SEK,TR TRY,US USD',
)
const inText = [
  // "Testladen/Musterweg 1/Musterstadt/DE 15.03.2026 um 12:30:45"
  [countries, /\/ ?([A-Z]{2,3})(?![^\s/])/g],
  // "Musterstadt  DK  KAUFUMSATZ 15.03."
  [countries, /(?<![^\s/])([A-Z]{2,3})\s+KAUFUMSATZ/g],
  // "149,00 DKK" and "DKK 149,00"
  [currencies, /\d ?([A-Z]{3})(?!\p{L})/gu],
  [currencies, /(?<!\p{L})([A-Z]{3}) ?\d/gu],
]
// "TESTLADEN MUSTERSTADT NLD". A company can have the letters SE at the end of its name.
const atEnd = [[countries, /\s(?!SE$)([A-Z]{2,3})$/g]]
function find(text, patterns) {
  for (const [codes, pattern] of patterns) {
    const found = [...text.matchAll(pattern)].map(([, code]) => codes.get(code))
    const country = found.findLast(Boolean)
    if (country) return country
  }
  return ''
}
const stated = new WeakMap()
// The country that the text of a booking names, or ''.
function statedCountry(r) {
  const old = stated.get(r)
  if (old && old.name === r.name && old.note === r.note) return old.country
  const { name, note } = r
  const country = find(note || '', inText) || find(name, [...inText, ...atEnd])
  stated.set(r, { name, note, country })
  return country
}
const accountCountry = (a) => a?.country || a?.iban?.slice(0, 2)
// Where most of the own accounts are. A view of a single account names it as "home".
export function homeCountry({ home, accounts = [] }) {
  if (home != null) return home
  const all = Map.groupBy(accounts.map(accountCountry).filter(Boolean), (country) => country)
  return [...all].sort(([, a], [, b]) => b.length - a.length)[0]?.[0] || ''
}
const ownCountry = (r, s) =>
  accountCountry(s.accounts?.find((a) => a.id === r.account)) || homeCountry(s)
// What the booking says itself counts first, then what the bank tells about the other side, unless
// that is a payment service. Without any of it, somebody paid at home.
export const paymentCountry = (r, s) =>
  statedCountry(r) || (!serviceOf(r.name) && (r.country || r.iban?.slice(0, 2))) || ownCountry(r, s)
// The country of a purchase at a shop, or ''. Transfers and direct debits name the account of the
// other side, purchases hardly ever do.
export const shopCountry = (r, s) =>
  !(r.iban || r.peer) || isCardPayment(r) || serviceOf(r.name) || statedCountry(r)
    ? paymentCountry(r, s)
    : ''
// A purpose is written in the language of either side.
export const purposeCountries = (r, s) => [ownCountry(r, s), paymentCountry(r, s)]
