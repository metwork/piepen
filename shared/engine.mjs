import { findShop, mccCategory } from './merchants.mjs'
export const historyRanges = {
  '90d': '90 Tage',
  '180d': '180 Tage',
  '1y': '1 Jahr',
  '2y': '2 Jahre',
  '3y': '3 Jahre',
  '5y': '5 Jahre',
}
export const iso = (d) => d.toISOString().slice(0, 10)
export const day = (date, n) => iso(new Date(Date.parse(date) + 86400000 * n))
export function month(date, n, dom = Number(date.slice(-2))) {
  const t = new Date(date)
  t.setUTCDate(1)
  t.setUTCMonth(t.getUTCMonth() + n)
  const last = new Date(t)
  last.setUTCMonth(last.getUTCMonth() + 1, 0)
  t.setUTCDate(Math.min(dom, last.getUTCDate()))
  return iso(t)
}
export const rules = {
  'KI-Abos': /anthropic|claude\.ai|openai|chatgpt|ollama|perplexity|mistral ai/i,
  Software:
    /github|jetbrains|adobe|microsoft 365|notion\.so|canva|figma|dropbox|bitwarden|1password|grammarly|cursor\.com/i,
  'Hosting & Server':
    /hetzner|google cloud|digitalocean|cloudflare|ovh|netcup|contabo|linode|vultr|scaleway|amazon web services|ionos|strato|hostinger|vercel|render\.com|namesilo|namecheap|godaddy|united domains|porkbun|domainfactory|internetx|gandi\.net/i,
  'Digitale Dienste':
    /alldebrid|real-debrid|newshosting|usenet|nzb[ .-]|brave\.com|icloud|google one|nordvpn|proton(vpn| ag)|mullvad|surfshark|patreon/i,
  Streaming:
    /spotify|netflix|disney\+|prime video|audible|tidal|deezer|youtube premium|apple music|paramount\+|crunchyroll|wowtv|dazn|sky deutschland|rtl\+|joyn/i,
  Gaming:
    /driffle|steamgames|steampowered|steam purchase|nintendo|xbox|playstation|epic games|gog\.com|humble bundle|battle\.net|twitch/i,
  'Baumarkt & Einrichtung':
    /hornbach|bauhaus|\bobi\b|toom bau|hagebau|poco einrichtung|xxxlutz|jysk|mömax/i,
  Veranstaltungen: /eventim|ticketmaster|reservix|ticket\.io/i,
  Bankgebühren:
    /kontoführung|kartenentgelt|kontoentgelt|auslandseinsatzentgelt|bankgebühr|dispozins/i,
  Bargeld: /geldautomat|bargeld(?!los)|barabhebung|\batm\b|\bga nr/i,
  Erstattungen: /erstattung|refund|rückzahlung|retoure/i,
  'Geschenke & Spenden': /geschenk|geburtstag|spende|f(?:ö|oe|o)rderverein/i,
  Bildung: /udemy|coursera|skillshare|hochschule|semesterbeitrag|bücherei|thalia/i,
  Haustiere: /fressnapf|zooplus|futterhaus|tier(?:a|ä|ae)rzt|tierklinik|tierpraxis/i,
  Kinder:
    /\bkita\b|kindergarten(?![ -]?(?:str|weg))|kindertages|kinderkrippe|tagesmutter|schulranzen/i,
  Wohnen:
    /\bmiete\b|monatsmiete|kaltmiete|warmmiete|wohnungsmiete|mietzahlung|immobil|hausverwaltung|wohnungs/i,
  'Steuern & Abgaben':
    /finanzamt|finanzkasse|steuerkasse|bundeskasse|hauptzollamt|rundfunk ard|rundfunkbeitrag|beitragsservice|bu(?:ß|ss)geld|(?:kfz-?|kraftfahrzeug|hunde|grund|gewerbe|einkommen)steuer/i,
  Sparen: /sparplan|sparrate|bausparkasse|bausparvertrag|wertpapier|\betf\b|tagesgeld|festgeld/i,
  Körperpflege:
    /fris(?:eur|ör|oer)|haarschnitt|haarsalon|haarstudio|hairstyl|barber[ -]?shop|\bbarbier\b|kosmetikstudio|nagelstudio/i,
  Lebensmittel:
    /\b(rewe|aldi|lidl|edeka|kaufland|netto|penny|norma|tegut|denns|globus|supermarkt)\b|b(?:ä|ae)cker(?![ -]?str(?:a(?:ß|ss)e|\.))|backstube|backhaus|backshop|konditorei/i,
  Restaurants:
    /lieferando|wolt|deliveroo|uber\s*\*?\s*eats|foodora|\bimbis\b|imbiss|imbiß|d(?:ö|oe)ner|kebab|bistro|gastst(?:ä|ae)tte|gasthaus|trattoria|pizzeria|\bmensa\b|café|cafe|restaurant|pizza|sushi|\bburger|cheeseburger|coffee|mcdonald/i,
  Mobilität:
    /bahn(?!hof)|tankstelle|\b(aral|shell|uber|bvg|mvv|esso|jet|flixbus|nextbike|parkhaus|carsharing)\b|mobilität|deutschlandticket|mietwagen/i,
  Freizeit: /kino|fitness|fitx|mcfit|gym|audible|prime video/i,
  Reisen: /hotel|airbnb|booking\.com|ferienwohnung/i,
  Shopping: /amazon|amzn|zalando|ikea|h&m|apple store|media\s?markt|otto\.de/i,
  Haushalt: /$^/,
  Drogerie: /rossmann|dm drogerie/i,
  Kommunikation: /vodafone|telekom|o2 |telefonica|1&1/i,
  Versicherungen: /versicherung|allianz|huk|axa /i,
  Gesundheit: /apotheke|(?:a|ä|ae)rzt|praxis|klinik/i,
  Gehalt: /gehalt|lohn|salary/i,
  Umbuchung: /$^/,
  Einnahmen: /$^/,
  Sonstiges: /$^/,
}
export const key = (r) => r.name.trim().toLowerCase().replace(/\s+/g, ' ')
// Fold bank-specific spellings only for classification. Keep merchant and contract IDs stable.
function foldWord(word) {
  return word
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/([aou])e/g, '$1')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
}
const businessTypes = {
  Bildung: 'Bücherei Buchhandlung',
  Lebensmittel:
    'Bäckerei Bäcker Backstube Backshop Konditorei Getränke Getränkemarkt Getränkemärkte Getränkehandel Getränkeshop Getränkecenter Supermarkt Biomarkt Lebensmittel Feinkost Metzgerei Fleischerei Hofladen Obstmarkt',
  Restaurants:
    'Restaurant Gaststätte Gasthaus Imbiss Döner Pizzeria Trattoria Cafeteria Eisdiele Eiscafé Biergarten Brauhaus Schnellrestaurant',
  Körperpflege:
    'Friseur Friseure Frisör Friseursalon Friseurstudio Haarstudio Barbershop Kosmetikstudio Nagelstudio',
  Mobilität:
    'Tankstelle Tankautomat Autowerkstatt Parkhaus Parkplatz Parkgarage Mietwagen Carsharing Fahrradladen',
  Gesundheit: 'Apotheke Zahnarzt Arztpraxis Physiotherapie Krankenhaus Sanitätshaus',
  Drogerie: 'Drogerie Drogeriemarkt',
  Haushalt: 'Reinigung Waschsalon Wäscherei',
  Wohnen: 'Stadtwerke',
  Shopping: 'Buchhandel Kaufhaus Schuhgeschäft Modehaus Bekleidung Sportgeschäft',
  Haustiere: 'Tierbedarf Tierarzt Tierklinik Zoohandlung',
  Freizeit: 'Fitnessstudio Schwimmbad Hallenbad Kletterhalle Bowlingcenter',
  Reisen: 'Jugendherberge Ferienwohnung Campingplatz Reisebüro',
  'Baumarkt & Einrichtung': 'Baumarkt Möbelhaus Gartencenter',
}
const typeIndex = new Map(),
  similarTypes = new Map()
