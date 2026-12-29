// Learns from the corrections of the user which category a booking gets when no rule knows it.
import { special } from './category-names.mjs'
import { bankNotice } from './contracts.mjs'
import { latin } from './letters.mjs'
import { findShop } from './merchants.mjs'
import { paidTo, payee } from './payees.mjs'
import { isLead, serviceOf, shopText } from './payment-services.mjs'
import { isCardPayment } from './purchases.mjs'
import { merchant, categoryInfo, learnedCategory } from './engine.mjs'

export const correctionLimit = 5
// Learning needs this much variety among the confirmed bookings.
export const minMerchants = 6
export const minCategories = 2
// The general categories and transfers teach the model nothing.
const excludedLabels = new Set([
  special.transfer,
  special.other,
  special.income,
  special.salary,
  special.refunds,
])

export const isExample = (cat) => !!cat && !excludedLabels.has(cat)

// Only explicit assignments and user-created merchant rules supply training labels. Without a payee
// there is nothing to learn from.
function trainingLabel(r, s) {
  if (r.transfer || r.noTraining || !payee(r, s)) return ''
  const cat = r.cat || learnedCategory(r, s)
  return isExample(cat) ? cat : ''
}
// These say nothing about the partner, just like the words with which banks begin.
const fillers =
  /^(?:gmbh|mbh|sepa|lastschrift|zahlung|karte|eur|filiale|verwendungszweck|ref|mandat|kauf|danke)$/
function words(text) {
  const found = latin(
    String(text || '')
      .slice(0, 240)
      .toLowerCase(),
  )
    .replace(/([aou])e/g, '$1')
    .replace(/\b[a-z]*\d[a-z\d]*\b/g, ' ')
    .match(/[a-z]{3,}/g)
  return (found || []).filter((word) => !fillers.test(word) && !isLead(word))
}
function merchantGroup(r, s) {
  const shop = findShop(r, s)
  if (shop) return 'shop:' + shop.id
  const name = merchant(paidTo(r, s))
  return words(name).join(' ') || name.replace(/\d+/g, '#')
}
export function trainingStats(s) {
  const groups = new Set(),
    labels = new Set()
  let count = 0
  for (const r of s.rows) {
    const cat = trainingLabel(r, s)
    if (!cat) continue
    count++
    groups.add(merchantGroup(r, s))
    labels.add(cat)
  }
  return { count, merchants: groups.size, categories: labels.size }
}
// The text that tells the partners apart. A bank describes all card payments in the same words, and so
// does a payment service. Only the shop differs, which stands before its number and its address.
function partnerText(r, s) {
  if (serviceOf(r.name)) return payee(r, s)
  if (!isCardPayment(r)) return r.name + ' ' + (r.note || '')
  return /^[^\p{L}]*[^\d/]*/u.exec(shopText(r))[0]
}
function features(r, s, recurring) {
  const terms = new Set()
  for (const word of words(partnerText(r, s))) {
    terms.add('w:' + word)
    for (let n = 3; n <= 5; n++)
      for (let i = 0; i + n <= word.length; i++) terms.add(word.slice(i, i + n))
  }
  terms.add('#amount' + Math.floor(Math.log2(1 + Math.abs(r.amount) / 100)))
  terms.add(r.amount > 0 ? '#in' : '#out')
  if (recurring) terms.add('#recurring')
  return terms
}
function examples(s) {
  const dates = new Map()
  return s.rows
    .map((r, index) => ({ r, index, group: merchantGroup(r, s), label: trainingLabel(r, s) }))
    .sort((a, b) => a.r.date.localeCompare(b.r.date) || a.index - b.index)
    .map(({ r, index, group, label }) => {
      const id = group + '|' + Math.sign(r.amount) + '|' + r.account
      const gap = (Date.parse(r.date) - dates.get(id)) / 86400000
      if (!r.transfer) dates.set(id, Date.parse(r.date))
      return {
        index,
        group,
        label,
        direction: Math.sign(r.amount),
        recurring: [30, 60, 91, 182, 365].some((d) => Math.abs(gap - d) <= 5),
      }
    })
}

