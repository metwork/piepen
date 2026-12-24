// One-time upgrades of stored categories from older versions.
import { special } from './category-names.mjs'
import { findShop } from './merchants.mjs'
import { payee, serviceOf } from './payment-services.mjs'
import { families, learn, learnedCategory, parentOf } from './categories.mjs'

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
      meta.parent = parentOf({}, renamedLabels[name] || name)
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