for (const [cat, types] of Object.entries(businessTypes)) {
  for (const term of types.split(' ')) {
    const word = foldWord(term),
      entry = { word, term, cat }
    typeIndex.set(word, entry)
    if (word.length < 7) continue
    for (const size of [word.length - 1, word.length, word.length + 1]) {
      if (!similarTypes.has(size)) similarTypes.set(size, [])
      similarTypes.get(size).push(entry)
    }
  }
}
// Candidates already differ in length by at most one. Accept one typo or adjacent swap.
function oneTypo(a, b) {
  if (a.length > b.length) return oneTypo(b, a)
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (a.length < b.length) return a.slice(i) === b.slice(i + 1)
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  )
}
function businessMatch(text) {
  const parts = text.match(/\p{L}+/gu) || []
  let guess = null,
    ambiguous = false
  for (let i = 0; i < parts.length; i++) {
    const word = foldWord(parts[i])
    if (word.length < 3 || word.length > 40) continue
    const next = parts[i + 1] || ''
    if (/^(str|strasse|straße|weg|platz)$/i.test(next)) continue
    const compound = next.length >= 3 && next.length <= 20 && typeIndex.get(word + foldWord(next))
    // Common German compounds can have a local or regional prefix.
    const base = word.replace(
      /^(?:stadt|dorf|land|hof|bio|familien|meister|gross|klein|fein|markt|schloss|privat)(?=.{7})/,
      '',
    )
    const exact = compound || typeIndex.get(word) || typeIndex.get(base)
    if (exact)
      return {
        cat: exact.cat,
        match: compound ? parts[i] + ' ' + next : parts[i],
        term: exact.term,
        exact: true,
      }
    if (word.length < 7) continue
    for (const entry of similarTypes.get(word.length) || []) {
      if (!oneTypo(word, entry.word)) continue
      if (guess && guess.cat !== entry.cat) ambiguous = true
      guess ??= { cat: entry.cat, match: parts[i], term: entry.term }
    }
  }
  return ambiguous ? null : guess
}
// Energy words are broad, so they must not precede the more specific rules above "Haushalt".
const energy = /stadtwerke|strom|energie|vattenfall/i
const categoryRules = Object.entries(rules)
  .filter(([cat]) => cat !== 'Gehalt' && cat !== 'Erstattungen')
  .flatMap((rule) => (rule[0] === 'Haushalt' ? [['Wohnen', energy], rule] : [rule]))
