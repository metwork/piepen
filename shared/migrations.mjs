// One-time upgrades of stored categories from older versions.
import { special } from './category-names.mjs'
import { sum } from './dates.mjs'
import { findShop, mccCategory } from './merchants.mjs'
import { paidTo, payee, serviceOf } from './payment-services.mjs'
import { cycleKey, key, merchant } from './rows.mjs'
import {
  category,
  families,
  learn,
  learnedCategory,
  parentOf,
  rules,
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
export function mergeLabels(s) {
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
    else if (formerFamilies[meta.parent]?.includes(name))
      meta.parent = homeOf(renamedLabels[name] || name)
    else if (meta.parent) meta.parent = rename(meta.parent)
  }
  // A former main category can be a subcategory now. Keep two levels.
  for (const meta of Object.values(s.labels))
    if (meta.parent) meta.parent = parentOf(s, meta.parent) || meta.parent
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
  const rename = (name) => (Object.hasOwn(retiredLabels, name) ? retiredLabels[name] : name)
  for (const r of s.rows) {
    if (r.cat) r.cat = rename(r.cat)
    if (r.ml) r.ml = { ...r.ml, cat: rename(r.ml.cat) }
  }
  for (const k of Object.keys(s.tags)) s.tags[k] = rename(s.tags[k])
  for (const item of [...Object.values(s.plans), ...Object.values(s.shops || {})])
    if (item.cat) item.cat = rename(item.cat)
  for (const from of Object.keys(retiredLabels)) delete s.labels[from]
  for (const meta of Object.values(s.labels)) if (meta.parent) meta.parent = rename(meta.parent)
  s.shopSchema = 4
}
// Built-ins that only changed their name. Custom colors and symbols move along.
const renamedLabels = { Kommunikation: 'Internet & Mobilfunk' }
export function renameLabels(s) {
  if (s.shopSchema >= 5) return
  const rename = (name) => (Object.hasOwn(renamedLabels, name) ? renamedLabels[name] : name)
  for (const r of s.rows) {
    if (r.cat) r.cat = rename(r.cat)
    if (r.ml) r.ml = { ...r.ml, cat: rename(r.ml.cat) }
  }
  for (const k of Object.keys(s.tags)) s.tags[k] = rename(s.tags[k])
  for (const item of [...Object.values(s.plans), ...Object.values(s.shops || {})])
    if (item.cat) item.cat = rename(item.cat)
  for (const [from, to] of Object.entries(renamedLabels)) {
    if (s.labels[from]) s.labels[to] ??= s.labels[from]
    delete s.labels[from]
  }
  for (const meta of Object.values(s.labels)) if (meta.parent) meta.parent = rename(meta.parent)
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
// Rent received used to be filed under the rent one pays.
function moveRentReceived(s, rowsOf) {
  const [paid, received] = ['Miete', 'Mieteinnahmen']
  const refund = (r) => rules[special.refunds].test(r.name + ' ' + (r.note || ''))
  for (const r of s.rows) if (r.cat === paid && r.amount > 0 && !refund(r)) r.cat = received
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
  moveRentReceived(s, rowsOf)
  s.shopSchema = 9
}
