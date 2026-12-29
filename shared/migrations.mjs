// One-time upgrades of stored categories from older versions.
import { special } from './category-names.mjs'
import { sum } from './dates.mjs'
import { findShop, mccCategory } from './merchants.mjs'
import { payeeInText } from './payee-in-text.mjs'
import { paidTo, payee } from './payees.mjs'
import { serviceOf } from './payment-services.mjs'
import { cycleKey, key, merchant } from './rows.mjs'
import {
  category,
  comesBack,
  depositCategory,
  families,
  labelNames,
  learn,
  learnedCategory,
  parentOf,
  wordingOf,
} from './categories.mjs'
import { partnerKey } from './contract-groups.mjs'

// Migrate renamed built-ins once, retaining explicit assignments and custom metadata.
const oldLabels = {
  'Essen & Trinken': 'Restaurants',
  Lieferdienste: 'Restaurants',
  'Musik & Streaming': 'Streaming',
  'KI & Software': 'Software',
}
export function migrateLabels(s) {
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
const renamer = (names) => (name) => (Object.hasOwn(names, name) ? names[name] : name)
// Later renames also cover imports, merchant rules and model results.
function renameAssignments(s, names) {
  const rename = renamer(names)
  for (const r of s.rows) {
    if (r.cat) r.cat = rename(r.cat)
    if (r.fileCat) r.fileCat = rename(r.fileCat)
    if (r.ml) r.ml = { ...r.ml, cat: rename(r.ml.cat) }
  }
  for (const k of Object.keys(s.tags)) s.tags[k] = rename(s.tags[k])
  for (const plan of Object.values(s.plans)) if (plan.cat) plan.cat = rename(plan.cat)
  // Merchants are looked up in an index of this object, so a change needs a new one.
  if (s.shops)
    s.shops = Object.fromEntries(
      Object.entries(s.shops).map(([id, shop]) => [id, { ...shop, cat: rename(shop.cat) }]),
    )
}
// Colors, symbols and budgets go along. If the user already had a category with the new name, it
// keeps its looks, and the two budgets add up.
function renameCategories(s, names) {
  renameAssignments(s, names)
  for (const [from, to] of Object.entries(names)) {
    if (s.labels[from]) s.labels[to] ??= s.labels[from]
    delete s.labels[from]
    if (!s.budgets || !Object.hasOwn(s.budgets, from)) continue
    s.budgets[to] = (s.budgets[to] || 0) + s.budgets[from]
    delete s.budgets[from]
  }
  const rename = renamer(names)
  for (const meta of Object.values(s.labels)) if (meta.parent) meta.parent = rename(meta.parent)
}
// Built-ins that were merged into others or got a new main category.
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
export function mergeLabels(s) {
  if (s.shopSchema >= 3) return
  const renamed = s.shopSchema >= 2 ? regroupedLabels : { ...mergedLabels, ...regroupedLabels }
  renameAssignments(s, renamed)
  for (const [from, to] of Object.entries(renamed)) {
    if (s.labels[from] && !droppedStyles.includes(from)) s.labels[to] ??= s.labels[from]
    delete s.labels[from]
  }
  const rename = renamer(renamed)
  // Built-ins move with the new structure unless the user had placed them elsewhere.
  for (const [name, meta] of Object.entries(s.labels)) {
    if (Object.hasOwn(families, name)) meta.parent = ''
    else if (formerFamilies[meta.parent]?.includes(name))
      meta.parent = homeOf(renamer({ ...renamedLabels, ...alignedLabels })(name))
    else if (meta.parent) meta.parent = rename(meta.parent)
  }
  s.shopSchema = 3
}
// Narrow subcategories that were folded into broader ones.
const retiredLabels = {
  'KI-Abos': 'Digitale Dienste',
  Software: 'Digitale Dienste',
  'Cloud-Dienste': 'Digitale Dienste',
  'Finanz-Apps': 'Digitale Dienste',
  Körperpflege: 'Drogerie',
}
export function retireLabels(s) {
  if (s.shopSchema >= 4) return
  // The broader ones keep their own appearance.
  for (const from of Object.keys(retiredLabels)) delete s.labels[from]
  renameCategories(s, retiredLabels)
  s.shopSchema = 4
}
// A built-in that only changed its name.
const renamedLabels = { Kommunikation: 'Internet & Mobilfunk' }
export function renameLabels(s) {
  if (s.shopSchema >= 5) return
  renameCategories(s, renamedLabels)
  s.shopSchema = 5
}
// A category chosen for a purchase through a payment service used to apply to every shop behind it.
// Now it only applies to its own shop, and so do the choices made so far. Purchases at the shops of
// the directory always had rules of their own.
export function splitServiceRules(s) {
  if (s.shopSchema >= 7) return
  // Version 6 could only read the shops behind PayPal, so that is done.
  const done = s.shopSchema === 6 && 'paypal'
  const named = s.rows.filter((r) => {
    const service = serviceOf(r.name)
    return service && service !== done && !findShop(r, s) && payee(r, s)
  })
  const shared = new Set(named.map((r) => serviceOf(r.name)))
  for (const [k, cat] of Object.entries(s.tags)) {
    const [name, direction = ''] = k.split(/(?=\|)/)
    const service = serviceOf(name)
    if (!service) continue
    delete s.tags[k]
    // A service that never named a shop keeps its rule for the bookings without one.
    if (!shared.has(service)) s.tags[service + direction] ??= cat
  }
  // A refund says nothing about purchases. The latest choice for a shop counts.
  const chosen = named.filter(
    (r) => r.cat && !r.noTraining && r.amount < 0 && !learnedCategory(r, s),
  )
  for (const r of chosen.sort((a, b) => a.date.localeCompare(b.date))) learn(s, r, r.cat)
  s.shopSchema = 7
}
// A category for income that was chosen for money received used to apply to payments to the same
// person as well.
export function separateIncomeRules(s) {
  if (s.shopSchema >= 8) return
  for (const [k, cat] of Object.entries(s.tags)) {
    if (cat !== special.income && parentOf(s, cat) !== special.income) continue
    if (k.startsWith('shop:') || /\|-?1$/.test(k)) continue
    delete s.tags[k]
    s.tags[k + '|+'] ??= cat
  }
  s.shopSchema = 8
}
// Two built-ins became two each. The first one takes what says nothing about itself.
const splitLabels = {
  'Geschenke & Spenden': { home: 'Lifestyle', parts: ['Geschenke', 'Spenden'] },
  'Internet & Mobilfunk': { home: 'Wohnen', parts: ['Internet & Telefon', 'Mobilfunk'] },
}
const isSplit = (cat) => Object.hasOwn(splitLabels, cat)
const homeOf = (name) => splitLabels[name]?.home ?? parentOf({}, name)
const charity =
  /\be\.? ?v\b|verein|stiftung|hilfe\b|hilfswerk|foundation|kirche\b|gemeinde|caritas|diakonie|tafel\b|tierheim|tierschutz/i
function toPart(old, cat) {
  // Dues that were filed under donations stay with them.
  const part = cat === 'Mitgliedschaft' ? 'Spenden' : cat
  return splitLabels[old].parts.includes(part) ? part : ''
}
const partByWords = (old, r) => toPart(old, wordingOf(splitLabels[old].parts[0], r)?.cat)
const partByPayee = (old, r) =>
  toPart(old, findShop(r, {})?.cat) ||
  toPart(old, mccCategory(r.mcc)) ||
  toPart(old, charity.test(r.name) && 'Spenden')
// The first of these lists of bookings that gives any hint decides, by its majority.
function partOf(old, ...lists) {
  const [first, second] = splitLabels[old].parts
  for (const rows of lists) {
    const hints = rows.map((r) => partByWords(old, r) || partByPayee(old, r)).filter(Boolean)
    if (hints.length)
      return hints.filter((part) => part === second).length * 2 > hints.length ? second : first
  }
  return first
}
// Finds bookings by everything that rules and contracts can call them.
function rowIndex(s) {
  const index = new Map()
  for (const r of s.rows) {
    const to = paidTo(r, s)
    const shop = findShop(r, s)
    const names = [merchant(to), key(to), cycleKey(r), partnerKey(r, s), r.contractId]
    if (shop) names.push('shop:' + shop.id)
    for (const name of new Set(names)) {
      if (!index.has(name)) index.set(name, [])
      index.get(name).push(r)
    }
  }
  return (name) => index.get(name) || []
}
// Colors and symbols go to both parts. A place only does if the user has chosen it.
function splitStyles(s) {
  for (const [old, { home, parts }] of Object.entries(splitLabels)) {
    const style = s.labels[old]
    delete s.labels[old]
    if (style)
      for (const part of parts)
        s.labels[part] ??= { ...style, ...(style.parent === home && { parent: homeOf(part) }) }
    for (const meta of Object.values(s.labels))
      if (meta.parent === old) meta.parent = parentOf(s, parts[0]) || parts[0]
  }
}
function splitShops(s, rowsOf) {
  const split = ([id, shop]) => {
    const names = { name: [id, shop.name, ...shop.aliases].join(' ') }
    return [id, { ...shop, cat: partOf(shop.cat, rowsOf('shop:' + id), [names]) }]
  }
  const shops = Object.entries(s.shops || {})
  if (shops.some(([, shop]) => isSplit(shop.cat)))
    s.shops = Object.fromEntries(shops.map((item) => (isSplit(item[1].cat) ? split(item) : item)))
}
function splitRows(s, rowsOf) {
  // An import could only use the main category for these.
  const added = { Einnahmen: 'Mieteinnahmen', Freizeit: 'Kino' }
  for (const r of s.rows) {
    const part = (old) => partOf(old, [r], rowsOf(merchant(paidTo(r, s))))
    if (isSplit(r.cat)) r.cat = part(r.cat)
    if (isSplit(r.fileCat)) r.fileCat = part(r.fileCat)
    if (isSplit(r.ml?.cat)) r.ml = { ...r.ml, cat: part(r.ml.cat) }
    if (!Object.hasOwn(added, r.fileCat)) continue
    const { name, note, amount, mcc } = r
    if (category({ name, note, amount, mcc }, { tags: {} }) === added[r.fileCat])
      r.fileCat = added[r.fileCat]
  }
}
function splitTags(s, rowsOf) {
  for (const [k, cat] of Object.entries(s.tags)) {
    if (!isSplit(cat)) continue
    const [name, side] = k.split(/(?=\|\+$)/)
    const rows = rowsOf(name).filter((r) => !side || r.amount > 0)
    s.tags[k] = partOf(cat, rows, [{ name }])
    // The bills of a phone company say what they are for. One rule for all would be in the way.
    const shop = !side && cat === 'Internet & Mobilfunk' && findShop({ name }, s)
    if (shop && !shop.edited && toPart(cat, shop.cat)) delete s.tags[k]
  }
}
// The identifier of a contract starts with its partner. A series is named after its first payment.
const contractId = /^(.*?)(?:\|(\d{4}-\d\d-\d\d)\|(-?\d+)(?:\|own)?|#\d+)?$/
function splitPlans(s, rowsOf) {
  for (const [id, plan] of Object.entries(s.plans)) {
    if (!isSplit(plan.cat)) continue
    const [, partner, date, amount] = contractId.exec(id)
    const rows = rowsOf(partner)
    const first = rows.filter((r) => r.date === date && r.amount === +amount)
    const source = plan.source || { name: partner }
    plan.cat =
      partByWords(plan.cat, { name: plan.title || '' }) ||
      partOf(plan.cat, rowsOf(id), first, rows, [source])
  }
}
// A budget goes on with the part that costs more.
function splitBudgets(s) {
  for (const [old, { parts }] of Object.entries(splitLabels)) {
    if (!s.budgets || !Object.hasOwn(s.budgets, old)) continue
    const paid = s.rows.filter((r) => r.amount < 0 && !r.transfer)
    const [first, second] = parts.map((part) => sum(paid.filter((r) => category(r, s) === part)))
    s.budgets[parts[second < first ? 1 : 0]] ??= s.budgets[old]
    delete s.budgets[old]
  }
}
// Rent received used to be filed under the rent one pays, and cash paid in under withdrawals.
function moveReceived(s, rowsOf, paid, received) {
  for (const r of s.rows) if (r.cat === paid && r.amount > 0 && !comesBack(r)) r.cat = received
  for (const [k, cat] of Object.entries(s.tags)) {
    if (cat !== paid) continue
    const [name, side] = k.split(/(?=\|\+$)/)
    const rows = rowsOf(name)
    if (!side && !(rows.length && rows.every((r) => r.amount > 0))) continue
    delete s.tags[k]
    s.tags[name + '|+'] ??= received
  }
  for (const [id, plan] of Object.entries(s.plans))
    if (plan.cat === paid && contractId.exec(id)[1].endsWith('|1')) plan.cat = received
}
export function splitCategories(s) {
  if (s.shopSchema >= 9) return
  const rowsOf = rowIndex(s)
  splitStyles(s)
  splitShops(s, rowsOf)
  splitRows(s, rowsOf)
  splitTags(s, rowsOf)
  splitPlans(s, rowsOf)
  splitBudgets(s)
  moveReceived(s, rowsOf, 'Miete', 'Mieteinnahmen')
  s.shopSchema = 9
}
// Two built-ins got the names that Finanzguru uses. Its category for bicycles was the only one below
// transport that Piepen did not have, so an import put these bookings into the main category.
const alignedLabels = { Reisen: 'Urlaub', 'Futter & Bedarf': 'Futter & Tierbedarf' }
export function alignCategories(s) {
  if (s.shopSchema >= 10) return
  renameCategories(s, alignedLabels)
  for (const r of s.rows) if (r.fileCat === 'Mobilität') r.fileCat = 'Fahrrad'
  // An own category can have stood below the one that it replaces, here or in an earlier step. That
  // place is gone, so it becomes a main category.
  const names = new Set(labelNames(s))
  for (const [name, meta] of Object.entries(s.labels))
    if (meta.parent === name || (meta.parent && !names.has(meta.parent))) meta.parent = ''
  // A former main category can be a subcategory now. Keep two levels.
  for (const meta of Object.values(s.labels))
    if (meta.parent) meta.parent = parentOf(s, meta.parent) || meta.parent
  s.shopSchema = 10
}
// Cash that is paid in got a category of its own. There was nothing better before, so what the user
// had filed under general income moves along.
export function separateDeposits(s) {
  if (s.shopSchema >= 11) return
  const { cash, deposit, income } = special
  const rowsOf = rowIndex(s)
  for (const r of s.rows) {
    if (r.cat) r.cat = depositCategory(r.cat, r)
    if (r.fileCat) r.fileCat = depositCategory(r.fileCat, r)
  }
  moveReceived(s, rowsOf, cash, deposit)
  for (const [k, cat] of Object.entries(s.tags)) {
    if (cat !== income || !k.endsWith('|+')) continue
    const rows = rowsOf(k.slice(0, -2)).filter((r) => r.amount > 0)
    if (rows.length && rows.every((r) => depositCategory(cat, r) === deposit)) s.tags[k] = deposit
  }
  s.shopSchema = 11
}
// Some banks have no field for the payee and only send a text, which became the name of the booking.
// Now the name is the payee in that text, and the text stays the purpose. Every sync brings such
// texts again, but what was stored for the former names only has to move once.
export function readPayees(s) {
  const first = !(s.shopSchema >= 12)
  const payeeOf = (r) => (r.name === r.note && payeeInText(r.note)) || r.name
  const unread = (r) => payeeOf(r) !== r.name
  // The server still needs the reservations as the bank sent them, so these are copies.
  for (const a of s.accounts)
    if (a.pending?.some(unread)) a.pending = a.pending.map((r) => ({ ...r, name: payeeOf(r) }))
  const read = new Set(s.rows.filter(unread))
  const moving = first && read.size > 0
  const rowsOf = moving && rowIndex(s)
  const partners = moving && Map.groupBy(s.rows, (r) => partnerKey(r, s))
  for (const r of read) r.name = payeeOf(r)
  if (moving) {
    moveRules(s, read, rowsOf)
    moveContracts(s, read, partners)
  }
  if (first) s.shopSchema = 12
}
// A text often begins with how somebody paid, so one rule could apply to many payees. It goes on
// with those for whom the user chose it.
function moveRules(s, read, rowsOf) {
  for (const [k, cat] of Object.entries(s.tags)) {
    if (k.startsWith('shop:')) continue
    const [side = ''] = /\|(?:\+|-?1)$/.exec(k) || []
    const name = k.slice(0, k.length - side.length)
    const rows = rowsOf(name).filter((r) => !side || r.amount > 0 === (side !== '|-1'))
    const moved = rows.filter((r) => read.has(r))
    if (moved.length && moved.length === rows.length) delete s.tags[k]
    const chosen = moved.filter((r) => r.cat === cat)
    for (const r of chosen.length ? chosen : moved) s.tags[merchant(paidTo(r, s)) + side] ??= cat
  }
}
// A contract that turns out to stand for several payees keeps its former identifier.
function moveContracts(s, read, partners) {
  const moved = (id) => {
    const [, partner, date, amount] = contractId.exec(id)
    const rows = partners.get(partner) || []
    const start = rows.filter((r) => r.date === date && r.amount === +amount)
    const names = new Set((start.length ? start : rows).map((r) => partnerKey(r, s)))
    return names.size === 1 ? [...names][0] + id.slice(partner.length) : id
  }
  const movedPayment = (k) => {
    try {
      const [id, date] = JSON.parse(k)
      return JSON.stringify([moved(id), date])
    } catch {
      return k
    }
  }
  for (const saved of [s.cycles, s.plans, s.mergedContracts])
    for (const [id, value] of Object.entries(saved || {})) {
      delete saved[id]
      saved[moved(id)] ??= value
    }
  for (const { source } of Object.values(s.plans))
    if (source && partners.get(partnerKey(source, s))?.some((r) => read.has(r)))
      source.name = payeeInText(source.name) || source.name
  for (const [from, to] of Object.entries(s.mergedContracts || {}))
    s.mergedContracts[from] = moved(to)
  for (const r of s.rows) if (r.contractId) r.contractId = moved(r.contractId)
  s.separateContracts &&= s.separateContracts.map((pair) => pair.map(moved))
  s.excludedPayments &&= s.excludedPayments.map(movedPayment)
  s.dismissedDebits &&= s.dismissedDebits.map(movedPayment)
}