// Interest, dividends and cash deposits are income, not savings or withdrawals.
const spendingOnly = new Set(['Sparen', 'Bargeld'])
const automaticMatches = new WeakMap()
function classifyText(r) {
  const text = (r.name + ' ' + (r.note || '')).normalize('NFC')
  if (r.amount > 0) {
    for (const cat of ['Gehalt', 'Erstattungen']) {
      const hit = rules[cat].exec(text)
      if (hit) return { cat, match: hit[0] }
    }
  }
  for (const [cat, pattern] of categoryRules) {
    if (r.amount > 0 && spendingOnly.has(cat)) continue
    const hit = pattern.exec(text)
    if (hit) return { cat, match: hit[0] }
  }
  if (r.amount < 0) {
    const hit =
      businessMatch(r.name.normalize('NFC')) || businessMatch((r.note || '').normalize('NFC'))
    if (hit) return hit
  }
  const station = /bahnhof/i.exec(text)
  if (station) return { cat: 'Mobilität', match: station[0] }
  return { cat: r.amount > 0 ? 'Einnahmen' : 'Sonstiges' }
}
export function learnedCategory(r, s) {
  const shop = findShop(r, s)
  if (shop && r.amount < 0 && s.tags['shop:' + shop.id]) return s.tags['shop:' + shop.id]
  if (shop?.edited && r.amount < 0) return ''
  // Do not apply a generic processor rule to unrelated payees.
  if (
    shop &&
    /^(paypal|klarna|stripe|sumup|kartenzahlung|visa|mastercard)\b/i.test(r.name) &&
    !findShop({ name: r.name }, s)
  )
    return ''
  return s.tags[merchant(r)] || s.tags[key(r)]
}
export const modelThreshold = 0.85
export function categoryInfo(r, s) {
  if (r.transfer) return { cat: 'Umbuchung', transfer: true }
  if (r.cat) return { cat: r.cat, manual: true }
  const learned = learnedCategory(r, s)
  if (learned) return { cat: learned, learned: true }
  if (r.amount < 0) {
    const shop = findShop(r, s)
    if (shop) return { cat: shop.cat, match: shop.name, shop: true }
    const code = mccCategory(r.mcc)
    if (code) return { cat: code, match: 'MCC ' + r.mcc, mcc: true }
  }
  // Only cache text matches. User corrections are evaluated on every call.
  const cached = automaticMatches.get(r)
  let result
  if (cached && cached.name === r.name && cached.note === r.note && cached.amount === r.amount)
    result = cached.result
  else {
    result = classifyText(r)
    automaticMatches.set(r, { name: r.name, note: r.note, amount: r.amount, result })
  }
  if (s.mlEnabled === false || !r.ml || (result.match && (!result.term || result.exact)))
    return result
  const { cat, score } = r.ml
  if (
    !Object.hasOwn(rules, cat) &&
    !Object.hasOwn(families, cat) &&
    !Object.hasOwn(s.labels || {}, cat)
  )
    return result
  if (score >= modelThreshold) return { cat, model: true, score }
  return score >= 0.5 ? { ...result, suggestion: cat, score } : result
}
export function category(r, s) {
  return categoryInfo(r, s).cat
}
export const sum = (rows) => rows.reduce((n, r) => n + r.amount, 0)
// Groups sorted rows by day. The limit never splits a day, so daily totals stay complete.
export function dayGroups(rows, limit = Infinity) {
  const groups = []
  let shown = 0
  for (const r of rows) {
    let group = groups.at(-1)
    if (group?.date !== r.date) {
      if (shown >= limit) break
      group = { date: r.date, rows: [] }
      groups.push(group)
    }
    group.rows.push(r)
    shown++
  }
  for (const group of groups) {
    const counted = group.rows.filter((r) => !r.transfer)
    group.total = counted.length ? sum(counted) : null
  }
  return { groups, remaining: rows.length - shown }
}
export const merchant = (r) =>
  key(r)
    .replace(/\s+(?:filiale\s*)?#?\d{3,}.*$/i, '')
    .trim() || key(r)
export const cycleKey = (r) =>
  (r.account && r.account !== 'main' ? r.account + ':' : '') +
  merchant(r) +
  '|' +
  Math.sign(r.amount)
export function learn(s, r, cat) {
  const shop = findShop(r, s)
  const tag = shop && r.amount < 0 ? 'shop:' + shop.id : merchant(r)
  if (cat && cat !== 'Umbuchung') s.tags[tag] = cat
  else if (!cat) {
    delete s.tags[tag]
    delete s.tags[merchant(r)]
  }
}
// Migrate renamed built-ins once, retaining explicit assignments and custom metadata.
const oldLabels = {
  'Essen & Trinken': 'Restaurants',
  Lieferdienste: 'Restaurants',
  'Musik & Streaming': 'Streaming',
  'KI & Software': 'Software',
}
function migrateLabels(s) {
  if (s.shopSchema >= 1) return
  const rename = (name, r) => {
    if (name === 'KI & Software' && r && findShop(r, s)?.cat === 'KI-Abos') return 'KI-Abos'
    return Object.hasOwn(oldLabels, name) ? oldLabels[name] : name
  }
  for (const r of s.rows) if (r.cat) r.cat = rename(r.cat, r)
  for (const k of Object.keys(s.tags)) s.tags[k] = rename(s.tags[k], { name: k })
  for (const p of Object.values(s.plans))
    if (p.cat) p.cat = rename(p.cat, p.source || { name: p.title })
  for (const [from, to] of Object.entries(oldLabels))
    if (s.labels[from] && !s.labels[to]) {
      s.labels[to] = s.labels[from]
      delete s.labels[from]
    }
  for (const meta of Object.values(s.labels)) if (meta.parent) meta.parent = rename(meta.parent)
  s.shopSchema = 1
}
// Later renames and merges of built-ins also cover merchant rules and model results.
const mergedLabels = { Geschenke: 'Geschenke & Spenden', Domains: 'Hosting & Server' }
const regroupedLabels = {
  Alltag: 'Lifestyle',
  'Technik & Internet': 'Lifestyle',
  'Freizeit & Kultur': 'Freizeit',
  'Haus & Wohnung': 'Wohnen',
  Einkommen: 'Einnahmen',
  'Sparen & Anlegen': 'Sparen',
}
// These were merged into an existing or broader category, which keeps its own appearance.
const droppedStyles = ['Domains', 'Alltag', 'Technik & Internet']
const formerFamilies = {
  '': ['Geschenke & Spenden'],
  Alltag: ['Lebensmittel', 'Shopping', 'Restaurants', 'Körperpflege'],
  'Technik & Internet': [
    'KI-Abos',
    'Software',
    'Hosting & Server',
    'Digitale Dienste',
    'Kommunikation',
  ],
  'Freizeit & Kultur': ['Streaming', 'Gaming', 'Veranstaltungen', 'Reisen', 'Bildung'],
  'Haus & Wohnung': ['Haushalt', 'Baumarkt & Einrichtung'],
  Finanzen: ['Erstattungen'],
}
function mergeLabels(s) {
  if (s.shopSchema >= 3) return
  const renamed = s.shopSchema >= 2 ? regroupedLabels : { ...mergedLabels, ...regroupedLabels }
  const rename = (name) => (Object.hasOwn(renamed, name) ? renamed[name] : name)
  for (const r of s.rows) {
    if (r.cat) r.cat = rename(r.cat)
    if (r.ml) r.ml = { ...r.ml, cat: rename(r.ml.cat) }
  }
  for (const k of Object.keys(s.tags)) s.tags[k] = rename(s.tags[k])
  for (const item of [...Object.values(s.plans), ...Object.values(s.shops || {})])
    if (item.cat) item.cat = rename(item.cat)
  for (const [from, to] of Object.entries(renamed)) {
    if (s.labels[from] && !droppedStyles.includes(from)) s.labels[to] ??= s.labels[from]
    delete s.labels[from]
  }
  // Built-ins move with the new structure unless the user had placed them elsewhere.
  for (const [name, meta] of Object.entries(s.labels)) {
    if (Object.hasOwn(families, name)) meta.parent = ''
    else if (formerFamilies[meta.parent]?.includes(name)) meta.parent = parentOf({}, name)
    else if (meta.parent) meta.parent = rename(meta.parent)
  }
  // A former main category can be a subcategory now. Keep two levels.
  for (const meta of Object.values(s.labels))
    if (meta.parent) meta.parent = parentOf(s, meta.parent) || meta.parent
  s.shopSchema = 3
}
function personKey(name) {
  const words =
    String(name || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .match(/\p{L}+/gu) || []
  return words.length >= 2 &&
    !words.some((w) =>
      [
        'bank',
        'gmbh',
        'ag',
        'paypal',
        'visa',
        'se',
        'revolut',
        'top',
        'transfer',
        'umbuchung',
      ].includes(w),
    )
    ? words.sort().join(' ')
    : ''
}

function ownerEvidence(s) {
  const names = new Set((s.ownerNames || []).map(personKey).filter(Boolean))
  const ids = new Map()
  for (const a of s.accounts || []) if (a.own) ids.set(a.own, a.id)
  for (const r of s.rows) if (r.own) ids.set(r.own, r.account)
  const linked = (r) => r.peer && ids.has(r.peer) && ids.get(r.peer) !== r.account
  for (const r of s.rows)
    if (linked(r) && !r.noTransfer && personKey(r.name)) names.add(personKey(r.name))
  const matches = (r) => !r.noTransfer && (linked(r) || names.has(personKey(r.name)))
  return { matches, names }
}
export function prepare(s) {
  s.accounts ??= [{ id: 'main', name: 'Girokonto', kind: 'Girokonto', balance: s.balance }]
  s.balance = s.accounts.reduce((v, a) => v + a.balance, 0)
  Object.setPrototypeOf(s.tags, null)
  for (const a of s.accounts)
    a.kind = ['Tagesgeld', 'Sparkonto'].includes(a.kind) ? 'Sparkonto' : 'Girokonto'
  s.labels ??= {}
  Object.setPrototypeOf(s.labels, null)
  s.plans ??= {}
  migrateLabels(s)
  mergeLabels(s)
  const pos = new Map()
  for (const r of s.rows) {
    r.account ??= 'main'
    r.transfer = r.cat === 'Umbuchung'
    if (r.amount > 0 && !r.noTransfer) {
      if (!pos.has(r.amount)) pos.set(r.amount, [])
      pos.get(r.amount).push(r)
    }
  }
  const owner = ownerEvidence(s)
  const possible = [],
    pairs = [],
    seen = new Set()
  for (const r of s.rows) {
    if (r.amount >= 0 || r.noTransfer) continue
    for (const p of pos.get(-r.amount) || []) {
      if (p.account === r.account) continue
      const gap = Math.abs(Date.parse(p.date) - Date.parse(r.date)) / 86400000
      if (gap > 4) continue
      if (!r.transfer && !p.transfer) possible.push({ r, p, gap })
      const linked = (r.peer && r.peer === p.own) || (p.peer && p.peer === r.own)
      const hint =
        (/\brevolut\b/i.test(r.name) &&
          /top[ -]?up/i.test(p.name) &&
          s.accounts.some((a) => a.id === p.account && /revolut/i.test(a.name))) ||
        /umbuchung|übertrag|eigenüberweisung|kreditkartenabrechnung|kartenabrechnung|visa abrechnung|internal transfer/i.test(
          [r.name, r.note, p.name, p.note].join(' '),
        )
      if (
        linked ||
        (owner.matches(r) && owner.matches(p)) ||
        hint ||
        r.transfer ||
        p.transfer ||
        (key(r) === key(p) && gap === 0)
      )
        pairs.push({
          r,
          p,
          score: (r.transfer && p.transfer ? 40 : linked ? 20 : hint ? 10 : 5) - gap,
        })
    }
  }
  for (const { r, p } of pairs.sort((a, b) => b.score - a.score)) {
    if (seen.has(p) || seen.has(r)) continue
    p.transfer = r.transfer = true
    seen.add(p)
    seen.add(r)
    // Only selected transfer pairs supply aliases. Never infer ownership from a surname alone.
    const name = personKey(r.name)
    if (name && name === personKey(p.name)) owner.names.add(name)
    if ((r.peer && r.peer === p.own) || (p.peer && p.peer === r.own)) {
      for (const item of [r, p]) if (personKey(item.name)) owner.names.add(personKey(item.name))
    }
  }
  Object.defineProperty(s, 'ownerMatch', { configurable: true, value: owner.matches })
  // Derived references stay out of JSON and backups.
  Object.defineProperty(s, 'possible', {
    configurable: true,
    value: possible
      .filter(({ r, p }) => !seen.has(r) && !seen.has(p))
      .sort((a, b) => a.gap - b.gap),
  })
  return s
}
const validStart = (d) =>
  typeof d === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) &&
  iso(new Date(d)) === d
export function setContract(s, oldId, { name, account, amount, start, interval, cat, title, end }) {
  name = name.trim()
  if (!name || !s.accounts.some((a) => a.id === account))
    throw Error('Bitte Zahlungspartner und Konto angeben.')
  if (!Number.isSafeInteger(amount) || !amount)
    throw Error('Bitte einen Betrag größer als null angeben.')
  if (!validStart(start) || ![1, 2, 3, 6, 12].includes(interval))
    throw Error('Bitte Termin und Intervall prüfen.')
  if (end && !validStart(end)) throw Error('Bitte das Vertragsende prüfen.')
  const source = { name, account, amount }
  const base = cycleKey(source)
  if (
    Object.entries(s.plans).some(
      ([k, p]) =>
        k !== oldId &&
        p.source &&
        cycleKey(p.source) === base &&
        p.start === start &&
        p.amount === Math.abs(amount) &&
        s.cycles[k] === interval,
    )
  )
    throw Error('Dieser Vertrag existiert bereits.')
  let id =
    oldId && s.plans[oldId]?.source && cycleKey(s.plans[oldId].source) === base ? oldId : base
  if (id !== oldId && (s.plans[id] || s.cycles[id] != null)) {
    let n = 2
    while (s.plans[base + '#' + n] || s.cycles[base + '#' + n] != null) n++
    id = base + '#' + n
  }
  if (oldId && oldId !== id) for (const r of s.rows) if (r.contractId === oldId) delete r.contractId
  if (oldId && oldId !== id) {
    delete s.plans[oldId]
    delete s.cycles[oldId]
  }
  s.plans[id] = { source, start, cat, title, amount: Math.abs(amount), ...(end ? { end } : {}) }
  s.cycles[id] = interval
  return id
}
function upcoming(start, today, interval) {
  if (start > today) return start
  const months =
    (Number(today.slice(0, 4)) - Number(start.slice(0, 4))) * 12 +
    Number(today.slice(5, 7)) -
    Number(start.slice(5, 7))
  const offset = Math.floor(months / interval) * interval
  const date = month(start, offset)
  return date > today ? date : month(start, offset + interval)
}
// Keep raw partner keys for existing plans. Only merge aliases with a strong identifier.
export function partnerName(r, s) {
  const name = merchant(r)
  if (/kontoführungspreis|kontofuehrungspreis/i.test(r.name + ' ' + (r.note || '')))
    return 'Kontoführung'
  if (/^(stok )?staatsoberkasse\b/.test(name)) return name.replace(/^stok /, '')
  const processor = /^(paypal|klarna|stripe|sumup)\b/.test(name)
  if (processor && /\bapple (services|com\/bill)\b/i.test(r.note || '')) return 'Apple Services'
  const shop = findShop(r, s)
  if (
    shop &&
    (processor ||
      ['Streaming', 'KI-Abos', 'Wohnen', 'Kommunikation', 'Hosting & Server'].includes(shop.cat) ||
      shop.name === 'Vattenfall')
  )
    return shop.name
  return name.replace(/\s+(gmbh|ag|se|gmbh & co kg)$/, '')
}
function purpose(r) {
  const text = r.note || ''
  return (
    text.match(/\b(miete|strom|gas|nebenkosten|kaltmiete|warmmiete)\b/i)?.[0].toLowerCase() ||
    text.match(/mandatereference:\s*([^,\s]+)/i)?.[1] ||
    ''
  )
}
function trackRows(rows) {
  const tracks = []
  for (const r of rows.slice().sort((a, b) => a.date.localeCompare(b.date))) {
    let best,
      score = Infinity
    for (const t of tracks) {
      const prev = t.at(-1),
        gap = distance(r.date, prev.date)
      if (gap < 22 || gap > 372) continue
      const n = Math.round(gap / 30.44)
      if (![1, 2, 3, 6, 12].includes(n)) continue
      const delta = Math.abs(distance(month(prev.date, n), r.date))
      if (delta > 5) continue
      const diff = Math.abs(r.amount - prev.amount) / Math.abs(prev.amount)
      const a = purpose(r),
        b = purpose(prev)
      if (a && b && a !== b && diff > 0.15) continue
      const cost = delta + Math.min(diff * 12, 8) + (a && b && a !== b ? 6 : 0) + n
      if (cost < score) {
        score = cost
        best = t
      }
    }
    if (best) best.push(r)
    else tracks.push([r])
  }
  return tracks
}
export function contractGroups(s, today) {
  const buckets = new Map(),
    groups = new Map()
  const add = (id, r) => {
    if (!groups.has(id)) groups.set(id, [])
    if (r) groups.get(id).push(r)
  }
  const bucket = (r) => {
    const id = cycleKey({ ...r, name: partnerName(r, s) })
    if (!buckets.has(id)) buckets.set(id, { rows: [], manual: [] })
    return buckets.get(id)
  }
  for (const [id, p] of Object.entries(s.plans || {})) {
    if (p.source && s.accounts?.some((a) => a.id === p.source.account)) {
      bucket(p.source).manual.push([id, p])
      add(id)
    }
  }
  for (const r of s.rows) {
    if (r.transfer || r.date > today) continue
    if (r.contractId) {
      if (r.contractId !== 'none') add(r.contractId, r)
      continue
    }
    bucket(r).rows.push(r)
  }
  for (const [canonical, { rows, manual }] of buckets) {
    const rest = []
    for (const r of rows) {
      let match,
        best = Infinity
      for (const [id, p] of manual) {
        const dom = +p.start.slice(-2)
        const delta = Math.min(
          ...[-1, 0, 1].map((n) => Math.abs(distance(month(r.date, n, dom), r.date))),
        )
        const diff = Math.abs(Math.abs(r.amount) - p.amount) / p.amount
        const cost = delta + Math.min(diff * 20, 15)
        if (cost < best && (diff < 0.16 || (delta <= 4 && diff <= 0.5))) {
          match = id
          best = cost
        }
      }
      if (match) add(match, r)
      else rest.push(r)
    }
    if (!rest.length) continue
    const keys = [...new Set(rest.map(cycleKey))]
    const pinned = [...new Set([...keys, canonical])].filter(
      (k) => !s.plans?.[k]?.source && (s.plans?.[k] || s.cycles[k] != null),
    )
    if (pinned.length > 1) {
      for (const r of rest) add(cycleKey(r), r)
      continue
    }
    const base = pinned[0] || canonical
    if (s.cycles[base] === 0) continue
    const generic =
      /^(paypal|klarna|stripe|sumup)\b/.test(merchant(rest[0])) && canonical === cycleKey(rest[0])
    const cat = category(rest[0], s)
    const canSplit =
      rest[0].amount > 0 ||
      (!everyday.has(cat) &&
        !everyday.has(parentOf(s, cat)) &&
        !['Restaurants', 'Lebensmittel', 'Körperpflege'].includes(cat))
    const tracks =
      canSplit &&
      rest.length >= 3 &&
      rest
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date))
        .some((r, i, sorted) => i && distance(r.date, sorted[i - 1].date) < 19)
        ? trackRows(rest)
        : []
    const recurring = tracks.filter(
      (t) => t.length >= 2 && (t.length >= 3 || t[0].amount === t[1].amount),
    )
    const split =
      (recurring.length >= 2 &&
        (rest[0].amount > 0 ||
          (recurring.length <= 6 &&
            recurring.some(
              (t) =>
                t.length >= 3 ||
                purpose(t[0]) ||
                t[0].amount !== recurring[0][0].amount ||
                canonical !== cycleKey(t[0]),
            )))) ||
      (recurring.length && (rest[0].amount > 0 || generic))
    if (generic && !pinned.length && !manual.length) continue
    if (!split && !manual.length) {
      for (const r of rest) add(base, r)
      continue
    }
    // Reuse a saved track identifier when older history is imported.
    const savedIds = new Set([
      ...Object.keys(s.cycles),
      ...Object.keys(s.plans || {}),
      ...(s.excludedPayments || []).flatMap((value) => {
        try {
          return [JSON.parse(value)[0]]
        } catch {
          return []
        }
      }),
    ])
    const used = new Set()
    const candidates = split
      ? recurring
      : [rest.slice().sort((a, b) => a.date.localeCompare(b.date))]
    if (pinned.length && s.plans?.[base]?.amount)
      candidates.sort(
        (a, b) =>
          Number(b.some((r) => Math.abs(r.amount) === s.plans[base].amount)) -
          Number(a.some((r) => Math.abs(r.amount) === s.plans[base].amount)),
      )
    for (const t of candidates) {
      const first = t[0]
      const suffix = '|' + first.date + '|' + first.amount
      let id =
        t
          .map((r) => base + '|' + r.date + '|' + r.amount)
          .find((key) => savedIds.has(key) && !used.has(key)) || base + suffix
      if (pinned.length && !used.size) id = base
      if (used.has(id)) id += '|' + used.size
      used.add(id)
      for (const r of t) add(id, r)
    }
  }
  return groups
}
function salaryEstimate(rows) {
  const values = rows.slice(0, 12).map((r) => r.amount)
  // Up to two higher deposits may include bonuses. Never skip a lower paycheck.
  for (let i = 0; i <= 2 && i + 3 <= values.length; i++) {
    const base = values[i]
    if (
      values.slice(0, i).every((x) => x > base) &&
      values.slice(i, i + 3).every((x) => Math.abs(x - base) <= base * 0.015)
    )
      return base
  }
  const counts = new Map()
  for (const v of values) counts.set(v, (counts.get(v) || 0) + 1)
  const [mode, count] = [...counts].sort((a, b) => b[1] - a[1])[0]
  if (count >= 3 && count >= values.length / 3) return mode
  return values.length >= 5
    ? values.sort((a, b) => a - b)[Math.floor(values.length / 2)]
    : values[0]
}
// TARGET closing days, including Good Friday and Easter Monday.
function bankDay(d, direction) {
  if (!direction) return d
  for (; ; d = day(d, direction)) {
    const year = +d.slice(0, 4)
    const century = Math.floor(year / 100),
      gold = year % 19
    const h =
      (19 * gold + century - Math.floor(century / 4) - Math.floor((8 * century + 13) / 25) + 15) %
      30
    const i = h - Math.floor(h / 28) * (1 - Math.floor(29 / (h + 1)) * Math.floor((21 - gold) / 11))
    const j = (year + Math.floor(year / 4) + i + 2 - century + Math.floor(century / 4)) % 7
    const easter = day(year + '-03-22', i - j)
    if (
      ![0, 6].includes(new Date(d).getUTCDay()) &&
      !['01-01', '05-01', '12-25', '12-26'].includes(d.slice(5)) &&
      d !== day(easter, -2) &&
      d !== day(easter, 1)
    )
      return d
  }
}
function dueDate(nominal, shift, direction) {
  return bankDay(day(nominal, shift), direction)
}
export function contracts(
  s,
  today,
  { includeEnded = false, includeToday = false, retainFrom = null, ownerReview = null } = {},
) {
  const cutoff = retainFrom ? day(retainFrom, -1) : includeToday ? day(today, -1) : today
  const ownerMatch = s.ownerMatch || ownerEvidence(s).matches
  const groups = contractGroups(s, today)
  const list = []
  for (const [id, rows] of groups) {
    rows.sort((a, b) => b.date.localeCompare(a.date))
    const plan = s.plans?.[id] || {}
    const source = plan.source
    const [last = source, prev] = rows
    const manual = s.cycles[id]
    if (manual === 0) continue
    let interval = [1, 2, 3, 6, 12].includes(manual) ? manual : 0,
      variable = false
    if (!interval) {
      if (!prev) continue
      interval = [1, 2, 3, 6, 12].find(
        (n) => Math.abs(Date.parse(month(prev.date, n)) - Date.parse(last.date)) <= 4 * 86400000,
      )
      if (!interval) continue
      const older = rows[2]
      const stable =
        older &&
        Math.abs(Date.parse(month(older.date, interval)) - Date.parse(prev.date)) <= 6 * 86400000
      variable = Math.abs(last.amount - prev.amount) > Math.abs(prev.amount) * 0.15
      if (!stable && variable) continue
      const consistent =
        stable && Math.abs(older.amount - prev.amount) <= Math.abs(prev.amount) * 0.15
      if (
        !consistent &&
        last.amount < 0 &&
        [
          'Lebensmittel',
          'Shopping',
          'Restaurants',
          'Mobilität',
          'Körperpflege',
          'Drogerie',
          'Bargeld',
        ].includes(category(last, s)) &&
        !/abo|subscription|deutschlandticket/i.test(last.name + ' ' + (last.note || ''))
      )
        continue
    }
    const dates = rows.slice(0, 2).map((r) => +r.date.slice(-2))
    const scheduled = source && validStart(plan.start)
    if (!last || (!scheduled && !rows.length)) continue
    const dom = scheduled
      ? Number(plan.start.slice(-2))
      : (Number.isInteger(plan.dom) && plan.dom > 0 && plan.dom <= 31 ? plan.dom : 0) ||
        (Math.abs(dates[0] - dates[1]) > 20 ? dates[0] : Math.max(...dates))
    const shift = scheduled || plan.dom ? 0 : dateBias(s, id, rows, today, dom)
    let nominal = scheduled
      ? upcoming(plan.start, cutoff, interval)
      : month(last.date, interval, dom)
    if (scheduled) {
      while (nominal <= day(today, 4)) {
        const following = month(nominal, interval, dom)
        if (!rows.some((r) => r.date >= day(nominal, -4) && r.date < day(following, -4))) break
        nominal = following
      }
    }
    const cat = plan.cat || category(last, s)
    const salary = last.amount > 0 && cat === 'Gehalt'
    const direction =
      scheduled ||
      plan.dom ||
      rows.length < 3 ||
      rows.slice(0, 6).some((r) => bankDay(r.date, 1) !== r.date)
        ? 0
        : salary
          ? -1
          : 1
    let next = dueDate(nominal, shift, direction)
    if (!manual && day(next, 5) < (retainFrom || today)) continue
    while (next <= cutoff) {
      nominal = month(nominal, interval, dom)
      next = dueDate(nominal, shift, direction)
    }
    const end = validStart(plan.end) ? plan.end : null
    if (end && (next > end || (retainFrom && end < today))) {
      if (!includeEnded) continue
      next = null
    }
    const increase =
      prev && last.amount < prev.amount && last.amount < 0 ? prev.amount - last.amount : 0
    const foreign = rows
      .slice(0, 2)
      .some((r) => /\b(USD|GBP|JPY|CHF|CAD|AUD|TRY|PLN|SEK|NOK|DKK)\b/i.test(r.note || ''))
    const planned =
      Number.isSafeInteger(plan.amount) && plan.amount > 0
        ? Math.sign(last.amount) * plan.amount
        : salary && rows.length
          ? salaryEstimate(rows)
          : last.amount
    // Never delete bookings or override an explicitly confirmed schedule.
    if (!manual && !source && !last.contractId && ownerMatch(last)) {
      ownerReview?.push({ ...last, id, rows, interval, dom, uncertain: true, possibleOwner: true })
      continue
    }
    list.push({
      ...last,
      name:
        plan.title ||
        source?.name ||
        (['Kontoführung', 'Apple Services'].includes(partnerName(last, s))
          ? partnerName(last, s)
          : last.name),
      cat,
      direction,
      reason: plan.amount
        ? 'Manueller Planbetrag'
        : salary
          ? planned !== last.amount
            ? 'Typisches Gehalt aus bis zu zwölf Zahlungen · mögliche Sonderzahlung'
            : 'Letztes Gehalt · Schätzung'
          : 'Letzte Zahlung',
      uncertainty:
        !plan.amount &&
        (variable || rows.length < 3 || (salary && rows.some((r) => r.amount !== planned))),
      amount: planned,
      foreign,
      variable: variable || rows.slice(1, 4).some((r) => r.amount !== last.amount),
      increase,
      id,
      rows,
      next,
      end,
      nominal,
      shift,
      interval,
      dom,
      manual: !!manual,
    })
  }
  return list.sort((a, b) => (a.next || '9999').localeCompare(b.next || '9999'))
}
// Use completed one-day forecasts only. A changed set of accounts starts a new series.
function archiveFor(s, today) {
  if (!s.archive?.length) return []
  const ids = JSON.stringify((s.accounts || []).map((a) => a.id).sort())
  return (s.archive || []).filter(
    (a) => a.ids === ids && a.date < today && a.date >= day(today, -90),
  )
}
const distance = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000)
function dateBias(s, id, rows, today, dom) {
  const errors = []
  for (const a of archiveFor(s, today)) {
    if (!a.due.includes(id) || distance(today, a.date) < 6) continue
    const hits = rows.map((r) => distance(r.date, a.date) - 1).filter((d) => Math.abs(d) <= 4)
    if (hits.length === 1) {
      // The inferred day may already have moved since that forecast.
      const expected = day(a.date, 1)
      const residual = hits[0] - distance(month(expected, 0, dom), expected)
      if (Math.abs(residual) <= 4) errors.push(residual)
    }
  }
  if (errors.length < 2) return 0
  errors.sort((a, b) => a - b)
  const median = errors[Math.floor(errors.length / 2)]
  return errors.filter((d) => d === median).length > errors.length / 2 ? median : 0
}
function dailyProfile(s, today, recent, fixed, days, active) {
  const groups = new Map(),
    weeks = Array(Math.ceil(days / 7)).fill(0)
  const spend = recent.filter((r) => r.amount < 0 && !fixed.has(r))
  for (const r of spend) weeks[Math.floor(distance(today, r.date) / 7)] -= r.amount
  const sorted = weeks.slice(0, Math.floor(days / 7)).sort((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length / 2)]
  const nonzero = sorted.filter((v) => v > 0)
  const typical = median || (nonzero.length >= 3 ? nonzero[Math.floor(nonzero.length / 2)] : 0)
  const cap = sorted.length >= 4 && typical > 0 ? typical * 2 : Infinity
  const weight = (i) => (days < 42 ? 1 : Math.pow(0.5, i / 45))
  const history = Array.from({ length: days }, (_, i) => day(today, -i))
  const salary = active.filter((c) => c.amount > 0 && category(c, s) === 'Gehalt')
  const paydays = salary.flatMap((c) =>
    c.rows.map((r) => r.date).filter((d) => distance(today, d) < 97),
  )
  const limit = day(today, 374)
  for (const c of salary)
    for (
      let d = c.nominal;
      d <= limit && (!c.end || day(d, c.shift) <= c.end);
      d = month(d, c.interval, c.dom)
    )
      paydays.push(day(d, c.shift))
  const afterPay = (d) => paydays.some((p) => d >= p && distance(d, p) < 7)
  const phase = salary.some((c) => c.rows.length >= 3) && days >= 56
  const weekday = (d) => new Date(d).getUTCDay()
  let total = 0,
    paid = 0
  const exposure = Array(7).fill(0)
  for (const [i, d] of history.entries()) {
    total += weight(i)
    exposure[weekday(d)] += weight(i)
    if (phase && afterPay(d)) paid += weight(i)
  }
  const archive = archiveFor(s, today)
    .filter((a) => distance(today, a.date) > 1)
    .slice(-35)
  const observed = new Set(archive.map((a) => day(a.date, 1)))
  for (const r of spend) {
    const name = category(r, s)
    if (!groups.has(name))
      groups.set(name, {
        name,
        dates: new Set(),
        week: Array(7).fill(0),
        paid: 0,
        actual: 0,
        total: 0,
      })
    const g = groups.get(name),
      age = distance(today, r.date)
    const amount = -r.amount * Math.min(1, cap / weeks[Math.floor(age / 7)])
    const w = amount * weight(age)
    g.dates.add(r.date)
    g.total += w
    g.week[weekday(r.date)] += w
    if (phase && afterPay(r.date)) g.paid += w
    if (observed.has(r.date)) g.actual += amount
  }
  for (const g of groups.values()) {
    const dates = [...g.dates].sort().reverse()
    const expected = archive.reduce(
      (v, a) => v + (Object.hasOwn(a.costs, g.name) ? a.costs[g.name] : 0),
      0,
    )
    const factor =
      observed.size >= 21 && expected && dates.length >= 4
        ? Math.max(0.8, Math.min(1.2, 1 + 0.35 * (g.actual / expected - 1)))
        : 1
    g.base = (g.total / total) * factor
    g.period =
      dates.length >= 4 &&
      [7, 14].find((n) =>
        dates.slice(0, 3).every((d, i) => Math.abs(distance(d, dates[i + 1]) - n) <= 1),
      )
    g.last = dates[0]
    if (g.period && distance(today, g.last) > g.period + 2) g.period = 0
    g.pattern = days >= 28 && dates.length >= 4 && dates.length < days * 0.8
    // Smooth sparse weekday samples toward the average, then normalize across the week.
    const rates = g.week.map((v, i) => (v + (2 * g.total) / total) / (exposure[i] + 2))
    g.rates = rates.map((v) => (v * 7) / rates.reduce((a, b) => a + b, 0))
  }
  const mean = sorted.reduce((a, b) => a + Math.min(b, cap), 0) / (sorted.length || 1)
  const deviation = Math.sqrt(
    sorted.reduce((v, w) => v + (Math.min(w, cap) - mean) ** 2, 0) / (sorted.length || 1),
  )
  const spread = sorted.length < 4 || !mean ? 0.45 : Math.min(0.6, Math.max(0.15, deviation / mean))
  function costs(date) {
    const items = []
    for (const g of groups.values()) {
      let value = g.base
      if (g.period) value *= distance(date, g.last) % g.period === 0 ? g.period : 0
      else if (g.pattern) {
        value *= g.rates[weekday(date)]
        if (paid && paid < total) {
          const share = paid / total
          const bias = Math.max(-0.15, Math.min(0.15, 0.4 * (g.paid / g.total - share)))
          value *= afterPay(date) ? 1 + bias / share : 1 - bias / (1 - share)
        }
      }
      if (value > 0) items.push({ name: g.name, value })
    }
    return items
  }
  return { costs, spread }
}
// The same period boundary applies to the calendar and account-specific forecasts.
export function paymentStart(s, today) {
  return incomePeriod(s, today)?.start || month(today, 0, 1)
}
export function paymentContracts(s, today, start = paymentStart(s, today)) {
  return contracts(s, today, { includeEnded: true, includeToday: true, retainFrom: start })
}
export function paymentKey(c, date = c.next) {
  return JSON.stringify([c.id, date])
}
export function setPaymentExcluded(s, c, excluded) {
  const keys = new Set(s.excludedPayments || [])
  if (excluded) keys.add(paymentKey(c))
  else keys.delete(paymentKey(c))
  s.excludedPayments = [...keys]
}
// Expand each series without modifying the contract objects used by the editor.
export function payments(s, today, end, series = paymentContracts(s, today)) {
  const excluded = new Set(s.excludedPayments || [])
  const events = []
  for (const c of series) {
    let { next, nominal } = c
    while (next && next <= end && (!c.end || next <= c.end)) {
      const following = month(nominal, c.interval, c.dom)
      // Manual due dates are anchored to the plan. A late posting settles the
      // occurrence until the next early-payment window opens.
      const paid =
        s.plans?.[c.id]?.source &&
        c.rows.some((r) => r.date >= day(next, -4) && r.date < day(following, -4))
      if (!paid)
        events.push({
          ...c,
          nominal,
          next,
          date: next,
          salary: c.amount > 0 && category(c, s) === 'Gehalt',
          overdue: next < today,
          excluded: excluded.has(paymentKey(c, next)),
        })
      nominal = following
      next = dueDate(nominal, c.shift, c.direction)
    }
  }
  return events.sort((a, b) => a.date.localeCompare(b.date))
}
export function pendingRows(s) {
  return (s.accounts || [])
    .flatMap((a) => a.pending || [])
    .sort((a, b) => a.date.localeCompare(b.date))
}

