// Built-in categories, their hierarchy and the automatic categorization.
import { categoryName, regularIncome, special } from './category-names.mjs'
import { purposeCountries, shopCountry } from './countries.mjs'
import { t } from './language.mjs'
import { findShop, mccCategory } from './merchants.mjs'
import { paidTo } from './payees.mjs'
import { purposeText, serviceOf, shopText, viaService } from './payment-services.mjs'
import { isCardPayment } from './purchases.mjs'
import { wordsInName, wordsInPurpose } from './purposes.mjs'
import { key, merchant, withoutVisa } from './rows.mjs'
import { shopTypes } from './shop-types.mjs'

export const rules = {
  // AI services, software, cloud storage and other online subscriptions.
  'Digitale Dienste':
    /anthropic|claude\.ai|openai|chatgpt|ollama|perplexity|mistral ai|github|jetbrains|adobe|microsoft 365|notion\.so|\bcanva\b|figma|dropbox|bitwarden|1password|grammarly|cursor\.com|\bicloud\b|google one|\bfinanzguru\b|alldebrid|real-debrid|newshosting|usenet|nzb[ .-]|brave\.com|nordvpn|proton(vpn| ag)|mullvad|surfshark|patreon/i,
  'Hosting & Server':
    /hetzner|google cloud|digitalocean|cloudflare|ovh|netcup|contabo|linode|vultr|scaleway|amazon web services|ionos|\bstrato\b|hostinger|\bvercel\b|render\.com|namesilo|namecheap|godaddy|united domains|porkbun|domainfactory|internetx|gandi\.net/i,
  Streaming:
    /spotify|netflix|disney\+|prime video|audible|\btidal\b|deezer|youtube premium|apple music|paramount\+|crunchyroll|wowtv|dazn|sky deutschland|rtl\+|joyn/i,
  Gaming:
    /driffle|steamgames|steampowered|steam purchase|nintendo|\bxbox|playstation|epic games|gog\.com|humble bundle|battle\.net|twitch/i,
  'Baumarkt & Einrichtung':
    /hornbach|bauhaus|\bobi\b|toom bau|hagebau|poco einrichtung|xxxlutz|\bjysk\b|mömax/i,
  Veranstaltungen: /eventim|ticketmaster|reservix|ticket\.io/i,
  // A fee for a withdrawal is no cash. What a withdrawal cost can also stand in its own text.
  Bankgebühren:
    /kontof(?:ü|ue)hrung|kartenentgelt|kontoentgelt|auslandseinsatzentgelt|bankgebühr|dispozins|(?:entgelt|geb(?:ü|ue)hr)(?![a-z]*frei)\D{0,20}?(?:geldautomat|bargeld)|\batm\b\D{0,40}?\bfees?\b(?!(?:\W|eur)*\d+[.,]\d\d)/i,
  Bargeld: /geldautomat|bargeld(?!los)|barabhebung|\batm\b|\bga nr/i,
  Erstattungen: /erstattung|refund|rückzahlung|retoure/i,
  Spenden: /spende/i,
  Geschenke: /geschenk|geburtstag/i,
  'Bücher & Zeitungen':
    /thalia|hugendubel|buchhandlung|bücherei|zeitung|zeit online|spiegel ?(?:\+|plus)|spiegel online|der spiegel|handelsblatt|readly|tolino|kindle unlimited/i,
  Bildung: /udemy|coursera|skillshare|hochschule|semesterbeitrag/i,
  Tierarzt:
    /tier(?:a|ä|ae)rzt|tierklinik|tierpraxis|v[eé]t[eé]rin|weteryn|ktiniatr|(?:dyre|djur|el[aä]in|vet)klinik/i,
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
  Wohnen:
    /(?<!(?:pr[eê]t|cr[eé]dito?|mutuo|pr[eé]compte) )immobil|hausverwaltung|wohnungs(?!s?teuer)|nebenkosten|hausgeld/i,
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
    /lieferando|\bwolt\b|deliveroo|uber\s*\*?\s*eats|foodora|\bimbis\b|imbiss|imbiß|d(?:ö|oe)ner|kebab|bistro|gastst(?:ä|ae)tte|gasthaus|trattoria|pizzeria|\bmensa\b|café|cafe|restaurant|pizza|sushi|\bburger|cheeseburger|coffee|mcdonald/i,
  'Tanken & Laden':
    /tankstelle|\bsb[ -]?tank|tank ?(?:&|und) ?rast|\b(aral|shell|esso|jet|avia|agip|orlen|totalenergies)\b|ionity|lades(?:ä|ae)ule|ladestrom|ladevorgang|plugsurfing|chargepoint/i,
  'Bus & Bahn':
    /(?<!auto)bahn(?!hof)|\b(bvg|mvv|mvg|hvv|vbb|vgn|kvb|rmv|vrr|vvs|flixbus|flixtrain)\b|deutschlandticket|nahverkehr|verkehrsbetriebe|verkehrsverbund/i,
  'Taxi & Sharing':
    /(?<![a-zà-ž])(uber|free ?now|taxi|share ?now|miles mobility|nextbike|carsharing|stadtmobil)\b|^cambio\b|mietwagen|autovermietung|(?:leih|miet)(?:fahr)?r(?:a|ä|ae)d|\b(?:(?:fahr|motor|lasten)?rad|e?bike)[ -]?(?:ver(?:leih|miet)|sharing|rental|hire)|call[ -]?a[ -]?bike/i,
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
  Elektronik:
    /media\s?markt|\bsaturn\b|apple store|cyberport|notebooksbilliger|\bgravis\b|euronics/i,
  Shopping: /amazon|amzn|ikea|otto\.de/i,
  Haushalt: /$^/,
  // On its own the word "Internet" only counts at the end or before a month. Elsewhere it is often
  // part of a name or an address. The DSL Bank grants loans.
  'Internet & Telefon':
    /festnetz|\bv?dsl\b(?! ?bank)|glasfaser|telekommunikation|(?:internet|kabel|telefon)[ -]?(?:anschlu(?:ss|ß)|vertrag|rechnung|kosten|geb(?:ü|ue)hr)|\binternet\b(?=\P{L}*(?:(?:jan|feb|mär|maer|apr|mai|jun|jul|aug|sep|okt|nov|dez)\p{L}*\P{L}*)?$)/iu,
  Mobilfunk:
    /mobilfunk|handy[ -]?(?:vertrag|rechnung|kosten|tarif)|vodafone|telekom|\bo2\b|telefonica|1&1/i,
  // The dues of a health insurer. The letters BKK also stand for Bangkok.
  Versicherungen: /versicherung|(?:krankenkasse|\b[bi]kk\d*\b)(?=.*beitr)|allianz|\bhuk|\baxa\b/i,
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
    /agentur f(?:ü|ue|u)r arbeit|arbeitsagentur|jobcenter|arbeitslosengeld|b(?:ü|ue|u)rgergeld|elterngeld|wohngeld|baf(?:ö|oe|o)g|krankengeld|mutterschaftsgeld|kinderbetreuungsgeld/i,
  'Rente & Pension':
    /rentenversicherung|pensionsversicherung|ruhegehalt|rentenservice|renten?zahlung|altersrente|betriebsrente|pensionskasse|versorgungswerk/i,
  Kapitalerträge:
    /zinsgutschrift|habenzinsen|\bzinsen\b|dividende|aussch(?:ü|ue)ttung|ertragsgutschrift|kapitalertr(?:ä|ae)g/i,
  Gehalt: /gehalt|lohn|salary/i,
  Mieteinnahmen: /\b[a-zäöü]*mieten?\b|miet(?:zahlung|einnahme|anteil)[a-z]*/i,
  // "Einzahlung" alone can be any money that comes in, and so can "Bargeld" from a friend.
  Bargeldeinzahlung:
    /(?:bar(?:geld)?|\bsb|m(?:ü|ue)nz(?:geld)?|selbst(?:bedienungs)?)[ -]?einzahlung|einzahlung (?:von |in )?bar(?:geld)?\b|einzahlung.{0,25}?(?:automat(?:en)?\b|\bgaa?\b|schalter|\bkasse\b|filiale)|\beigenerlag/i,
  Umbuchung: /$^/,
  Einnahmen: /$^/,
  Sonstiges: /$^/,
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
  special.deposit,
]
const categoryRules = Object.entries(rules)
  .filter(([cat]) => !incomeRules.includes(cat))
  .flatMap((rule) => (further[rule[0]] ? [further[rule[0]], rule] : [rule]))
