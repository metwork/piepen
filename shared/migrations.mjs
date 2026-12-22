// One-time upgrades of stored categories from older versions.
import { findShop } from './merchants.mjs'
import { families, parentOf } from './categories.mjs'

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