// Reserve each occurrence at most once, even for parallel equal subscriptions.
export function scheduledPayments(s, today, end, series = paymentContracts(s, today)) {
  const events = payments(s, today, end, series)
  const matched = new Set()
  const pending = []
  for (const r of pendingRows(s)) {
    const date = r.date < today ? today : r.date
    if (date > end) continue
    const name = partnerName(r, s)
    const match = events
      .filter((e) => {
        if (
          matched.has(e) ||
          e.account !== r.account ||
          e.amount !== r.amount ||
          Math.abs(distance(date, e.date)) > 4
        )
          return false
        const source = e.rows[0] || s.plans?.[e.id]?.source || e
        return (
          name &&
          r.name !== 'Bankbuchung' &&
          name === partnerName(source, s) &&
          (!purpose(source) || !purpose(r) || purpose(source) === purpose(r))
        )
      })
      .sort((a, b) => Math.abs(distance(date, a.date)) - Math.abs(distance(date, b.date)))[0]
    if (match) matched.add(match)
    pending.push({
      ...r,
      date,
      originalDate: r.date,
      matchedContract: match?.id,
      cat: match?.cat || category(r, s),
    })
  }
  return [...events.filter((e) => !matched.has(e)), ...pending].sort((a, b) =>
    a.date.localeCompare(b.date),
  )
}
export function forecast(s, today, n, mode = 'real', startOfPeriod = paymentStart(s, today)) {
  // Keep historical contract charges out of estimated daily spending even after cancellation.
  const series = paymentContracts(s, today, startOfPeriod)
  const schedule = new Map()
  const included = new Set(
    (s.accounts || [])
      .filter((a) => ['ITAV', 'CLAV', 'XPCD'].includes(a.balanceType))
      .map((a) => a.id),
  )
  for (const event of scheduledPayments(s, today, day(today, n), series)) {
    // Available/expected balances may already include holds.
    if (event.pending && included.has(event.account)) continue
    if (event.excluded) continue
    const bucket = event.date <= today ? day(today, 1) : event.date
    if (!schedule.has(bucket)) schedule.set(bucket, [])
    schedule.get(bucket).push(event)
  }
  const active = series.filter((c) => c.next)
  const fixed = new Set(series.flatMap((c) => c.rows.filter((r) => !c.end || r.date <= c.end)))
  const start = day(today, -89)
  const recent = s.rows.filter((r) => !r.transfer && r.date >= start && r.date <= today)
  const first = recent.reduce((a, r) => (r.date < a ? r.date : a), today)
  const days = Math.max(1, 1 + distance(today, first))
  const { costs, spread } =
    mode === 'fixed' ? { spread: 0 } : dailyProfile(s, today, recent, fixed, days, active)
  let balance = s.balance,
    low = balance,
    high = balance,
    total = 0
  const points = []
  for (let i = 1; i <= n; i++) {
    const date = day(today, i)
    // The first projected balance includes unpaid amounts already due.
    const events = schedule.get(date) || []
    const items = mode === 'fixed' ? [] : costs(date)
    const estimates = items
      .map(({ name, value }) => ({
        name,
        amount: -Math.round(value * (mode === 'safe' ? 1 + spread : 1)),
      }))
      .filter((r) => r.amount)
    const variable = sum(estimates),
      known = sum(events)
    total += variable
    balance += known + variable
    low += known - items.reduce((v, r) => v + Math.round(r.value * (1 + spread)), 0)
    high += known - items.reduce((v, r) => v + Math.round(r.value * (1 - spread)), 0)
    points.push({ date, balance, events, estimates, variable, low, high })
  }
  return { points, daily: Math.round(total / n), days, spread }
}
export function captureForecast(s, today) {
  const archive = archiveFor(s, today)
  const { points } = forecast(s, today, 90)
  const costs = Object.fromEntries(points[0].estimates.map((r) => [r.name, -r.amount]))
  const ids = JSON.stringify(s.accounts.map((a) => a.id).sort())
  const due = contracts(s, today)
    .filter((c) => c.nominal === points[0].date)
    .map((c) => c.id)
  const balances = Object.fromEntries([1, 7, 30, 60, 90].map((n) => [n, points[n - 1].balance]))
  s.archive = [...archive, { date: today, ids, costs, due, balances }]
}
export function accuracy(s, today) {
  const archive = archiveFor(s, today)
  return [1, 7, 30, 60, 90].flatMap((n) => {
    const a = archive.find((a) => a.date === day(today, -n))
    return a ? [{ n, estimate: a.balances[n], error: s.balance - a.balances[n] }] : []
  })
}
function incomePeriod(s, today) {
  if (s.availableUntil === 'month') return { start: month(today, 0, 1), date: month(today, 1, 1) }
  const salaries = contracts(s, today).filter((c) => c.amount > 0 && category(c, s) === 'Gehalt')
  const salaryRows = new Map(salaries.flatMap((c) => c.rows.map((r) => [r, c.id])))
  const byId = new Map(salaries.map((c) => [c.id, c]))
  let last
  for (const r of s.rows) {
    if (r.transfer || r.amount <= 0 || r.date > today || (last && r.date <= last.date)) continue
    const id = salaryRows.get(r) ?? cycleKey(r)
    if (s.plans?.[id]?.end && !byId.has(id)) continue
    if (s.cycles[id] !== 0 && (byId.has(id) || category(r, s) === 'Gehalt')) last = r
  }
  // A planned payment alone never starts a new period.
  if (!last) return null
  const series = byId.get(salaryRows.get(last) ?? cycleKey(last))
  const planned = salaries[0]?.next
  let date = planned || month(last.date, 1)
  // Automatic series roll forward on the due date. Wait for the actual deposit
  // instead of reserving a second month's expenses when payroll is late.
  if (series) {
    const plan = s.plans?.[series.id]
    const due = plan?.source
      ? upcoming(plan.start, day(last.date, 4), series.interval)
      : dueDate(month(last.date, series.interval, series.dom), series.shift, series.direction)
    if (due < date) date = due
  }
  return { start: last.date, date }
}
export function available(s, today) {
  const period = incomePeriod(s, today)
  if (!period) return null
  const { start, date } = period
  const booked = s.rows.filter((r) => !r.transfer && r.date >= start && r.date <= today)
  const income = sum(booked.filter((r) => r.amount > 0))
  const spent = 0 - sum(booked.filter((r) => r.amount < 0))
  const days = Math.max(0, distance(date, today))
  const scheduled = scheduledPayments(s, today, day(date, -1), paymentContracts(s, today, start))
  const expected = scheduled.filter((r) => !r.excluded)
  const excluded = scheduled.filter((r) => r.excluded)
  const incoming = sum(expected.filter((r) => r.amount > 0))
  const fixed = 0 - sum(expected.filter((r) => r.amount < 0))

  return {
    start,
    date,
    days,
    income,
    spent,
    expected,
    incoming,
    fixed,
    booked,
    excluded,
    free: income + incoming - spent - fixed,
  }
}
export function review(s, today) {
  const cutoff = day(today, -30)
  const recent = s.rows.filter((r) => r.date > cutoff && r.date <= today)
  const spending = recent.filter((r) => !r.transfer && r.amount < 0)
  const open = spending.filter((r) => category(r, s) === 'Sonstiges')
  const result = { count: spending.length, open, comparison: null }
  const history = s.rows.filter((r) => r.date <= cutoff).map((r) => ({ ...r }))
  if (!history.some((r) => r.date <= day(cutoff, -29))) return result
  const past = prepare({
    ...s,
    accounts: s.accounts.map((a) => ({ ...a, pending: [] })),
    rows: history,
  })
  past.balance = s.balance - sum(recent)
  const { points, days } = forecast(past, cutoff, 30)
  if (days < 30) return result
  const due = points.slice(0, -4).flatMap((p) => p.events.map((c) => ({ ...c, date: p.date })))
  const matched = new Set()
  let amountError = 0
  for (const event of due) {
    const hit = recent
      .filter(
        (r) =>
          !matched.has(r) &&
          !r.transfer &&
          (r.contractId
            ? r.contractId === event.id
            : r.account === event.account &&
              Math.sign(r.amount) === Math.sign(event.amount) &&
              partnerName(r, s) === partnerName(event.rows[0] || event, s)) &&
          Math.abs(Date.parse(event.date) - Date.parse(r.date)) <= 4 * 86400000,
      )
      .sort((a, b) => Math.abs(a.amount - event.amount) - Math.abs(b.amount - event.amount))[0]
    if (hit) {
      matched.add(hit)
      amountError += Math.abs(hit.amount - event.amount)
    }
  }
  result.comparison = {
    estimate: points.at(-1).balance,
    due: due.length,
    hits: matched.size,
    amountError,
    days,
  }
  return result
}
export function applyBank(s, accounts) {
  for (const a of accounts) {
    const old = s.accounts.find((x) => x.id === a.id)
    if (old?.updated === a.updated && old) continue
    const prior = new Map(s.rows.filter((r) => r.account === a.id).map((r) => [r.bankId, r]))
    const { rows, ...meta } = a
    if (old) Object.assign(old, meta, { name: old.name, kind: old.kind })
    else s.accounts.push(meta)
    s.rows = s.rows.filter((r) => r.account !== a.id)
    for (const r of rows) {
      const prev = prior.get(r.bankId)
      s.rows.push({
        ...r,
        account: a.id,
        cat: prev?.cat,
        noTransfer: prev?.noTransfer,
        noTraining: prev?.noTraining,
        memo: prev?.memo,
        contractId: prev?.contractId,
        ml: prev?.ml,
      })
    }
  }
  return prepare(s)
}
export function cents(v) {
  let a = String(v).replace(/[\s€]/g, '').replace(/EUR/gi, '')
  if (a.includes(',')) a = a.replace(/\./g, '').replace(',', '.')
  if (!/^[+-]?\d+(\.\d{1,2})?$/.test(a) || Math.abs(+a) > 1e10) throw Error('Ungültiger Betrag')
  return Math.round(+a * 100)
}