// Interest, dividends and cash deposits are income, not savings or withdrawals. A club that pays
// someone does not charge a membership.
const spendingOnly = new Set([special.savings, special.cash, 'Mitgliedschaft'])
// Everything that a text is checked for, in this order. "kind" is the name of the words in all
// languages that count here, see purposes.mjs.
const stepsOf = (cats) =>
  cats.map(([cat, pattern]) => ({ cat, pattern, kind: cat === 'Mieteinnahmen' ? 'Miete' : cat }))
const incomeSteps = [
  ...stepsOf(incomeRules.map((cat) => [cat, rules[cat]])),
  { cat: 'Staatliche Leistungen', kind: 'offices' },
  ...stepsOf(categoryRules.filter(([cat]) => !spendingOnly.has(cat))),
]
const taxes = 'Steuern & Abgaben'
const spendingSteps = [
  ...stepsOf(categoryRules).flatMap((step) =>
    step.cat === taxes ? [step, { cat: taxes, kind: 'keptBack' }] : step,
  ),
  { cat: taxes, kind: 'offices' },
]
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
      /festnetz|\b[av]?dsl\b|glasfaser|\bfib(?:re|ra|er)\b|breitband|kabel|[a-z]*cable|[a-z]*zuhause|homespot|vodafone west/i,
    ],
    ['Mobilfunk', /[a-z]*mobil[a-z]*|handy[a-z]*|prepaid|\bsim\b/i],
    // Bills for a mobile plan can name an address on the internet.
    ['Internet & Telefon', /internet/i],
  ],
]
const hintsFor = (cat) => wordings.find((hints) => hints.some(([name]) => name === cat)) || []
// Words with "places" only count in these countries.
const certain = ({ places }) => !places
// What the wording says about a booking of this category or of one that is easily mixed up with it.
export function wordingOf(cat, r) {
  const hints = hintsFor(cat)
  if (!hints.length) return
  const text = textOf(r)
  for (const [name, pattern] of hints) {
    const hit = pattern.exec(text)
    if (hit) return { cat: name, match: hit[0] }
  }
  // Other languages have their own words for it.
  const said = wordsInPurpose(r).filter(certain)
  const word = said.find((x) => hints.some(([name]) => name === x.kind))
  return word && { cat: word.kind, match: word.match }
}
// The payee only counts without a hint. So another payment to it can belong to another category,
// which byWording says.
function goByWording(found, r) {
  if (r.amount > 0 || !hintsFor(found.cat).length) return found
  return { ...(wordingOf(found.cat, r) || found), byWording: true }
}
const countsHere = ({ places, purpose }, r, s) =>
  purpose
    ? purposeCountries(r, s).some((country) => places.includes(country))
    : places.includes(shopCountry(r, s))
