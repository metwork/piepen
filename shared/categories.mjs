// Built-in categories, their hierarchy and the automatic categorization.
import { categoryName, special } from './category-names.mjs'
import { t } from './language.mjs'
import { findShop, mccCategory } from './merchants.mjs'
import { paidTo, serviceOf, viaService } from './payment-services.mjs'
import { key, merchant } from './rows.mjs'

export const rules = {
  // AI services, software, cloud storage and other online subscriptions.
  'Digitale Dienste':
    /anthropic|claude\.ai|openai|chatgpt|ollama|perplexity|mistral ai|github|jetbrains|adobe|microsoft 365|notion\.so|canva|figma|dropbox|bitwarden|1password|grammarly|cursor\.com|\bicloud\b|google one|\bfinanzguru\b|alldebrid|real-debrid|newshosting|usenet|nzb[ .-]|brave\.com|nordvpn|proton(vpn| ag)|mullvad|surfshark|patreon/i,
  'Hosting & Server':
    /hetzner|google cloud|digitalocean|cloudflare|ovh|netcup|contabo|linode|vultr|scaleway|amazon web services|ionos|strato|hostinger|vercel|render\.com|namesilo|namecheap|godaddy|united domains|porkbun|domainfactory|internetx|gandi\.net/i,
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
  Spenden: /spende/i,
  Geschenke: /geschenk|geburtstag/i,
  'Bücher & Zeitungen':
    /thalia|hugendubel|buchhandlung|bücherei|zeitung|zeit online|spiegel ?(?:\+|plus)|spiegel online|der spiegel|handelsblatt|readly|tolino|kindle unlimited/i,
  Bildung: /udemy|coursera|skillshare|hochschule|semesterbeitrag/i,
  Tierarzt: /tier(?:a|ä|ae)rzt|tierklinik|tierpraxis/i,
  'Futter & Tierbedarf': /fressnapf|zooplus|futterhaus|zooroyal|bitiba|tierbedarf|zoohandlung/i,
  Kinderbetreuung:
    /\bkita\b|kindergarten(?![ -]?(?:str|weg))|kindertages|kinderkrippe|tagesmutter|kinderbetreuung/i,
  'Schule & Förderung':
    /schulgeld|schulranzen|schulbedarf|nachhilfe|musikschule|klassenfahrt|schülerhilfe|studienkreis/i,
  Baufinanzierung:
    /baufinanzierung|immobilienfinanzierung|immobiliendarlehen|immobilienkredit|hypothek|bauspardarlehen|annuitätendarlehen/i,
  Kredit:
    /ratenkredit|kreditrate|darlehensrate|\bdarlehen\b|tilgungsrate|santander consumer|creditplus|consors finanz|bank11|auxmoney|smava|easycredit|teambank/i,
  Miete: /\bmiete\b|monatsmiete|kaltmiete|warmmiete|wohnungsmiete|mietzahlung/i,
  Wohnen: /immobil|hausverwaltung|wohnungs|nebenkosten|hausgeld/i,
  Rundfunkbeitrag: /rundfunk ard|rundfunkbeitrag|beitragsservice/i,
  'Steuern & Abgaben':
    /finanzamt|finanzkasse|steuerkasse|bundeskasse|hauptzollamt|bu(?:ß|ss)geld|(?:kfz-?|kraftfahrzeug|hunde|grund|gewerbe|einkommen)steuer/i,
  Sparen: /sparplan|sparrate|bausparkasse|bausparvertrag|wertpapier|\betf\b|tagesgeld|festgeld/i,
  Friseur:
    /fris(?:eur|ör|oer)(?![ -]?bedarf)|fris(?:ier|ur)|coiff(?:eur|euse|ure)|haar(?:schnitt|salon|studio|design|moden?|atelier|werk|lounge|kunst|zeit|genau|scharf)|\bhair|hairstyl|\bbarbers?\b|barbershop|\bbarbier\b/i,
  Drogerie: /rossmann|dm drogerie|fris(?:eur|ör|oer)[ -]?bedarf|kosmetikstudio|nagelstudio/i,
  Lebensmittel:
    /\b(rewe|aldi|lidl|edeka|kaufland|netto|penny|norma|tegut|denns|globus|supermarkt)\b|b(?:ä|ae)cker(?![ -]?str(?:a(?:ß|ss)e|\.))|backstube|backhaus|backshop|konditorei/i,
  Restaurants:
    /lieferando|wolt|deliveroo|uber\s*\*?\s*eats|foodora|\bimbis\b|imbiss|imbiß|d(?:ö|oe)ner|kebab|bistro|gastst(?:ä|ae)tte|gasthaus|trattoria|pizzeria|\bmensa\b|café|cafe|restaurant|pizza|sushi|\bburger|cheeseburger|coffee|mcdonald/i,
  'Tanken & Laden':
    /tankstelle|tank ?(?:&|und) ?rast|\b(aral|shell|esso|jet|avia|agip|orlen|totalenergies)\b|ionity|lades(?:ä|ae)ule|ladestrom|ladevorgang|plugsurfing|chargepoint/i,
  'Bus & Bahn':
    /(?<!auto)bahn(?!hof)|\b(bvg|mvv|mvg|hvv|vbb|vgn|kvb|rmv|vrr|vvs|flixbus|flixtrain)\b|deutschlandticket|nahverkehr|verkehrsbetriebe|verkehrsverbund/i,
  'Taxi & Sharing':
    /\b(uber|free ?now|bolt|taxi|share ?now|miles mobility|nextbike|lime|voi|carsharing|cambio|stadtmobil)\b|mietwagen|autovermietung|(?:leih|miet)(?:fahr)?r(?:a|ä|ae)d|\b(?:(?:fahr|motor|lasten)?rad|e?bike)[ -]?(?:ver(?:leih|miet)|sharing)|call[ -]?a[ -]?bike/i,
  Auto: /parkhaus|parkplatz|parkgeb(?:ü|ue)hr|parkschein|easypark|parkster|paybyphone|autowerkstatt|kfz-werkstatt|\bt(?:ü|ue)v\b|dekra|\badac\b|waschstra(?:ß|ss)e|autow(?:ä|ae)sche/i,
  Mobilität: /mobilität/i,
  Sport:
    /fitness|fitx|mcfit|\bgym\b|gymondo|clever fit|urban sports|wellpass|crossfit|\byoga|pilates|kletterhalle|boulder|schwimmbad|hallenbad/i,
  Kino: /\b(?!heimkino)[a-zäöü]*kino[a-zäöü]*|cineplex|cinemaxx/i,
  // Holiday pay and similar parts of a salary are no vacation.
  Urlaub:
    /urlaub(?!s(?:geld|abgelt|verg|entg|.{0,8}weihnacht))|hotel|airbnb|booking\.com|ferienwohnung/i,
  Bekleidung:
    /zalando|about you|h&m|\bc&a\b|primark|deichmann|snipes|peek ?& ?cloppenburg|tk ?maxx|new yorker|uniqlo|bekleidung|modehaus/i,
  Elektronik: /media\s?markt|saturn|apple store|cyberport|notebooksbilliger|gravis|euronics/i,
  Shopping: /amazon|amzn|ikea|otto\.de/i,
  Haushalt: /$^/,
  // On its own the word "Internet" only counts at the end or before a month. Elsewhere it is often
  // part of a name or an address. The DSL Bank grants loans.
  'Internet & Telefon':
    /festnetz|\bv?dsl\b(?! ?bank)|glasfaser|telekommunikation|(?:internet|kabel|telefon)[ -]?(?:anschlu(?:ss|ß)|vertrag|rechnung|kosten|geb(?:ü|ue)hr)|\binternet\b(?=\P{L}*(?:(?:jan|feb|mär|maer|apr|mai|jun|jul|aug|sep|okt|nov|dez)\p{L}*\P{L}*)?$)/iu,
  Mobilfunk:
    /mobilfunk|handy[ -]?(?:vertrag|rechnung|kosten|tarif)|vodafone|telekom|\bo2\b|telefonica|1&1/i,
  // The dues of a health insurer. The letters BKK also stand for Bangkok.
  Versicherungen: /versicherung|(?:krankenkasse|\b[bi]kk\d*\b)(?=.*beitr)|allianz|huk|axa /i,
  // After the insurances, because some of them are for a bicycle. A club for cyclists takes dues.
  Fahrrad:
    /fahrr?(?:a|ä|ae)d(?![ -]?club)|zweirad|(?:renn|lasten|dienst|job)[ -]?rad\b|\be?bike(?!r|[ -]?park)|mountainbike|bicycle|pedelec|swapfiets/i,
  Apotheke: /apotheke|docmorris|medpex|aponeo|redcare/i,
  'Arzt & Behandlung': /(?:a|ä|ae)rzt|praxis|klinik|krankenhaus|physiotherap|heilpraktik|doctolib/i,
  Gesundheit: /optiker|sanit(?:ä|ae)tshaus|h(?:ö|oe)rger(?:ä|ae)t/i,
  // Says how something is paid for, not what it is. So a gym or an insurance goes first.
  // Some housing cooperatives call themselves "Bauverein", and they collect rent.
  Mitgliedschaft:
    /\b(?:(?:halb)?jahres)?beitr[a-zä]*(?<=\be\.? ?v\b.*)|gewerkschaft|verein\b(?<!(?:bank|bau|spar|wohn)[ -]?verein)/i,
  // Income only. Checked before every other rule for incoming money.
  Kindergeld: /kindergeld|familienkasse/i,
  'Staatliche Leistungen':
    /agentur f(?:ü|ue|u)r arbeit|arbeitsagentur|jobcenter|arbeitslosengeld|b(?:ü|ue|u)rgergeld|elterngeld|wohngeld|baf(?:ö|oe|o)g|krankengeld|mutterschaftsgeld/i,
  'Rente & Pension':
    /rentenversicherung|rentenservice|renten?zahlung|\brente\b|altersrente|betriebsrente|pensionskasse|versorgungswerk/i,
  Kapitalerträge:
    /zinsgutschrift|habenzinsen|\bzinsen\b|dividende|aussch(?:ü|ue)ttung|ertragsgutschrift|kapitalertr(?:ä|ae)g/i,
  Gehalt: /gehalt|lohn|salary/i,
  Mieteinnahmen: /\b[a-zäöü]*mieten?\b|miet(?:zahlung|einnahme|anteil)[a-z]*/i,
  Umbuchung: /$^/,
  Einnahmen: /$^/,
  Sonstiges: /$^/,
}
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
  'Bücher & Zeitungen': 'Bücherei Buchhandlung Buchhandel Zeitschriften',
  Lebensmittel:
    'Bäckerei Bäcker Backstube Backshop Konditorei Getränke Getränkemarkt Getränkemärkte Getränkehandel Getränkeshop Getränkecenter Supermarkt Biomarkt Lebensmittel Feinkost Metzgerei Fleischerei Hofladen Obstmarkt',
  Restaurants:
    'Restaurant Gaststätte Gasthaus Imbiss Döner Pizzeria Trattoria Cafeteria Eisdiele Eiscafé Biergarten Brauhaus Schnellrestaurant',
  Friseur: 'Friseur Friseure Frisör Friseursalon Friseurstudio Haarstudio Barbershop Coiffeur',
  Drogerie: 'Drogerie Drogeriemarkt Kosmetikstudio Nagelstudio',
  'Tanken & Laden': 'Tankstelle Tankautomat Ladestation',
  Auto: 'Autowerkstatt Parkhaus Parkplatz Parkgarage Waschstraße',
  'Taxi & Sharing': 'Mietwagen Carsharing Taxi',
  Fahrrad: 'Fahrradladen Radsport',
  Apotheke: 'Apotheke',
  'Arzt & Behandlung': 'Zahnarzt Arztpraxis Physiotherapie Krankenhaus',
  Gesundheit: 'Sanitätshaus Optiker',
  Haushalt: 'Reinigung Waschsalon Wäscherei',
  'Strom & Gas': 'Stadtwerke',
  Bekleidung: 'Schuhgeschäft Modehaus Bekleidung',
  Shopping: 'Kaufhaus Sportgeschäft',
  'Futter & Tierbedarf': 'Tierbedarf Zoohandlung',
  Tierarzt: 'Tierarzt Tierklinik',
  Sport: 'Fitnessstudio Schwimmbad Hallenbad Kletterhalle',
  Freizeit: 'Bowlingcenter',
  Kino: 'Filmtheater Filmpalast Lichtspiele Lichtspielhaus',
  Urlaub: 'Jugendherberge Ferienwohnung Campingplatz Reisebüro',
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
// How a payment names what a club charges its members.
const dues =
  /mitgl(?:ied(?:s|er)?|\.)?[ .-]*(?:beitr[a-zä]*|geb(?:ü|ue)hr)|f(?:ö|oe|o)rdermitglied[a-z]*|mitgliedschaft|membership|(?:vereins|[ck]lub)[ -]?beitr[a-zä]*/i