// Main categories can be assigned directly, with or without subcategories.
export const families = {
  Drogerie: ['Körperpflege'],
  Einnahmen: ['Gehalt', 'Erstattungen'],
  'Essen & Trinken': ['Lebensmittel', 'Restaurants'],
  Finanzen: ['Umbuchung', 'Bankgebühren', 'Bargeld', 'Steuern & Abgaben'],
  Freizeit: ['Streaming', 'Gaming', 'Veranstaltungen', 'Reisen', 'Bildung'],
  Gesundheit: [],
  Haustiere: [],
  Kinder: [],
  Lifestyle: [
    'Shopping',
    'Geschenke & Spenden',
    'KI-Abos',
    'Software',
    'Hosting & Server',
    'Digitale Dienste',
  ],
  Mobilität: [],
  Sonstiges: [],
  Sparen: [],
  Versicherungen: [],
  Wohnen: ['Haushalt', 'Baumarkt & Einrichtung', 'Kommunikation'],
}
// Regular payments in these categories are everyday spending or income, not likely contracts.
const everyday = new Set([
  'Drogerie',
  'Einnahmen',
  'Essen & Trinken',
  'Haustiere',
  'Mobilität',
  'Shopping',
  'Bargeld',
])
export function expenseGroups(s, today, n) {
  const start = day(today, -n),
    groups = new Map()
  for (const r of s.rows) {
    if (r.transfer || r.amount >= 0 || r.date <= start || r.date > today) continue
    const cat = category(r, s),
      name = parentOf(s, cat) || cat
    if (!groups.has(name)) groups.set(name, { name, amount: 0, rows: [] })
    const group = groups.get(name)
    group.rows.push(r)
    group.amount -= r.amount
  }
  const list = [...groups.values()].sort(
    (a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'de'),
  )
  if (list.length > 5) {
    const rest = list.splice(4)
    list.push({ name: 'Weitere', amount: sum(rest), rows: rest.flatMap((g) => g.rows) })
  }
  return list
}
export function parentOf(s, name) {
  const item = s.labels?.[name]
  return item?.parent ?? Object.keys(families).find((k) => families[k].includes(name)) ?? ''
}
export function labelNames(s) {
  return [
    ...new Set([...Object.keys(families), ...Object.keys(rules), ...Object.keys(s.labels || {})]),
  ]
}
export function changeLabel(s, old, name, meta) {
  const names = labelNames(s)
  if (!name || name === 'Weitere' || (name !== old && names.includes(name)))
    throw Error('Bitte einen eindeutigen Namen wählen.')
  if (
    meta.parent &&
    (!names.includes(meta.parent) ||
      meta.parent === old ||
      parentOf(s, meta.parent) ||
      names.some((n) => old && parentOf(s, n) === old))
  )
    throw Error('Es sind zwei Ebenen möglich.')
  if (old && old !== name) {
    if (Object.hasOwn(rules, old) || Object.hasOwn(families, old))
      throw Error('Standardnamen bleiben erhalten.')
    for (const r of s.rows) if (r.cat === old) r.cat = name
    for (const plan of Object.values(s.plans)) if (plan.cat === old) plan.cat = name
    for (const k of Object.keys(s.tags)) if (s.tags[k] === old) s.tags[k] = name
    for (const shop of Object.values(s.shops || {})) if (shop.cat === old) shop.cat = name
    for (const item of Object.values(s.labels)) if (item.parent === old) item.parent = name
    delete s.labels[old]
  }
  s.labels[name] = meta
}
export function projected(s, id = '') {
  if (!id) return s
  const account = s.accounts.find((a) => a.id === id)
  if (!account) return s
  return {
    ...s,
    accounts: [account],
    ownerMatch: s.ownerMatch,
    balance: account.balance,
    rows: s.rows.filter((r) => r.account === id),
  }
}
export function coverage(balance, points) {
  const low = points.reduce((min, p) => (p.balance < min.balance ? p : min), { balance })
  return { low, first: balance < 0 ? { balance } : points.find((p) => p.balance < 0) }
}
export function irregular(s, today, active) {
  const review = []
  contracts(s, today, { ownerReview: review, retainFrom: paymentStart(s, today) })
  const covered = new Set([...active, ...review].flatMap((c) => c.rows))
  const groups = new Map(active.map((c) => [c.id, null]))
  for (const r of s.rows) {
    if (covered.has(r) || r.contractId) continue
    const k = cycleKey(r)
    if (
      r.transfer ||
      s.plans?.[k]?.end ||
      s.cycles[k] === 0 ||
      groups.get(k) === null ||
      r.date > today
    )
      continue
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push(r)
  }
  const possible = review
  for (const [id, rows] of groups) {
    if (!rows || rows.length < 3) continue
    rows.sort((a, b) => b.date.localeCompare(a.date))
    const last = rows[0],
      cat = category(last, s)
    if (last.date < day(today, -100) || everyday.has(cat) || everyday.has(parentOf(s, cat)))
      continue
    const gap = (a, b) => (Date.parse(a.date) - Date.parse(b.date)) / 86400000
    const gaps = [gap(last, rows[1]), gap(rows[1], rows[2])]
    if (gaps.some((n) => n < 18 || n > 105)) continue
    const interval = [1, 2, 3].sort(
      (a, b) => Math.abs(a * 30 - gap(last, rows[1])) - Math.abs(b * 30 - gap(last, rows[1])),
    )[0]
    possible.push({ ...last, id, rows, interval, uncertain: true })
  }
  return possible
}