// All that the text can mean, beginning with what says most.
function* meanings(r) {
  const text = textOf(r)
  const steps = r.amount > 0 ? incomeSteps : spendingSteps
  const ofKind = (words, { cat, kind }) =>
    words
      .filter((x) => x.kind === kind)
      .map(({ match, term, places }) => {
        const found = { cat, match, term, exact: true }
        return places ? { ...found, places, purpose: true } : goByWording(found, r)
      })
  const said = wordsInPurpose(r)
  for (const step of steps) {
    const hit = step.pattern?.exec(text)
    if (hit) yield goByWording({ cat: step.cat, match: hit[0] }, r)
    yield* ofKind(said, step)
  }
  if (r.amount < 0) yield* shopTypes(shopText(r).normalize('NFC'))
  const named = wordsInName(r)
  for (const step of steps) yield* ofKind(named, step)
  if (r.amount < 0) yield* shopTypes((r.note || '').normalize('NFC')).filter(certain)
  const station = /bahnhof/i.exec(text)
  if (station) yield { cat: 'Bus & Bahn', match: station[0] }
  yield { cat: r.amount > 0 ? special.income : special.other }
}
// Up to the first meaning that is certain.
function classifyText(r) {
  const found = []
  for (const x of meanings(r)) {
    found.push(x)
    if (certain(x)) break
  }
  return found
}
// Rules belong to whoever got the money. The bookings of a payment service that names no shop
// share one. What was chosen for money received has a rule of its own, because payments to the same
// person are another matter. Without one, a refund follows the purchases.
const received = '|+'
// The other name that the same shop can have.
function otherSpelling(name) {
  const bare = withoutVisa(name)
  return bare === name ? 'visa ' + name : bare
}
// The names under which a rule for a partner can stand. They are needed for every booking.
const ruleNames = new Map()
function ruleFor(to, side, s) {
  let names = ruleNames.get(to.name)
  if (!names) {
    const name = merchant(to)
    names = [...new Set([name, key(to), otherSpelling(name)])]
    ruleNames.set(to.name, names)
  }
  for (const name of names) if (s.tags[name + side]) return s.tags[name + side]
}
export function learnedCategory(r, s) {
  if (r.noRule) return ''
  const shop = findShop(r, s)
  if (shop && r.amount < 0) {
    const rule = s.tags['shop:' + shop.id]
    if (rule || shop.edited) return rule || ''
  }
  const to = paidTo(r, s)
  // Do not apply a generic processor rule to unrelated payees.
  if (
    shop &&
    (viaService(to.name) || /^(kartenzahlung|visa|mastercard)\b/i.test(to.name)) &&
    !findShop({ name: to.name }, s)
  )
    return ''
  return (r.amount > 0 && ruleFor(to, received, s)) || ruleFor(to, '', s)
}
// One person can get the rent as well as a share of the electricity, and the purpose says which. So in
// older bookings from a file it counts more than the answer for the partner and than the file. Shops,
// services and employers can have such a word in their name, which says nothing.
const shares = /\b(?:(miete)\b|(internet)\b|strom(?!ae|b|er|tank)[a-zäöüß]*|(?:gas|heizung)\b)/i
function statedShare(r, s, learned) {
  if (!r.fileCat || [learned, r.fileCat].some((cat) => regularIncome.includes(cat))) return
  const [match, rent, internet] = shares.exec(purposeText(r.note)) || []
  if (!match || isCardPayment(r) || serviceOf(r.name) || (r.amount < 0 && findShop(r, s))) return
  const home = internet ? 'Internet & Telefon' : 'Strom & Gas'
  const cat = rent ? (r.amount > 0 ? 'Mieteinnahmen' : 'Miete') : home
  return { cat, match, byWording: true }
}
// Nothing fits these bookings, and the user agreed with the general category. Payments in the other
// direction are another matter, and whatever Piepen recognizes still comes first.
const general = (r) => '|' + Math.sign(r.amount)
const modelThreshold = 0.85
// A file can call money that goes out income, which does not say what it was for.
const isMistaken = (r) =>
  r.amount < 0 && (r.fileCat === special.income || incomeRules.includes(r.fileCat))