// Further words of a category. The key names the rule that comes right after them.
const further = {
  // Energy words are broad, so they must not precede the more specific rules above "Haushalt".
  Haushalt: ['Strom & Gas', /stadtwerke|strom|energie|vattenfall|erdgas|gasag|gasversorgung/i],
  // The friends of a library or a pool are a club, not a library or a pool.
  'Bücher & Zeitungen': ['Mitgliedschaft', /f(?:ö|oe|o)rderverein/i],
  Mitgliedschaft: ['Mitgliedschaft', dues],
}
// Rules for incoming money only. They run first, in this order.
const incomeRules = [
  'Kindergeld',
  'Staatliche Leistungen',
  'Rente & Pension',
  'Kapitalerträge',
  special.salary,
  special.refunds,
  'Mieteinnahmen',
]
const categoryRules = Object.entries(rules)
  .filter(([cat]) => !incomeRules.includes(cat))
  .flatMap((rule) => (further[rule[0]] ? [further[rule[0]], rule] : [rule]))
// Interest, dividends and cash deposits are income, not savings or withdrawals. A club that pays
// someone does not charge a membership.
const spendingOnly = new Set([special.savings, special.cash, 'Mitgliedschaft'])
const automaticMatches = new WeakMap()
const textOf = (r) => (r.name + ' ' + (r.note || '')).normalize('NFC')
// Clubs, parties and charities take dues as well as donations. Phone companies charge for mobile
// plans as well as for the connection at home. The wording decides, the first hint counts.
const wordings = [
  [
    ['Mitgliedschaft', dues],
    ['Spenden', rules.Spenden],
    ['Geschenke', rules.Geschenke],
    // A donation can be called "Beitrag" too.
    ['Mitgliedschaft', /\b(?:monats|quartals|(?:halb)?jahres)?beitr[a-zä]*/i],
  ],
  [
    [
      'Internet & Telefon',
      /festnetz|\bv?dsl\b|glasfaser|breitband|kabel|[a-z]*cable|[a-z]*zuhause|homespot|vodafone west/i,
    ],
    ['Mobilfunk', /[a-z]*mobil[a-z]*|handy[a-z]*|prepaid|\bsim\b/i],
    // Bills for a mobile plan can name an address on the internet.
    ['Internet & Telefon', /internet/i],
  ],
]
const hintsFor = (cat) => wordings.find((hints) => hints.some(([name]) => name === cat)) || []
// What the wording says about a booking of this category or of one that is easily mixed up with it.
export function wordingOf(cat, r) {
  const text = textOf(r)
  for (const [name, pattern] of hintsFor(cat)) {
    const hit = pattern.exec(text)
    if (hit) return { cat: name, match: hit[0] }
  }
}
// The payee only counts without a hint. So another payment to it can belong to another category,
// which byWording says.
function goByWording(found, r) {
  if (r.amount > 0 || !hintsFor(found.cat).length) return found
  return { ...(wordingOf(found.cat, r) || found), byWording: true }
}
function classifyText(r) {
  const text = textOf(r)
  if (r.amount > 0) {
    for (const cat of incomeRules) {
      const hit = rules[cat].exec(text)
      if (hit) return { cat, match: hit[0] }
    }
  }
  for (const [cat, pattern] of categoryRules) {
    if (r.amount > 0 && spendingOnly.has(cat)) continue
    const hit = pattern.exec(text)
    if (hit) return goByWording({ cat, match: hit[0] }, r)
  }
  if (r.amount < 0) {
    const hit =
      businessMatch(r.name.normalize('NFC')) || businessMatch((r.note || '').normalize('NFC'))
    if (hit) return hit
  }
  const station = /bahnhof/i.exec(text)
  if (station) return { cat: 'Bus & Bahn', match: station[0] }
  return { cat: r.amount > 0 ? special.income : special.other }
}
// Rules belong to whoever got the money. The bookings of a payment service that names no shop
// share one. What was chosen for money received has a rule of its own, because payments to the same
// person are another matter. Without one, a refund follows the purchases.
const received = '|+'
export function learnedCategory(r, s) {
  if (r.noRule) return ''
  const shop = findShop(r, s)
  if (shop && r.amount < 0) {
    const rule = s.tags['shop:' + shop.id]
    if (rule || shop.edited || serviceOf(r.name)) return rule || ''
  }
  const to = paidTo(r, s)
  // Do not apply a generic processor rule to unrelated payees.
  if (
    shop &&
    (viaService(to.name) || /^(kartenzahlung|visa|mastercard)\b/i.test(to.name)) &&
    !findShop({ name: to.name }, s)
  )
    return ''
  const rule = (side) => s.tags[merchant(to) + side] || s.tags[key(to) + side]
  return (r.amount > 0 && rule(received)) || rule('')
}
// Nothing fits these bookings, and the user agreed with the general category. Payments in the other
// direction are another matter, and whatever Piepen recognizes still comes first.
const generalRule = (r, s) => merchant(paidTo(r, s)) + '|' + Math.sign(r.amount)
const modelThreshold = 0.85
// The category chosen for a contract applies to its bookings. Finding contracts needs the
// categories itself, so the id of the contract is only passed along where it is known.
export function categoryInfo(r, s, contractId) {
  if (r.transfer) return { cat: special.transfer, transfer: true }
  if (r.cat) return { cat: r.cat, manual: true }
  const agreed = !r.noRule && s.plans?.[contractId]?.cat
  if (agreed) return { cat: agreed, contract: true }
  const learned = learnedCategory(r, s)
  if (learned) return { cat: learned, learned: true }
  const shop = r.amount < 0 && findShop(r, s)
  const found = shop && { cat: shop.cat, match: shop.name, shop: true }
  if (shop?.edited) return found
  if (r.fileCat && r.fileCat !== special.transfer) return { cat: r.fileCat, file: true }
  if (found) return goByWording(found, r)
  const code = r.amount < 0 && mccCategory(r.mcc)
  if (code) return goByWording({ cat: code, match: 'MCC ' + r.mcc, mcc: true }, r)
  // Only cache text matches. User corrections are evaluated on every call.
  const cached = automaticMatches.get(r)
  let result
  if (cached && cached.name === r.name && cached.note === r.note && cached.amount === r.amount)
    result = cached.result
  else {
    result = classifyText(r)
    automaticMatches.set(r, { name: r.name, note: r.note, amount: r.amount, result })
  }
  if (r.noRule) return result
  if (!result.match && s.tags[generalRule(r, s)])
    return { ...result, learned: true, confirmed: true }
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
export function category(r, s, contractId) {
  return categoryInfo(r, s, contractId).cat
}
export function learn(s, r, cat) {
  if (cat === special.transfer) return
  const shop = findShop(r, s)
  const name = merchant(paidTo(r, s))
  const tag = r.amount > 0 ? name + received : shop ? 'shop:' + shop.id : name
  // Forgetting the rule for money received leaves the one for payments.
  const both = r.amount < 0 || !s.tags[tag]
  delete s.tags[tag]
  delete s.tags[generalRule(r, s)]
  if (!cat) {
    if (both) delete s.tags[name]
    return
  }
  const found = categoryInfo({ ...r, cat: '', transfer: false, ml: undefined }, s)
  const general = !found.match && !found.learned && found.cat === cat
  s.tags[general ? generalRule(r, s) : tag] = cat
}
// Keeps a booking as it is before the others of its partner or contract get another category. What
// it owes to a rule or to the model becomes its own. Otherwise neither of them applies from now on,
// because the model would learn from the others. So Piepen still asks about one that nothing fits.
export function leaveOut(r, s, contractId) {
  const { cat, contract, learned, model } = categoryInfo(r, s, contractId)
  Object.assign(r, contract || learned || model ? { cat, noTraining: true } : { noRule: true })
}
// Main categories can be assigned directly, with or without subcategories.
export const families = {
  Drogerie: [],
  Einnahmen: [
    'Gehalt',
    'Erstattungen',
    'Kindergeld',
    'Rente & Pension',
    'Kapitalerträge',
    'Staatliche Leistungen',
    'Mieteinnahmen',
  ],
  'Essen & Trinken': ['Lebensmittel', 'Restaurants'],
  Finanzen: ['Umbuchung', 'Bankgebühren', 'Bargeld', 'Steuern & Abgaben', 'Kredit', 'Spenden'],
  Freizeit: [
    'Streaming',
    'Gaming',
    'Veranstaltungen',
    'Kino',
    'Urlaub',
    'Bildung',
    'Sport',
    'Bücher & Zeitungen',
    'Mitgliedschaft',
  ],
  Gesundheit: ['Apotheke', 'Arzt & Behandlung'],
  Haustiere: ['Futter & Tierbedarf', 'Tierarzt'],
  Kinder: ['Kinderbetreuung', 'Schule & Förderung'],
  Lifestyle: [
    'Shopping',
    'Geschenke',
    'Hosting & Server',
    'Digitale Dienste',
    'Bekleidung',
    'Elektronik',
    'Friseur',
    'Mobilfunk',
  ],
  Mobilität: ['Tanken & Laden', 'Bus & Bahn', 'Auto', 'Fahrrad', 'Taxi & Sharing'],
  Sonstiges: [],
  Sparen: [],
  Versicherungen: [],
  Wohnen: [
    'Miete',
    'Strom & Gas',
    'Rundfunkbeitrag',
    'Baufinanzierung',
    'Haushalt',
    'Baumarkt & Einrichtung',
    'Internet & Telefon',
  ],
}
const everyday = new Set([
  'Drogerie',
  'Friseur',
  'Einnahmen',
  'Essen & Trinken',
  'Haustiere',
  'Mobilität',
  'Shopping',
  'Bekleidung',
  'Elektronik',
  'Bargeld',
])
// Regular payments in these categories are everyday spending or income, not likely contracts. Rent
// that comes in belongs to a contract, though.
export const isEveryday = (s, cat) =>
  cat !== 'Mieteinnahmen' && (everyday.has(cat) || everyday.has(parentOf(s, cat)))
// Bought often at varying amounts. Repeated equal charges there are no separate contracts.
export const frequentShops = ['Restaurants', 'Lebensmittel', 'Drogerie', 'Friseur']
// Spending that only counts as a contract when the amounts stay consistent.
export const variableSpending = [
  'Lebensmittel',
  'Shopping',
  'Bekleidung',
  'Elektronik',
  'Restaurants',
  'Mobilität',
  'Tanken & Laden',
  'Bus & Bahn',
  'Auto',
  'Fahrrad',
  'Taxi & Sharing',
  'Drogerie',
  'Friseur',
  'Bargeld',
]
export function parentOf(s, name) {
  const item = s.labels?.[name]
  return item?.parent ?? Object.keys(families).find((k) => families[k].includes(name)) ?? ''
}
export function labelNames(s) {
  return [
    ...new Set([
      ...Object.keys(families),
      ...Object.values(families).flat(),
      ...Object.keys(rules),
      ...Object.keys(s.labels || {}),
    ]),
  ]
}
export function changeLabel(s, old, name, meta) {
  const names = labelNames(s)
  // A name that a built-in category is shown under is taken as well.
  const taken = (n) => n !== old && [n, categoryName(n)].includes(name)
  if (!name || name === 'Weitere' || names.some(taken))
    throw Error(t('Please choose a unique name.'))
  if (
    meta.parent &&
    (!names.includes(meta.parent) ||
      meta.parent === old ||
      parentOf(s, meta.parent) ||
      names.some((n) => old && parentOf(s, n) === old))
  )
    throw Error(t('Two levels are possible.'))
  if (old && old !== name) {
    if (Object.hasOwn(rules, old) || Object.hasOwn(families, old))
      throw Error(t('Built-in names stay as they are.'))
    for (const r of s.rows) if (r.cat === old) r.cat = name
    for (const plan of Object.values(s.plans)) if (plan.cat === old) plan.cat = name
    for (const k of Object.keys(s.tags)) if (s.tags[k] === old) s.tags[k] = name
    for (const shop of Object.values(s.shops || {})) if (shop.cat === old) shop.cat = name
    for (const item of Object.values(s.labels)) if (item.parent === old) item.parent = name
    if (s.budgets && Object.hasOwn(s.budgets, old)) {
      s.budgets[name] = s.budgets[old]
      delete s.budgets[old]
    }
    delete s.labels[old]
  }
  s.labels[name] = meta
}