export function monthlyGroups(rows, active, start, end) {
  const fixed = new Set(active.flatMap((c) => c.rows))
  const groups = [[], [], [], []]
  for (const r of rows) {
    if (r.date < start || r.date > end) continue
    groups[r.transfer ? 3 : r.amount > 0 ? 0 : fixed.has(r) ? 1 : 2].push(r)
  }
  return groups
}
// Recurring income that is still due between today and the given day.
export function expectedIncome(active, today, end) {
  return active.filter((c) => c.amount > 0 && c.next && c.next >= today && c.next <= end)
}

export function statementGroups(s, active, posted, expected, excluded) {
  const fixed = new Map(
    active.flatMap((c) => c.rows.filter((r) => !c.end || r.date <= c.end).map((r) => [r, c])),
  )
  const groups = [
    'Einnahmen',
    'Verträge',
    'Sparen & Anlegen',
    'Sonstige Ausgaben',
    'Nicht berücksichtigt',
  ].map((name) => ({ name, booked: [], pending: [], expected: [] }))
  for (const r of posted) {
    const c = fixed.get(r)
    const index = r.transfer
      ? 4
      : r.amount > 0
        ? 0
        : category(r, s) === 'Sparen' || c?.cat === 'Sparen'
          ? 2
          : c
            ? 1
            : 3
    groups[index].booked.push(r)
  }
  for (const r of expected) {
    const index =
      r.amount > 0 ? 0 : r.cat === 'Sparen' ? 2 : r.pending && !r.matchedContract ? 3 : 1
    groups[index][r.pending ? 'pending' : 'expected'].push(r)
  }
  groups[4].expected.push(...excluded)
  return groups
}