function fit(samples) {
  const labels = [...new Set(samples.map((x) => x.label))]
  if (labels.length < 2) return null
  const directions = new Map(labels.map((label) => [label, new Set()]))
  for (const x of samples) directions.get(x.label).add(x.direction)
  const counts = new Map()
  for (const x of samples) for (const term of x.terms) counts.set(term, (counts.get(term) || 0) + 1)
  // Keep the most widely supported terms and bound the dense weight matrix.
  const limit = Math.min(12000, Math.floor(1500000 / labels.length))
  const vocab = new Map(
    [...counts]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([term, n], i) => [term, { i, idf: 1 + Math.log((1 + samples.length) / (1 + n)) }]),
  )
  const weights = labels.map(() => new Float32Array(vocab.size))
  function vector(terms) {
    const ids = [],
      values = []
    let norm = 0,
      known = 0,
      text = 0
    for (const term of terms) {
      const f = vocab.get(term),
        meta = term.startsWith('#')
      if (!meta) text++
      if (!f) continue
      if (!meta) known++
      const value = f.idf * (meta ? 0.35 : term.startsWith('w:') ? 1.5 : 1)
      ids.push(f.i)
      values.push(value)
      norm += value * value
    }
    norm = Math.sqrt(norm) || 1
    return { ids, values: values.map((v) => v / norm), evidence: known >= 3 && known >= text * 0.2 }
  }
  function probabilities({ ids, values }) {
    const logits = weights.map((w) => {
      let z = 0
      for (let j = 0; j < ids.length; j++) z += w[ids[j]] * values[j]
      return z
    })
    const max = Math.max(...logits),
      exp = logits.map((z) => Math.exp(z - max))
    const total = exp.reduce((a, b) => a + b, 0)
    return exp.map((v) => v / total)
  }
  // Multinomial logistic regression with sparse SGD and a deterministic shuffle.
  const data = samples.map((x) => ({ ...vector(x.terms), target: labels.indexOf(x.label) }))
  let seed = 317
  for (let epoch = 0; epoch < 16; epoch++) {
    for (let i = data.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const j = seed % (i + 1),
        temp = data[j]
      data[j] = data[i]
      data[i] = temp
    }
    for (const x of data) {
      const probs = probabilities(x)
      for (let k = 0; k < labels.length; k++) {
        const step = (0.9 / (1 + epoch * 0.08)) * ((k === x.target ? 1 : 0) - probs[k])
        const w = weights[k]
        for (let i = 0; i < x.ids.length; i++) w[x.ids[i]] += step * x.values[i]
      }
    }
  }
  return (x) => {
    const v = vector(x.terms)
    if (!v.evidence) return null
    const p = probabilities(v),
      score = Math.max(...p)
    const cat = labels[p.indexOf(score)]
    return directions.get(cat).has(x.direction) ? { cat, score } : null
  }
}

export function trainClassifier(s) {
  const stats = trainingStats(s)
  const result = {
    stats: { ...stats, trainedAt: new Date().toISOString(), ready: false, pending: 0 },
    predictions: [],
  }
  if (stats.merchants < minMerchants || stats.categories < minCategories) return result
  const samples = examples(s)
  // Repeated monthly payments must not dominate the training set.
  let taken = 0
  const counts = new Map()
  const training = samples
    .slice()
    .reverse()
    .filter((x) => {
      if (!x.label) return false
      const n = counts.get(x.group) || 0
      counts.set(x.group, n + 1)
      if (n >= 8 || taken >= 4000) return false
      taken++
      x.terms = features(s.rows[x.index], s, x.recurring)
      return true
    })
  result.stats.count = training.length
  const predict = fit(training)
  if (!predict) return result
  result.stats.ready = true
  for (const x of samples) {
    const r = s.rows[x.index]
    if (x.label || r.transfer || r.cat || r.noTraining || r.noRule) continue
    const info = categoryInfo({ ...r, ml: undefined }, s)
    if (info.learned || info.file || (info.match && (!info.term || info.exact))) continue
    const prediction = predict({ direction: x.direction, terms: features(r, s, x.recurring) })
    if (prediction) result.predictions.push([x.index, prediction])
  }
  return result
}
export function installClassifier(s, result) {
  s.mlStats = result.stats
  for (const r of s.rows) delete r.ml
  for (const [i, p] of result.predictions) s.rows[i].ml = p
}
export function needsDailyTraining(s, now = Date.now()) {
  return (
    !!s?.rows.length &&
    s.mlEnabled !== false &&
    (!s.mlStats?.trainedAt || now - Date.parse(s.mlStats.trainedAt) >= 86400000)
  )
}
export function needsReview(r, s, contractId) {
  if (r.transfer || r.cat || s.mlEnabled === false || bankNotice(r)) return false
  const info = categoryInfo(r, s, contractId)
  if (info.contract || info.learned || info.file || info.model) return false
  return !info.match || !!info.suggestion
}

// Compare saved assignments rather than counting changes to unrelated settings.
export function updateTraining(state, previous, imported = false) {
  if (state.mlEnabled === false || !state.rows.length) {
    delete state.mlStats
    for (const r of state.rows) delete r.ml
    return false
  }
  const stats = (state.mlStats = { ...previous?.mlStats })
  const corrections = new Map()
  const count = (r, n) => {
    if (!isExample(r.cat) || r.noTraining) return
    const key = JSON.stringify([r.account, r.bankId || [r.date, r.name, r.amount], r.cat])
    corrections.set(key, (corrections.get(key) || 0) + n)
  }
  for (const r of previous?.rows || []) count(r, -1)
  for (const r of state.rows) count(r, 1)
  let added = 0,
    removed = 0
  for (const n of corrections.values())
    if (n > 0) added += n
    else removed -= n
  stats.pending = (stats.pending || 0) + Math.max(added, removed)
  const reset =
    JSON.stringify(previous?.shops) !== JSON.stringify(state.shops) ||
    removed > 0 ||
    previous?.rows.length > state.rows.length ||
    previous?.mlEnabled === false
  if (reset) for (const r of state.rows) delete r.ml
  const fromFile = state.imports?.length > (previous?.imports?.length ?? 0)
  return (
    reset || imported || fromFile || stats.pending >= correctionLimit || needsDailyTraining(state)
  )
}
