// The merchants of the directory, and the ones the user added or changed.
import { special } from './category-names.mjs'
import { countryCodes, paymentCountry, shopCountry } from './countries.mjs'
import { directory, everywhere } from './directory.mjs'
import { t } from './language.mjs'
import { latin } from './letters.mjs'
import { isLead, shopText } from './payment-services.mjs'

// The identifiers of merchants consist of this as well.
export function normalizeShop(text) {
  const spelled = String(text ?? '')
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ü/g, 'ue')
    .replace(/ö/g, 'oe')
  return latin(spelled)
    .replace(/['’]/g, '')
    .replace(/\+/g, ' plus ')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}
// Statements often leave out the marks of a letter or write two letters instead. So "Hemköp" is also
// found as "Hemkop", "Føtex" as "Foetex" and "Nando's" as "NANDO S".
const spellings = ({ name, aliases }) => {
  const forms = (text) =>
    /^[\0-&(-\x7f]*$/.test(text)
      ? text
      : [
          text,
          text.normalize('NFD').replace(/\p{M}/gu, ''),
          text.replace(/ø/gi, 'oe').replace(/å/gi, 'aa'),
          text.replace(/['’]/g, ' '),
        ]
  return [...new Set([name, ...aliases].flatMap(forms).map(normalizeShop))].filter(Boolean)
}
// Some lists share a category. Their own name stays as the kind, for subscription checks.
const sharedCategories = {
  'KI-Abos': 'Digitale Dienste',
  Software: 'Digitale Dienste',
}
// They have customers instead of shops, so more words after a short name make it another one.
const providers = new Set([
  'Mobilfunk',
  'Internet & Telefon',
  'Strom & Gas',
  'Wohnen',
  'Rundfunkbeitrag',
  'Versicherungen',
])
// Rules and pictures of the user name a merchant by its identifier, so that stays with a new name.
const formerNames = {
  Action: 'Action Deutschland',
  Bolt: 'Bolt.eu',
  DPD: 'DPD Deutschland',
  GLS: 'GLS Paket',
  Lime: 'Lime Bike',
  TUI: 'TUI Deutschland',
  UPS: 'UPS Deutschland',
}
// The countries after the "?" of a name. A "!" stands for all others.
const placesOf = (codes) =>
  codes.startsWith('!')
    ? countryCodes.filter((code) => !codes.slice(1).split(' ').includes(code))
    : codes.split(' ')
// An entry of the directory. "places" holds the countries of the spellings that do not count in all.
function merchantOf(entry, kind, listed) {
  const places = new Map()
  const [name, ...aliases] = entry.split('|').map((part) => {
    const [name, countries] = part.split('?')
    if (countries != null)
      for (const spelling of spellings({ name, aliases: [] }))
        places.set(spelling, placesOf(countries || listed))
    return name
  })
  const id = normalizeShop(formerNames[name] || name)
  const local = listed !== everywhere && places.has(id)
  const cat = sharedCategories[kind] || kind
  const shop = { name, aliases, cat, kind, brand: name, places, whole: providers.has(kind) }
  return {
    ...shop,
    // Another country can have a merchant with the same name.
    id: local ? id + ' ' + listed.toLowerCase() : id,
    country: local ? listed : '',
    spellings: spellings(shop),
  }
}
const catalogue = Object.entries(directory).flatMap(([country, kinds]) =>
  Object.entries(kinds).flatMap(([kind, list]) =>
    list.split(';').map((entry) => merchantOf(entry, kind, country)),
  ),
)
// What can follow a name that is complete: numbers and the form of the company.
const after =
  /^(?:\d+|[a-z]|ab|ad|ae|ag|and|aps|as|asa|bv|co|dac|doo|ead|eood|gmbh|kft|kg|lda|limited|ltd|nv|ood|ou|oy|oyj|plc|sa|sarl|sas|sau|se|sia|sl|slu|spa|srl|sro|uab|zoo|zrt)$/
const shopIndexes = new WeakMap()
const defaultShops = {}
export function shopIndex(s) {
  const custom = s.shops || defaultShops
  if (shopIndexes.has(custom)) return shopIndexes.get(custom)
  // For each spelling the merchant that has it everywhere, and those that only have it somewhere.
  const names = new Map(),
    list = [],
    hits = new WeakMap(),
    byName = new Map() // The same partners come again and again.
  const add = (shop) => {
    list.push(shop)
    for (const spelling of shop.spellings || spellings(shop)) {
      const { shop: known, local = [] } = names.get(spelling) || {}
      const places = shop.places?.get(spelling)
      names.set(
        spelling,
        places
          ? { shop: known, local: [...local, { shop, places }] }
          : // The user's own merchants go before those of the directory.
            { shop, local: shop.id.startsWith('@') ? [] : local },
      )
    }
  }
  for (const item of catalogue) {
    const { id, name: brand, places, country, whole } = item
    const override = Object.hasOwn(custom, id) && custom[id]
    add(override ? { ...override, id, brand, places, country, whole, edited: true } : item)
  }
  for (const [id, item] of Object.entries(custom))
    if (id.startsWith('@')) add({ ...item, id, edited: true, brand: '' })
  const depths = new Map()
  for (const name of names.keys()) {
    const parts = name.split(' ')
    depths.set(parts[0], Math.max(depths.get(parts[0]) || 0, parts.length))
  }
  // The merchants that a text can mean, up to the first one whose name counts everywhere. The others
  // have to stand at the start.
  function scan(text) {
    const parts = normalizeShop(text).split(' ')
    const start = parts.findIndex((part) => !isLead(part))
    const found = []
    for (let i = 0; i < parts.length; i++) {
      const depth = depths.get(parts[i])
      if (!depth) continue
      for (let j = Math.min(parts.length, i + depth); j > i; j--) {
        const { shop, local = [] } = names.get(parts.slice(i, j).join(' ')) || {}
        if (i === 0 || i === start) {
          const complete = parts.slice(j).every((part) => after.test(part))
          for (const entry of local)
            if (complete || !entry.shop.whole) found.push({ ...entry, complete })
        }
        if (shop) return [...found, { shop }]
      }
    }
    return found
  }
  // What stands elsewhere in the purpose only counts if it can be nothing else.
  function candidates(r) {
    const name = shopText(r)
    if (!byName.has(name)) byName.set(name, scan(name))
    const found = byName.get(name)
    const last = found.at(-1)
    return last && !last.places ? found : [...found, ...scan(r.note).filter((x) => !x.places)]
  }
  function lookup(r, s) {
    let known = hits.get(r)
    if (!known || known.name !== r.name || known.note !== r.note) {
      known = { name: r.name, note: r.note, found: candidates(r) }
      hits.set(r, known)
    }
    // A payee other than a shop has to have the exact name.
    return known.found.find(
      ({ places, complete }) =>
        !places || places.includes(complete ? paymentCountry(r, s) : shopCountry(r, s)),
    )?.shop
  }
  const index = { list, names, lookup }
  shopIndexes.set(custom, index)
  return index
}
export function findShop(r, s) {
  return shopIndex(s).lookup(r, s)
}
export function changeShop(s, id, name, cat, aliases) {
  const index = shopIndex(s)
  const old = index.list.find((item) => item.id === id)
  name = name.trim()
  const terms = [name, ...aliases.map((x) => x.trim()).filter(Boolean)]
  // Retain the former name so a rename still matches older statements.
  if (old && normalizeShop(old.name) !== normalizeShop(name)) terms.push(old.name)
  if (old?.brand && normalizeShop(old.brand) !== normalizeShop(name)) terms.push(old.brand)
  for (const text of terms) {
    const token = normalizeShop(text),
      owner = index.names.get(token)?.shop
    if (
      token.length < 2 ||
      text.length > 90 ||
      /^(paypal|klarna|sumup|stripe|visa|mastercard|kartenzahlung|lastschrift)$/.test(token)
    )
      throw Error(t('Please enter a distinctive merchant name.'))
    if (owner && owner.id !== id) throw Error(t('Already taken by {name}.', { name: owner.name }))
  }
  if (!cat || cat === special.transfer) throw Error(t('Please choose a suitable category.'))
  const item = {
    name,
    cat,
    aliases: [...new Set(terms.slice(1).filter((x) => normalizeShop(x) !== normalizeShop(name)))],
  }
  id ||= '@' + normalizeShop(name)
  s.shops = { ...s.shops, [id]: item }
  return id
}
// Gives a merchant another category. Its names stay as they are, so they need no check.
export function setShopCategory(s, id, cat) {
  const { name, aliases } = shopIndex(s).list.find((item) => item.id === id)
  s.shops = { ...s.shops, [id]: { name, cat, aliases } }
  delete s.tags['shop:' + id]
}
export function removeShop(s, id) {
  s.shops = { ...s.shops }
  delete s.shops[id]
  delete s.tags['shop:' + id]
  setShopImage(s, id, '')
}
// The user's own picture of a merchant, as a data: address. It is kept apart from the rules,
// because a merchant with a rule of its own is categorized by that rule alone.
export function setShopImage(s, id, image) {
  if (image) s.shopImages = { ...s.shopImages, [id]: image }
  else if (s.shopImages) delete s.shopImages[id]
}

// Merchant category codes are independent of bank transaction codes.
const mccGroups = {
  Lebensmittel: '5411 5422 5441 5451 5462 5499 5921',
  Restaurants: '5811 5812 5813 5814',
  'Bus & Bahn': '4111 4112 4131',
  'Taxi & Sharing': '4121 7512',
  'Tanken & Laden': '5541 5542 5552',
  Auto: '4784 7523 7538 7542',
  Mobilität: '4789',
  Fahrrad: '5940',
  Urlaub: '4511 4722 7011',
  Apotheke: '5912',
  'Arzt & Behandlung': '8011 8021 8042 8062',
  Drogerie: '7298',
  Friseur: '7230',
  Bekleidung: '5611 5621 5641 5651 5661 5691',
  Elektronik: '5732',
  Shopping: '5311 5331 5399',
  Tierarzt: '0742',
  'Futter & Tierbedarf': '5995',
  Sport: '7997',
  Mitgliedschaft: '8641 8699',
  Kino: '7832',
  Gaming: '5816',
  Mobilfunk: '4814',
  'Bücher & Zeitungen': '5942 5994',
  Bildung: '8220',
  Bargeld: '6010 6011',
  Sparen: '6211',
  'Steuern & Abgaben': '9222 9311',
  Spenden: '8398',
}
const merchantCodes = new Map(
  Object.entries(mccGroups).flatMap(([cat, codes]) => codes.split(' ').map((code) => [code, cat])),
)
export function mccCategory(code) {
  return merchantCodes.get(String(code))
}

// File name of a merchant icon in web/shops/.
export const shopSlug = (name) =>
  normalizeShop(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

// Names in capitals only are easier to read without them.
export const calmName = (name) =>
  name === name.toUpperCase()
    ? name.replace(/\p{L}{3,}/gu, (w) => w[0] + w.slice(1).toLowerCase())
    : name
export function paymentTitle(name) {
  const stripped = name
    .replace(/^(?:(?:visa|mastercard)\s+)?(?:sumup|paypal|stripe)\s*\*+\s*/i, '')
    .trim()
  return !stripped || stripped === name ? name : calmName(stripped)
}