// The category chosen for a contract applies to its bookings. Finding contracts needs the
// categories itself, so the id of the contract is only passed along where it is known.
export function categoryInfo(r, s, contractId) {
  if (r.transfer) return { cat: special.transfer, transfer: true }
  if (r.cat) return { cat: r.cat, manual: true }
  const purchase = s.refunds?.get(r)
  if (purchase) return { cat: category(purchase, s, purchase.contractId), refund: true }
  const agreed = !r.noRule && s.plans?.[contractId]?.cat
  if (agreed) return { cat: agreed, contract: true }
  const learned = learnedCategory(r, s)
  const share = statedShare(r, s, learned)
  if (share) return share
  if (learned) return { cat: learned, learned: true }
  const shop = r.amount < 0 && findShop(r, s)
  const found = shop && { cat: shop.cat, match: shop.name, shop: true }
  if (shop?.edited) return found
  if (r.fileCat && r.fileCat !== special.transfer && !isMistaken(r))
    return { cat: r.fileCat, file: true }
  if (found) return goByWording(found, r)
  const code = r.amount < 0 && mccCategory(r.mcc)
  if (code) return goByWording({ cat: code, match: 'MCC ' + r.mcc, mcc: true }, r)
  // Only cache text matches. User corrections are evaluated on every call.
  let known = automaticMatches.get(r)
  if (!known || known.name !== r.name || known.note !== r.note || known.amount !== r.amount) {
    known = { name: r.name, note: r.note, amount: r.amount, found: classifyText(r) }
    automaticMatches.set(r, known)
  }
  const result = known.found.find((x) => certain(x) || countsHere(x, r, s))
  if (r.noRule) return result
  if (!result.match && ruleFor(paidTo(r, s), general(r), s))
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
  const to = paidTo(r, s)
  const name = merchant(to)
  const tag = r.amount > 0 ? name + received : shop ? 'shop:' + shop.id : name
  const forget = (rule) => {
    delete s.tags[rule]
    delete s.tags[otherSpelling(rule)]
  }
  // Forgetting the rule for money received leaves the one for payments.
  const both = r.amount < 0 || !ruleFor(to, received, s)
  forget(tag)
  forget(name + general(r))
  if (!cat) {
    if (both) forget(name)
    return
  }
  const found = categoryInfo({ ...r, cat: '', transfer: false, ml: undefined }, s)
  const agreed = !found.match && !found.learned && found.cat === cat
  s.tags[agreed ? name + general(r) : tag] = cat
}
// Keeps a booking as it is before the others of its partner or contract get another category. What
// it owes to a rule or to the model becomes its own. Otherwise neither of them applies from now on,
// because the model would learn from the others. So Piepen still asks about one that nothing fits.
export function leaveOut(r, s, contractId) {
  const { cat, contract, learned, model } = categoryInfo(r, s, contractId)
  Object.assign(r, contract || learned || model ? { cat, noTraining: true } : { noRule: true })
}
// Money that comes back stays with what was paid.
export const comesBack = (r) => /storno|retoure|refund|erstattung|r(?:ü|ue)ck/i.test(textOf(r))
// Where cash that was paid in has no category of its own, as in an import or an earlier version, it
// is called cash or something general.
export function depositCategory(cat, r) {
  if (!(r.amount > 0) || comesBack(r)) return cat
  const { name, note, amount } = r
  const vague = [special.income, 'Finanzen'].includes(cat)
  const recognized = () => category({ name, note, amount }, { tags: {} }) === special.deposit
  return cat === special.cash || (vague && recognized()) ? special.deposit : cat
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
    'Bargeldeinzahlung',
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
    for (const r of [...s.rows, ...(s.pendingChoices || [])]) if (r.cat === old) r.cat = name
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
