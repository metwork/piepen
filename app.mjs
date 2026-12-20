import { brandLogos } from './logos.mjs'
import {
  paymentTitle,
  findShop,
  shopIndex,
  normalizeShop,
  changeShop,
  removeShop,
} from './merchants.mjs'
import {
  trainingStats,
  needsReview,
  correctionLimit,
  trainClassifier,
  installClassifier,
  needsDailyTraining,
  updateTraining,
} from './classifier.mjs'
import {
  modelThreshold,
  categoryInfo,
  monthlyGroups,
  expenseGroups,
  historyRanges,
  setContract,
  accuracy,
  captureForecast,
  families,
  coverage,
  projected,
  irregular,
  changeLabel,
  labelNames,
  parentOf,
  review,
  prepare,
  cycleKey,
  learn,
  available,
  iso,
  day,
  month,
  category,
  rules,
  sum,
  contracts,
  forecast,
  cents,
} from './engine.mjs'
const $ = (q) => document.querySelector(q),
  dialog = $('dialog')
function localDay() {
  const now = new Date()
  return iso(new Date(+now - now.getTimezoneOffset() * 60000))
}
let today = localDay()
const date = (d, opts = { day: 'numeric', month: 'short' }) =>
  new Date(d).toLocaleDateString('de-DE', { ...opts, timeZone: 'UTC' })
const money = (n) => (n / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })
const signed = (n) => (n > 0 ? '+' : '') + money(n)
const esc = (v) =>
  String(v)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const paths = {
  shield: 'M12 3 4 6v5q0 6 8 10 8-4 8-10V6z M9 12l2 2 4-5',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  logout: 'M10 4H4v16h6M9 12h12m-5-5 5 5-5 5',
  Analysen: 'M5 20V10h2v10zM11 20V4h2v16zM17 20V7h2v13z',
  list: 'M3 5h1M3 12h1M3 19h1M9 5h12M9 12h12M9 19h12',
  calendar: 'M4 5h16v16H4z M4 10h16 M8 3v4M16 3v4',
  profile:
    'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0M5 19q7-10 14 0',
  sort: 'M3 5h18M6 12h12M10 19h4',
  back: 'M15 5l-7 7 7 7',
  Übersicht: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  Buchungen: 'M3 7h17l-4-4M21 17H4l4 4',
  Verträge: 'M5 3h10l4 4v14H5z M14 3v6h5 M9 13h6 M9 17h4',
  Prognose: 'M2 18l7-8 5 4 8-10m-7 0h7v7',
  plus: 'M12 5v14M5 12h14',
  sync: 'M20 5v5h-5M4 19v-5h5M20 10a8.2 8.2 0 0 0-15-2M4 14a8.2 8.2 0 0 0 15 2',
  settings:
    'M9 5l1-3h4l1 3 3 1 2-.4 2 3.5-2 2v2l2 2-2 3.5-3-.6-2 1-1 3h-4l-1-3-2-1-3 .6-2-3.5 2-2v-2l-2-2L4 5.6 6 6z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  down: 'M6 9l6 6 6-6',
  right: 'M5 12h14m-6-6 6 6-6 6',
  in: 'M18 6 6 18M6 7v11h11',
  out: 'M6 18 18 6M7 6h11v11',
  close: 'M6 6l12 12M6 18 18 6',
  eye: 'M2 12Q12 -4 22 12Q12 28 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  repeat: 'M3 11V9a3 3 0 0 1 3-3h13l-3-3M21 13v2a3 3 0 0 1-3 3H5l3 3',
}
const icon = (k) =>
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  paths[k] +
  '"/></svg>'
const btn = (a, t, cl = '') =>
  '<button type="button" class="' + cl + '" data-act="' + a + '">' + t + '</button>'
const pick = (id, items, val) =>
  '<span class="pick"><select id="' +
  id +
  '" name="' +
  id +
  '">' +
  Object.entries(items)
    .map(
      ([v, t]) =>
        '<option value="' +
        esc(v) +
        '" ' +
        (v == val ? 'selected' : '') +
        '>' +
        esc(t) +
        '</option>',
    )
    .join('') +
  '</select>' +
  icon('down') +
  '</span>'
const empty = () => ({ rows: [], tags: Object.create(null), cycles: {}, balance: 0 })
function example() {
  const s = empty()
  s.balance = 482635
  const add = (name, amt, d) => s.rows.push({ name, amount: amt, date: d })
  for (const [name, amt, offset] of [
    ['Spotify Premium', -1299, 2],
    ['Vodafone', -3999, 4],
    ['Netflix', -1399, 6],
    ['Stadtwerke', -8900, 8],
    ['Allianz', -5420, 11],
    ['Gehalt · Studio Nord', 325000, 15],
    ['Wohnungsmiete', -108000, 17],
    ['FitX', -2490, 19],
  ]) {
    for (let i = 1; i <= 5; i++) add(name, amt, month(day(today, offset), -i))
  }
  for (const [n, a, i] of [
    ['REWE', -5462, 0],
    ['Amazon', -3299, 1],
    ['Deutsche Bahn', -4990, 2],
    ['Café Central', -860, 2],
    ['Lidl', -6820, 3],
    ['Kleinanzeigen', 24500, 4],
    ['Zalando', -12900, 5],
    ['Aral', -7230, 6],
    ['IKEA', -22460, 7],
    ['Rückerstattung', 18300, 9],
    ['EDEKA', -8845, 10],
    ['Restaurant Roma', -6240, 11],
    ['dm Drogerie', -2810, 13],
    ['Lidl', -4320, 16],
    ['Amazon', -15340, 17],
    ['Deutsche Bahn', -7900, 18],
    ['Kleinanzeigen', 36800, 20],
    ['REWE', -8144, 21],
    ['Apple Store', -35000, 23],
    ['Shell', -6520, 24],
    ['Hotel Berlin', -42000, 29],
  ])
    add(n, a, day(today, -i))
  s.accounts = [
    { id: 'main', name: 'Girokonto', kind: 'Girokonto', balance: s.balance + 18423 },
    { id: 'card', name: 'Visa', kind: 'Girokonto', balance: -18423 },
  ]
  s.rows.find((r) => r.name === 'Amazon').account = 'card'
  s.rows.find((r) => r.name === 'Netflix').amount = -1699
  for (const [account, amount] of [
    ['main', -32000],
    ['card', 32000],
  ])
    s.rows.push({ name: 'Kartenabrechnung', date: day(today, -6), amount, account })
  return s
}
const storage = localStorage.getItem('finanzmomo-v1') !== null ? 'finanzmomo-v1' : 'piepen-v1'
let saved = JSON.parse(localStorage.getItem(storage) || 'null'),
  demo = !saved,
  s = saved || example(),
  page,
  active,
  span = 30,
  period = 0,
  horizon = 30,
  hidden = false,
  query = '',
  filter = '',
  timer
Object.setPrototypeOf(s.tags, null)
const pages = [
  'Übersicht',
  'Buchungen',
  'Verträge',
  'Prognose',
  'Konten',
  'Analysen',
  'Statistik',
  'Kalender',
  'Prüfen',
]
paths.Konten = 'M2 5h20v14H2zM2 10h20M6 15h4'
const periods = {
  1: 'Monatlich',
  2: 'Alle zwei Monate',
  3: 'Vierteljährlich',
  6: 'Halbjährlich',
  12: 'Jährlich',
}
const colors = ['#126354', '#eab039', '#9c5838', '#80aa93', '#cc8264', '#c6b992']
function notice(t) {
  const el = $('dialog[open] .settingsFeedback') || $('[role=status]')
  el.textContent = t
  el.hidden = false
  clearTimeout(timer)
  timer = setTimeout(() => (el.hidden = true), 3200)
}
async function save(msg) {
  if (managed && !demo) {
    if (saving || locked) return
    saving = true
    document.body.inert = true
    try {
      const result = await api('save', { version, state: prepare(s) })
      version = result.version
      s.mlStats = result.mlStats
      if (result.clearModel) for (const r of s.rows) delete r.ml
      dialog.close()
      render()
      notice(msg + ' · Synchronisiert')
    } catch (e) {
      dialog.close()
      const message =
        e.status === 409 ? e.message : 'Speichern nicht bestätigt. Bitte Daten erneut prüfen.'
      if (!locked) {
        try {
          const fresh = await api('state')
          version = fresh.version
          s = fresh.state || example()
          demo = !fresh.state
          render()
        } catch {
          showLogin()
        }
      }
      notice(message)
    } finally {
      saving = false
      document.body.inert = false
    }
    return
  }
  prepare(s)
  if (demo) {
    if (s.mlEnabled !== false && (s.mlStats?.pending >= correctionLimit || needsDailyTraining(s)))
      installClassifier(s, trainClassifier(s))
  } else {
    try {
      if (updateTraining(s, JSON.parse(localStorage.getItem(storage) || 'null')))
        installClassifier(s, trainClassifier(s))
      captureForecast(s, localDay())
      localStorage.setItem(storage, JSON.stringify(s))
      saved = s
    } catch {
      notice('Speichern fehlgeschlagen. Bitte Daten exportieren.')
      dialog.close()
      render()
      return
    }
  }
  dialog.close()
  render()
  notice(msg + (demo ? ' · Demo' : ''))
}
const fmt = (n) => (hidden ? '•••• €' : money(n))
function chart(n, futureOnly = false, dataSet = s, projectionData = null) {
  const past = futureOnly ? 0 : Math.round(n / 2)
  const { points } = projectionData || forecast(dataSet, today, n)
  const data = [{ date: today, balance: dataSet.balance }]
  const totals = new Map()
  for (const r of dataSet.rows) totals.set(r.date, (totals.get(r.date) || 0) + r.amount)
  for (let i = 0; i < past; i++) {
    const p = data[0]
    data.unshift({ date: day(p.date, -1), balance: p.balance - (totals.get(p.date) || 0) })
  }
  data.push(...points)
  const end = data.length - 1
  const bounds = data.flatMap((p) => [
    p.low ?? p.balance,
    p.high ?? p.balance,
    p.events ? p.low - sum(p.events) : p.balance,
  ])
  const min = Math.min(...bounds),
    max = Math.max(...bounds)
  const unit = 10 ** Math.floor(Math.log10(Math.max(1, (max - min) / 4)))
  const step = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12.5, 15, 20]
    .map((v) => Math.ceil(v * unit))
    .find((v) => Math.ceil(max / v) - Math.floor(min / v) <= 4)
  const top = Math.ceil(max / step) * step + (max === min ? 2 * step : 0)
  const x = (i) => (i / end) * 600,
    y = (v) => 14 + ((top - v) / step) * 44
  function path(start, finish, k = 'balance') {
    const value = (i) => data[i][k] ?? data[i].balance
    let d = 'M' + x(start) + ' ' + y(value(start))
    for (let i = start + 1; i <= finish; i++) {
      const event = sum(data[i].events || [])
      d += ' L' + x(i) + ' ' + y(value(i) - event)
      if (event) d += ' V' + y(value(i))
    }
    return d
  }
  const ticks = Array.from(
    { length: 5 },
    (_, i) =>
      '<small style="top:' +
      (14 + 44 * i) / 2.05 +
      '%">' +
      (hidden
        ? '•••'
        : ((top - i * step) / 100).toLocaleString('de-DE', { maximumFractionDigits: 2 }) + ' €') +
      '</small><i style="top:' +
      (14 + 44 * i) / 2.05 +
      '%"></i>',
  ).join('')
  const line = (d, attr = '') =>
    '<path d="' +
    d +
    '" stroke="' +
    (attr ? '#bd7812' : '#107666') +
    '" stroke-width="2.5" vector-effect="non-scaling-stroke" fill="none" ' +
    attr +
    '/>'
  const times = Array.from({ length: 6 }, (_, i) => Math.round((i * end) / 5)).filter(
    (i) => !past || Math.abs(i - past) > end * 0.09,
  )
  if (past) times.push(past)
  times.sort((a, b) => a - b)
  const label = (i) =>
    '<em style="left:' +
    (i / end) * 100 +
    '%" class="' +
    (i === past ? 'blue' : i === end ? 'end' : '') +
    '">' +
    (i === past ? 'Heute' : date(data[i].date)) +
    '</em>'
  const band =
    path(past, end, 'high') +
    points
      .slice()
      .reverse()
      .map((p, j) => ' L' + x(end - j) + ' ' + y(p.low) + ' V' + y(p.low - sum(p.events)))
      .join('') +
    ' Z'
  const payday = points.find((p) => p.events.some((e) => e.salary))
  const lowest = coverage(dataSet.balance, points).low
  const markers = data
    .map((p, i) => {
      if (!p.events && i !== past) return ''
      const pos = ' style="left:' + (i / end) * 100 + '%;top:' + y(p.balance) / 2.05 + '%"'
      const dot = (kind, title) =>
        '<span class="mark ' + kind + '" title="' + title + '"' + pos + '></span>'
      return (
        (p.events?.some((e) => e.amount < 0) ? dot('debit', 'Ausgabe') : '') +
        (p.events?.some((e) => e.amount > 0)
          ? dot(p === payday ? 'payday' : 'credit', p === payday ? 'Nächstes Gehalt' : 'Einnahme')
          : '') +
        (lowest === p || (!lowest.date && i === past) ? dot('bottom', 'Tiefster Stand') : '')
      )
    })
    .join('')
  window.graph = data
  return (
    '<div class="graph" tabindex="0" role="slider" aria-label="Kontostand pro Tag" aria-valuemin="0" aria-valuemax="' +
    end +
    '" aria-valuenow="' +
    past +
    '">' +
    ticks +
    '<svg viewBox="0 0 600 205" preserveAspectRatio="none" aria-hidden="true"><path d="' +
    band +
    '" fill="#d69c31" opacity=".17"/>' +
    line(path(0, past)) +
    line(path(past, end), 'stroke-dasharray="6 5"') +
    '</svg><div class="today" style="left:' +
    (past / end) * 100 +
    '%"><b style="top:' +
    y(dataSet.balance) / 2.05 +
    '%"></b></div>' +
    markers +
    times.map(label).join('') +
    '<div class="pointer" hidden></div></div><div class="readout" aria-live="polite" hidden></div>'
  )
}
function dayItems(p) {
  return (
    [...p.events, ...p.estimates]
      .map(
        (r, i) =>
          '<div class="dayitem"><span>' +
          esc(r.name) +
          ' <small>' +
          (i >= p.events.length ? 'geschätzt' : r.salary ? 'Gehalt' : 'regelmäßig') +
          '</small></span><b class="' +
          (r.amount > 0 ? 'green' : '') +
          '">' +
          (hidden ? fmt(0) : signed(r.amount)) +
          '</b></div>',
      )
      .join('') || '<p>Keine Zahlungen erwartet.</p>'
  )
}
function bindChart(g) {
  const data = window.graph,
    last = data.length - 1,
    readout = $('.readout'),
    pointer = $('.pointer')
  function show(index) {
    const i = Math.min(last, Math.max(0, index)),
      p = data[i]
    g.setAttribute('aria-valuenow', i)
    const title =
      (p.date === today
        ? 'Heute'
        : date(p.date, { weekday: 'short', day: 'numeric', month: 'short' })) +
      ' · ' +
      fmt(p.balance)
    g.setAttribute('aria-valuetext', title)
    pointer.hidden = false
    pointer.style.left = (i / last) * 100 + '%'
    readout.hidden = false
    readout.innerHTML = '<strong>' + title + '</strong>' + (p.events ? dayItems(p) : '')
  }
  g.onpointermove = g.onpointerdown = (e) => {
    if (e.type === 'pointerdown') g.setPointerCapture(e.pointerId)
    show(Math.round(((e.clientX - g.getBoundingClientRect().left) / g.clientWidth) * last))
  }
  g.onkeydown = (e) => {
    if (e.key === 'Escape') {
      pointer.hidden = readout.hidden = true
      return
    }
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
    e.preventDefault()
    show(
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? last
          : +g.getAttribute('aria-valuenow') + (e.key === 'ArrowRight' ? 1 : -1),
    )
  }
}
function stats(n) {
  const rows = s.rows.filter((r) => !r.transfer && r.date > day(today, -n))
  const inc = sum(rows.filter((r) => r.amount > 0))
  return (
    '<div class="stats">' +
    [
      ['in', 'Einnahmen', inc],
      ['out', 'Ausgaben', inc - sum(rows)],
      ['Prognose', 'In ' + n + ' Tagen', forecast(s, today, n).points.at(-1).balance],
    ]
      .map(
        ([k, t, v]) =>
          '<div><i class="' +
          k +
          '">' +
          icon(k) +
          '</i><div>' +
          t +
          '<strong>' +
          fmt(v) +
          '</strong></div></div>',
      )
      .join('') +
    '</div>'
  )
}
const periodsShown = { 0: '30 Tage', 1: '90 Tage', 2: '1 Jahr' }
let expenseSelection = '',
  expenseList = []
function donut() {
  expenseList = expenseGroups(s, today, [30, 90, 365][period])
  const total = sum(expenseList)
  let offset = 0
  const point = (t) =>
    [50 + 43 * Math.cos(t * 2 * Math.PI), 50 + 43 * Math.sin(t * 2 * Math.PI)].join(' ')
  const segments = expenseList
    .map(({ name, amount }, i) => {
      const fraction = amount / total
      const length = fraction - Math.min(0.006, fraction * 0.12)
      const d =
        'M' + point(offset) + ' A43 43 0 ' + (length > 0.5 ? 1 : 0) + ' 1 ' + point(offset + length)
      offset += fraction
      const shape =
        expenseList.length === 1 ? 'circle cx="50" cy="50" r="43"' : 'path d="' + d + '"'
      return (
        '<' +
        shape +
        ' data-act="expense-' +
        i +
        '" stroke="' +
        paint(name, colors[i]) +
        '" pathLength="100" />'
      )
    })
    .join('')
  const legend = expenseList
    .map(({ name, amount }, i) =>
      btn(
        'expense-' + i,
        '<i style="background:' +
          paint(name, colors[i]) +
          '"></i><span>' +
          esc(labelText(name)) +
          '</span><b>' +
          fmt(amount) +
          '</b>' +
          icon('right'),
        'legend',
      ),
    )
    .join('')
  return (
    '<section class="expenses"><div class="flex"><h2>Ausgaben</h2>' +
    pick('period', periodsShown, period) +
    '</div><div class="ring"><svg viewBox="0 0 100 100" fill="none" stroke-width="11" aria-hidden="true">' +
    segments +
    '</svg><div>Gesamt<strong>' +
    fmt(total) +
    '</strong></div></div><div class="legendList">' +
    (legend || '<p>Keine Ausgaben im Zeitraum.</p>') +
    '</div></section>'
  )
}
function clearFilters() {
  reviewOnly = false
  accountFilter = query = filter = expenseSelection = ''
}
function openExpenses(index) {
  const group = expenseList[index]
  if (!group) return
  clearFilters()
  expenseSelection = group.name
  filter = group.name
  location.hash = 'buchungen'
  window.scrollTo(0, 0)
}
function shopBadge(name, brand) {
  const logo = brand && Object.hasOwn(brandLogos, brand) && brandLogos[brand]
  if (logo) {
    const [hex, path] = logo
    const [r, g, b] = hex.match(/../g).map((x) => parseInt(x, 16))
    const bg = 0.299 * r + 0.587 * g + 0.114 * b > 170 ? '#172e30' : '#fff'
    return (
      '<span class="logo shopLogo" aria-hidden="true" style="background:' +
      bg +
      '"><svg viewBox="0 0 24 24" fill="#' +
      hex +
      '"><path d="' +
      path +
      '"/></svg></span>'
    )
  }
  const letters = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join('')
    .toUpperCase()
  return '<span class="logo initials" aria-hidden="true">' + esc(letters || '?') + '</span>'
}
function shopTitle(r) {
  const shop = findShop(r, s)
  if (r.transfer || s.plans?.[r.id]?.title || r.amount >= 0) return r.name
  return shop?.name || paymentTitle(r.name)
}
function shopLine(r) {
  const name = shopTitle(r)
  return (
    shopBadge(name, !r.transfer && r.amount < 0 && findShop(r, s)?.brand) + '<span>' + esc(name)
  )
}
function manageShops() {
  const list = shopIndex(s)
    .list.slice()
    .sort((a, b) => Number(!!b.edited) - Number(!!a.edited) || a.name.localeCompare(b.name, 'de'))
  const counts = new Map()
  for (const r of s.rows) {
    const shop = r.amount < 0 && !r.transfer && findShop(r, s)
    if (shop) counts.set(shop.id, (counts.get(shop.id) || 0) + 1)
  }
  const assigned = (item) => s.tags['shop:' + item.id] || item.cat
  modal(
    'Händler verwalten',
    backToSettings() +
      btn('newShop', icon('plus') + 'Händler hinzufügen', 'primary') +
      '<input type="search" id="shopQuery" placeholder="Händler oder Kategorie suchen" aria-label="Händler oder Kategorie suchen">' +
      '<label class="check"><input type="checkbox" id="myShops">Nur Händler aus meinen Buchungen</label>' +
      '<small id="shopCount" aria-live="polite"></small><div class="shopList"></div>',
  )
  const box = $('.shopList')
  function refresh() {
    const q = normalizeShop($('#shopQuery').value)
    const items = list.filter(
      (item) =>
        (!$('#myShops').checked || counts.has(item.id)) &&
        normalizeShop([item.name, ...item.aliases, assigned(item)].join(' ')).includes(q),
    )
    $('#shopCount').textContent = items.length + ' von ' + list.length + ' Händlern'
    box.innerHTML =
      items
        .map((item, i) =>
          btn(
            'shopItem-' + i,
            shopBadge(item.name, item.brand) +
              '<span>' +
              esc(item.name) +
              '<small>' +
              esc(assigned(item)) +
              (item.edited ? ' · Eigene Regel' : '') +
              '</small></span>' +
              icon('right'),
            'shopItem',
          ),
        )
        .join('') || '<p>Kein passender Händler.</p>'
    box.onclick = (e) => {
      const action = e.target.closest('button')?.dataset.act
      if (action) shopForm(items[Number(action.slice(9))])
    }
  }
  $('#shopQuery').oninput = refresh
  $('#myShops').onchange = refresh
  refresh()
}
function shopForm(item) {
  const options = categoryOptions()
  delete options.Umbuchung
  const tag = 'shop:' + item?.id
  const reset = item?.edited || s.tags[tag]
  const action = item?.brand ? 'Standard wiederherstellen' : 'Händler entfernen'
  modal(
    item ? 'Händler bearbeiten' : 'Neuer Händler',
    btn('manageShops', icon('back') + 'Händler', 'link settingsBack') +
      field('Anzeigename', 'shopName', item?.name || '', 'required maxlength="90"') +
      '<label>Kategorie' +
      pick('shopCat', { '': 'Bitte auswählen', ...options }, s.tags[tag] || item?.cat || '') +
      '</label>' +
      field(
        'Weitere Schreibweisen (mit Komma trennen)',
        'aliases',
        item?.aliases.join(', ') || '',
        'maxlength="1000" placeholder="z. B. Muster Markt, Mustermarkt"',
      ) +
      '<p>Gilt auch für frühere Abbuchungen. Manuelle Zuordnungen bleiben erhalten. Namen von Zahlungsdiensten allein sind zu allgemein.</p>' +
      (reset ? btn('resetShop', action, 'danger') : ''),
    (f) => {
      changeShop(s, item?.id, f.shopName, f.shopCat, f.aliases.split(','))
      if (item) delete s.tags[tag]
      return save('Händler gespeichert')
    },
  )
  if (reset)
    $('[data-act=resetShop]').onclick = () =>
      modal(
        action + '?',
        '<p>Die eigene Händlerregel für ' +
          esc(item.name) +
          ' wird entfernt. Deine Buchungen bleiben erhalten.</p>',
        () => {
          removeShop(s, item.id)
          return save('Händlerregel entfernt')
        },
        action,
      )
}
function rows(list, up = false) {
  return (
    list
      .map((r) => {
        const c = active.find((c) => c.rows.includes(r))
        const sub =
          (up
            ? periods[r.interval]
            : '<i class="catdot" style="background:' +
              paint(category(r, s)) +
              '"></i>' +
              esc(labelText(category(r, s)))) +
          (page === 'Buchungen' ? ' · ' + esc(account(r.account).name) : '') +
          (up && r.increase && page === 'Verträge' ? ' · Erhöhung um ' + fmt(r.increase) : '')
        return btn(
          up ? 'plan-' + active.findIndex((item) => item.id === r.id) : 'edit-' + s.rows.indexOf(r),
          shopLine(r) +
            (c ? icon('repeat') : '') +
            '<small>' +
            sub +
            '</small></span><time>' +
            (!up && r.date === today
              ? 'Heute'
              : date(up && page !== 'Kalender' ? r.next : r.date)) +
            '</time><b class="' +
            (r.amount > 0 ? 'green' : '') +
            '">' +
            (hidden ? fmt(0) : signed(r.amount)) +
            '</b>',
          'row' + (up ? ' upcoming' : ''),
        )
      })
      .join('') || '<p>Keine passenden Buchungen.</p>'
  )
}
const panel = (title, tab, content) =>
  '<section><div class="flex"><h2>' +
  title +
  '</h2>' +
  btn('goto-' + tab, 'Alle anzeigen ' + icon('right'), 'link') +
  '</div>' +
  content +
  '</section>'
let scope = '',
  suggestions = [],
  categoryList = []
function paint(name, fallback = '#126354') {
  const color = s.labels[name]?.color
  return /^#[a-f0-9]{6}$/i.test(color) ? color : fallback
}
function labelText(name) {
  const symbol = s.labels[name]?.symbol
  return (symbol ? symbol + ' ' : '') + name
}
function categoryOptions() {
  return Object.fromEntries(
    labelNames(s)
      .map((k) => [k, (parentOf(s, k) ? labelText(parentOf(s, k)) + ' › ' : '') + labelText(k)])
      .sort((a, b) => a[1].localeCompare(b[1], 'de')),
  )
}
function manage(fromSettings = false) {
  const options = categoryOptions()
  categoryList = Object.keys(options)
  modal(
    'Kategorien',
    (fromSettings ? backToSettings() : '') +
      btn('newlabel', icon('plus') + 'Kategorie erstellen', 'primary') +
      '<p>Neue Regeln gelten auch für frühere Buchungen. Manuelle Zuordnungen bleiben bestehen.</p>' +
      '<input type="search" id="findCategory" aria-label="Kategorie suchen" placeholder="Kategorie suchen">' +
      '<div class="labelList">' +
      categoryList
        .map((k, i) =>
          btn(
            'label-' + i,
            '<i style="background:' + paint(k) + '"></i>' + esc(options[k]),
            'labelbtn',
          ),
        )
        .join('') +
      '</div><p id="noCategories" hidden>Keine passende Kategorie.</p>',
  )
  $('#findCategory').oninput = (e) => {
    const term = e.target.value.trim().toLowerCase()
    let found = false
    for (const button of dialog.querySelectorAll('.labelbtn')) {
      button.hidden = !button.textContent.toLowerCase().includes(term)
      if (!button.hidden) found = true
    }
    $('#noCategories').hidden = found
  }
}
function labelForm(old = '') {
  const builtin = Object.hasOwn(rules, old) || Object.hasOwn(families, old)
  const parents = labelNames(s).filter((k) => !parentOf(s, k) && k !== old)
  const children = old && labelNames(s).some((k) => parentOf(s, k) === old)
  modal(
    old ? 'Kategorie bearbeiten' : 'Neue Kategorie',
    field('Name', 'labelName', old, 'maxlength="40" required ' + (builtin ? 'readonly' : '')) +
      (children
        ? '<p>Hauptkategorie mit Unterkategorien</p>'
        : '<label>Gehört zu' +
          pick(
            'parent',
            { '': 'Eigene Hauptkategorie', ...Object.fromEntries(parents.map((k) => [k, k])) },
            parentOf(s, old),
          ) +
          '</label>') +
      field('Farbe', 'color', paint(old), 'type="color"') +
      field('Symbol oder Emoji', 'symbol', s.labels[old]?.symbol || '', 'maxlength="8"') +
      (old && !builtin ? btn('delLabel', 'Kategorie löschen', 'danger') : ''),
    (f) => {
      changeLabel(s, old, f.labelName.trim(), {
        parent: f.parent || '',
        color: f.color,
        symbol: f.symbol.trim(),
      })
      filter = expenseSelection = ''
      save('Kategorie gespeichert')
    },
  )
  if (old && !builtin)
    $('[data-act="delLabel"]').onclick = () =>
      modal(
        'Kategorie löschen?',
        '<p>Buchungen werden neu eingeordnet. Unterkategorien bleiben als Hauptkategorien erhalten.</p>',
        () => {
          for (const r of s.rows) if (r.cat === old) delete r.cat
          for (const plan of Object.values(s.plans)) if (plan.cat === old) delete plan.cat
          for (const k of Object.keys(s.tags)) if (s.tags[k] === old) delete s.tags[k]
          for (const item of Object.values(s.labels)) if (item.parent === old) item.parent = ''
          for (const [id, shop] of Object.entries(s.shops || {}))
            if (shop.cat === old) removeShop(s, id)
          delete s.labels[old]
          filter = expenseSelection = ''
          save('Kategorie gelöscht')
        },
        'Löschen',
      )
}
function transferPanel() {
  if (!s.possible.length) return ''
  return (
    '<section><details><summary>Mögliche Umbuchungen (' +
    s.possible.length +
    ')</summary><p>Gleicher Betrag auf zwei Konten innerhalb von vier Tagen. Erst nach Bestätigung aus Einnahmen und Ausgaben ausgenommen.</p>' +
    s.possible
      .map(({ r, p }, i) =>
        btn(
          'pair-' + i,
          esc(account(r.account).name) +
            ' → ' +
            esc(account(p.account).name) +
            ' · ' +
            date(r.date) +
            ' · ' +
            fmt(p.amount),
          'labelbtn',
        ),
      )
      .join('') +
    '</details></section>'
  )
}
function inspectPair(i) {
  const { r, p } = s.possible[i]
  modal(
    'Umbuchung prüfen',
    [r, p]
      .map(
        (t) =>
          '<p>' +
          esc(account(t.account).name) +
          ' · ' +
          date(t.date) +
          '<br>' +
          esc(t.name) +
          ' · ' +
          signed(t.amount) +
          '</p>',
      )
      .join('') +
      '<p>Bestätigen setzt beide Kategorien auf Umbuchung. Ablehnen schließt diese Abbuchung von der automatischen Erkennung aus.</p>' +
      btn('rejectPair', 'Ablehnen', 'danger'),
    () => {
      for (const t of [r, p]) {
        t.cat = 'Umbuchung'
        t.noTransfer = false
      }
      save('Umbuchung bestätigt')
    },
    'Bestätigen',
  )
  $('[data-act="rejectPair"]').onclick = () => {
    r.noTransfer = true
    save('Vorschlag abgelehnt')
  }
}
const tabs = ['Übersicht', 'Buchungen', 'Verträge', 'Analysen']
const parents = {
  Konten: 'Übersicht',
  Statistik: 'Übersicht',
  Prognose: 'Analysen',
  Kalender: 'Verträge',
  Prüfen: 'Verträge',
}
let contractOrder = 'interval',
  contractFilter = 'all',
  monthOffset = 0,
  detail = '',
  originTab = 'Übersicht'
const byKind = { '@daily': 'Tägliche Konten', '@saving': 'Sparkonten' }
const kindKey = (a) => (a.kind === 'Sparkonto' ? '@saving' : '@daily')
const quick = (act, title, symbol) =>
  '<button type="button" class="gear" data-act="' +
  act +
  '" aria-label="' +
  title +
  '" title="' +
  title +
  '">' +
  icon(symbol) +
  '</button>'
function overview() {
  const groups = Object.entries(byKind)
    .map(([id, title]) => {
      const list = s.accounts.filter((a) => kindKey(a) === id)
      if (!list.length) return ''
      const line = (key, name, balance, symbol) =>
        btn(
          'ledger-' + key,
          '<span class="badge">' +
            icon(symbol) +
            '</span><span>' +
            esc(name) +
            '</span><b class="' +
            (balance >= 0 ? 'green' : 'negative') +
            '">' +
            fmt(balance) +
            '</b>',
          'row',
        )
      return (
        '<details class="accounts" open><summary>' +
        title +
        icon('down') +
        '</summary><section>' +
        line(
          id,
          'Alle Buchungen',
          list.reduce((v, a) => v + a.balance, 0),
          'list',
        ) +
        list.map((a) => line(a.id, a.name, a.balance, 'Konten')).join('') +
        '</section></details>'
      )
    })
    .join('')
  return (
    summary() +
    '<div class="homeGrid"><div>' +
    groups +
    '<section class="totals">' +
    btn('goto-Buchungen', 'Gesamtsumme<b>' + fmt(s.balance) + '</b>' + icon('right'), 'row') +
    '</section>' +
    '<div class="manageBar">' +
    btn('goto-Konten', 'Konten verwalten', 'link') +
    (bankReady && links.length ? btn('connect', icon('plus') + 'Konto hinzufügen', 'link') : '') +
    '</div></div>' +
    '<div>' +
    panel('Letzte Buchungen', 'Buchungen', rows(s.rows.slice(0, 5))) +
    panel(
      'Anstehende Zahlungen',
      'Kalender',
      rows(active.filter((c) => c.next && c.amount < 0).slice(0, 5), true),
    ) +
    '</div></div>'
  )
}
function statistic() {
  const start = month(today, monthOffset, 1),
    end = day(month(start, 1), -1)
  const groups = monthlyGroups(s.rows, active, start, end)
  const income = sum(groups[0]),
    spent = -sum(groups[1]) - sum(groups[2])
  const max = Math.max(income, spent, 1)
  const bar = (title, v, cl) =>
    '<div class="bar ' +
    cl +
    '"><i style="width:' +
    (hidden ? 100 : (v / max) * 100) +
    '%"></i>' +
    title +
    '<b>' +
    fmt(Math.abs(v)) +
    '</b></div>'
  const names = ['Einnahmen', 'Verträge', 'Sonstige Ausgaben', 'Umbuchungen']
  const choice =
    btn('older', '‹') +
    '<b>' +
    date(start, { month: 'long', year: 'numeric' }) +
    '</b><button data-act="newer" ' +
    (monthOffset === 0 ? 'disabled' : '') +
    '>›</button>'
  return (
    (monthOffset === 0 ? summary(true) : '') +
    '<section><div class="flex calendarNav">' +
    choice +
    '</div>' +
    bar('Einnahmen', income, 'green') +
    bar('Ausgaben', spent, 'negative') +
    '<div class="flex net">Monatssaldo<strong>' +
    fmt(income - spent) +
    '</strong></div></section><h2 class="subhead">Im Detail</h2><section>' +
    groups
      .map((list, i) =>
        btn(
          'detail-' + i,
          names[i] +
            '<b>' +
            (i === 3 ? list.length + ' ausgeschlossen' : fmt(sum(list))) +
            '</b>' +
            icon('right'),
          'row',
        ),
      )
      .join('') +
    '</section>' +
    (detail !== ''
      ? '<section><h2>' + names[detail] + '</h2>' + rows(groups[detail]) + '</section>'
      : '') +
    '<p>Der Monatssaldo umfasst nur gebuchte Umsätze ohne interne Umbuchungen.</p>'
  )
}
function contractLine(c) {
  const index = [...active, ...suggestions].indexOf(c)
  const status = c.end
    ? '<small class="endDate">' +
      (c.end < today ? 'Beendet am ' : 'Gekündigt zum ') +
      date(c.end, { dateStyle: 'medium' }) +
      '</small>'
    : ''
  return btn(
    'plan-' + index,
    shopLine(c) +
      '<small>' +
      esc(category(c, s)) +
      (c.uncertain ? ' · Vorschlag' : c.next ? ' · ' + date(c.next) : '') +
      (c.variable ? ' · variabel' : '') +
      '</small>' +
      status +
      (c.next && c.increase
        ? '<small class="increase">↗ Um ' +
          fmt(c.increase) +
          ' erhöht' +
          (c.foreign ? ' · Fremdwährung' : '') +
          '</small>'
        : '') +
      '</span><b class="' +
      (c.amount > 0 ? 'green' : '') +
      '">' +
      fmt(c.amount) +
      '</b>',
    'row contract',
  )
}
const contractFilters = {
  all: 'Alle Verträge',
  confirmed: 'Bestätigt',
  auto: 'Automatisch erkannt',
  increase: 'Preiserhöhungen',
  cancelled: 'Gekündigt',
}
function contractPanel() {
  suggestions = irregular(s, today, active)
  const pending = [...active.filter((c) => !c.manual), ...suggestions]
  if (page === 'Prüfen')
    return (
      '<section><h2>Erkannte Verträge</h2><p>Tippe auf eine Zahlung zum Bestätigen, Ändern oder Ablehnen. Vorschläge zählen erst nach Bestätigung.</p>' +
      (pending.map(contractLine).join('') || '<p>Alle Verträge geprüft.</p>') +
      '</section>'
    )
  if (page === 'Kalender') {
    const days = forecast(s, today, 90, 'fixed').points.filter((p) => p.events.length)
    return (
      '<section><h2>Nächste 90 Tage</h2>' +
      (days
        .map(
          (p) =>
            '<h3>' +
            date(p.date, { weekday: 'long', day: 'numeric', month: 'long' }) +
            '</h3>' +
            rows(p.events, true),
        )
        .join('') || '<p>Keine Termine.</p>') +
      '</section>'
    )
  }
  const costs = active
    .filter((c) => c.next && c.amount < 0)
    .reduce((v, c) => v - c.amount / c.interval, 0)
  const review = pending.length
    ? '<section class="checkPlans"><h2>' +
      pending.length +
      ' ' +
      (pending.length === 1 ? 'Vertrag' : 'Verträge') +
      ' zu prüfen</h2><p>' +
      pending
        .slice(0, 3)
        .map((c) => esc(c.name))
        .join(' · ') +
      '</p>' +
      btn('goto-Prüfen', 'Verträge prüfen', 'primary') +
      '</section>'
    : ''
  const shown = active.filter(
    (c) =>
      contractFilter === 'all' ||
      (contractFilter === 'cancelled'
        ? c.end
        : contractFilter === 'confirmed'
          ? c.manual
          : contractFilter === 'increase'
            ? c.next && c.increase
            : !c.manual),
  )
  const items = shown.filter((c) => c.next)
  const archived = shown.filter((c) => !c.next).sort((a, b) => b.end.localeCompare(a.end))
  const archive = archived.length
    ? '<h2 class="subhead">Keine weiteren Zahlungen</h2><section>' +
      archived.map(contractLine).join('') +
      '</section>'
    : ''
  const groups = [-1, 1]
    .map((sign) => {
      const list = items.filter((c) => Math.sign(c.amount) === sign)
      if (!list.length) return ''
      const group = (title, part) =>
        '<div class="flex groupTitle"><b>' +
        title +
        ' (' +
        part.length +
        ')</b>' +
        (contractOrder === 'interval' ? '<b>' + fmt(Math.abs(sum(part))) + '</b>' : '') +
        '</div><section>' +
        part.map(contractLine).join('') +
        '</section>'
      if (contractOrder !== 'date')
        list.sort((a, b) =>
          contractOrder === 'name'
            ? a.name.localeCompare(b.name, 'de')
            : Math.abs(b.amount) - Math.abs(a.amount),
        )
      return (
        '<h2 class="subhead">' +
        (sign === 1 ? 'Einnahmen' : 'Ausgaben') +
        '</h2>' +
        (contractOrder === 'interval'
          ? Object.entries(periods)
              .map(([n, t]) => {
                const part = list.filter((c) => c.interval === +n)
                return part.length ? group(t, part) : ''
              })
              .join('')
          : group('Verträge', list))
      )
    })
    .join('')
  return (
    review +
    '<section>' +
    btn(
      'goto-Analysen',
      'Ausgaben für Verträge<b>Ø ' + fmt(Math.round(costs)) + ' / Monat</b>' + icon('right'),
      'row',
    ) +
    '</section>' +
    '<div class="flex search sort">' +
    pick(
      'contractOrder',
      { interval: 'Nach Turnus', date: 'Nach Termin', name: 'Nach Name', amount: 'Nach Betrag' },
      contractOrder,
    ) +
    pick('contractFilter', contractFilters, contractFilter) +
    '</div>' +
    (groups + archive || '<section>Keine passenden Verträge.</section>')
  )
}
function contractCategory(cat) {
  const items = categoryOptions()
  delete items.Umbuchung
  return (
    '<label>Vertragskategorie' +
    pick('planCat', { '': 'Automatisch', ...items }, cat || '') +
    '</label>'
  )
}
function endField(plan) {
  return (
    field(
      'Vertragsende (optional)',
      'end',
      plan.end || '',
      'type="date" min="1900-01-01" max="9998-12-31"',
    ) +
    '<small>Letzter Vertragstag einschließlich. Auch ein vergangenes Datum ist möglich. Ohne Datum läuft der Vertrag weiter.</small>' +
    (plan.end ? btn('clearEnd', 'Kündigung zurücknehmen', 'link') : '')
  )
}
function manualForm(c) {
  if (!s.accounts.length) return notice('Bitte zuerst unter Konten eine Bank verbinden.')
  const plan = c ? s.plans[c.id] : {},
    source = plan.source
  modal(
    c ? 'Vertrag bearbeiten' : 'Vertrag hinzufügen',
    field('Zahlungspartner', 'partner', source?.name || '', 'required maxlength="120"') +
      field('Anzeigename (optional)', 'title', plan.title || '', 'maxlength="120"') +
      '<label>Konto' +
      pick('account', options(s.accounts), source?.account) +
      '</label>' +
      '<label>Zahlungsrichtung' +
      pick('direction', { out: 'Ausgabe', in: 'Einnahme' }, source?.amount > 0 ? 'in' : 'out') +
      '</label>' +
      field(
        'Betrag in €',
        'planned',
        source ? (plan.amount / 100).toFixed(2).replace('.', ',') : '',
        'required inputmode="decimal"',
      ) +
      field(
        'Erster Zahlungstermin',
        'start',
        plan.start || day(today, 1),
        'required type="date" min="1900-01-01" max="9998-12-31"',
      ) +
      '<label>Intervall' +
      pick('interval', periods, c?.interval || 1) +
      '</label>' +
      contractCategory(plan.cat) +
      endField(plan) +
      '<p>Buchungen mit gleichem Partner, Konto und gleicher Richtung zählen zu dieser Serie. Der Kontostand bleibt unverändert.</p>' +
      (c ? btn('removePlan', 'Vertrag löschen', 'danger') : ''),
    (f) => {
      const amount = cents(f.planned)
      if (amount <= 0) throw Error('Bitte einen positiven Betrag angeben.')
      const record = {
        name: f.partner,
        account: f.account,
        amount: f.direction === 'in' ? amount : -amount,
        start: f.start,
        end: f.end,
        interval: +f.interval,
        cat: f.planCat,
        title: f.title.trim(),
      }
      const existing = active.find((item) => item.id === cycleKey(record) && item.id !== c?.id)
      if (existing)
        throw Error('Für diesen Partner gibt es bereits einen Vertrag. Öffne ihn unter Verträge.')
      setContract(s, c?.id, record)
      save('Vertrag gespeichert')
    },
  )
  if (c)
    $('[data-act="removePlan"]').onclick = () =>
      modal(
        'Vertrag löschen?',
        '<p>Die Planung entfällt. Alle bisherigen Buchungen bleiben erhalten.</p>',
        () => {
          delete s.plans[c.id]
          if (c.rows.length) s.cycles[c.id] = 0
          else delete s.cycles[c.id]
          save('Vertrag gelöscht')
        },
        'Löschen',
      )
}
function planForm(c) {
  const plan = s.plans[c.id] || {}
  if (plan.source) return manualForm(c)
  modal(
    c.uncertain ? 'Vertrag prüfen' : 'Vertrag bearbeiten',
    '<p>' +
      esc(c.rows[0].name) +
      ' · ' +
      esc(account(c.account).name) +
      ' · ' +
      c.rows.length +
      ' Buchungen</p>' +
      c.rows
        .slice(0, 4)
        .map(
          (r) =>
            '<div class="flex">' +
            date(r.date, { dateStyle: 'medium' }) +
            '<b>' +
            fmt(r.amount) +
            '</b></div>',
        )
        .join('') +
      field('Anzeigename', 'title', c.name, 'required maxlength="200"') +
      contractCategory(plan.cat) +
      '<label>Intervall' +
      pick('interval', periods, c.interval) +
      '</label>' +
      field(
        'Tag im Monat (leer = automatisch)',
        'dom',
        plan.dom || '',
        'type="number" min="1" max="31"',
      ) +
      field(
        'Planbetrag in € (leer = letzter Betrag)',
        'planned',
        plan.amount ? (plan.amount / 100).toFixed(2).replace('.', ',') : '',
        'inputmode="decimal"',
      ) +
      endField(plan) +
      '<p>Änderungen gelten für die Planung. Gebuchte Umsätze bleiben unverändert.</p>' +
      btn('rejectPlan', 'Kein Vertrag', 'danger') +
      btn('showRow', 'Letzte Buchung bearbeiten'),
    (f) => {
      const amount = f.planned ? Math.abs(cents(f.planned)) : 0
      if (f.planned && !amount)
        throw Error('Bitte einen Betrag größer als null angeben oder das Feld leeren.')
      if (!f.title.trim()) throw Error('Bitte einen Anzeigenamen angeben.')
      s.plans[c.id] = { amount, end: f.end, dom: +f.dom, title: f.title.trim(), cat: f.planCat }
      s.cycles[c.id] = +f.interval
      save('Vertrag gespeichert')
    },
    c.manual ? 'Speichern' : 'Speichern und bestätigen',
  )
  $('[data-act="rejectPlan"]').onclick = () => {
    s.cycles[c.id] = 0
    delete s.plans[c.id]
    save('Vertrag ausgeschlossen')
  }
  $('[data-act="showRow"]').onclick = () => edit(s.rows.indexOf(c.rows[0]))
}
let mode = 'real',
  calendarPage = 0
function projection() {
  const data = projected(s, scope)
  if (data === s) scope = ''
  const result = forecast(data, today, horizon, mode)
  const { points, days, spread } = result
  const { low, first } = coverage(data.balance, points)
  const label = first
    ? first.date
      ? 'Unter null ab ' + date(first.date)
      : 'Heute unter null'
    : 'Durchgehend gedeckt'
  const salary = points.find((p) => p.events.some((e) => e.salary))
  const scenarios = Object.entries({ fixed: 'Fixkosten', real: 'Realistisch', safe: 'Vorsichtig' })
    .map(
      ([v, name]) =>
        '<button type="button" aria-pressed="' +
        (v === mode) +
        '" data-act="mode-' +
        v +
        '">' +
        name +
        '</button>',
    )
    .join('')
  const explanation =
    mode === 'fixed'
      ? 'Nur regelmäßige Einnahmen und Ausgaben.'
      : (mode === 'safe'
          ? 'Geschätzte Ausgaben um ' + Math.round(spread * 100) + ' % erhöht. '
          : '') +
        'Die Schattierung zeigt die Spanne bei ±' +
        Math.round(spread * 100) +
        ' % Alltagskosten. Sie ist eine Orientierung, kein Konfidenzintervall. ' +
        days +
        ' Tage Datenbasis.'
  const start = calendarPage * 7,
    week = points.slice(start, start + 7)
  const calendar = week
    .map(
      (p) =>
        '<details class="dayrow" ' +
        (p.events.length ? 'open' : '') +
        '><summary><span>' +
        date(p.date, { weekday: 'short', day: 'numeric', month: 'short' }) +
        (p.events.some((e) => e.salary) ? ' · Gehalt' : '') +
        '</span><b>' +
        fmt(p.balance) +
        '</b></summary>' +
        dayItems(p) +
        '</details>',
    )
    .join('')
  const controls =
    '<div class="flex calendarNav"><button data-act="prevWeek" aria-label="Vorherige Woche" ' +
    (!start ? 'disabled' : '') +
    '>‹</button><b>' +
    date(week[0].date) +
    ' – ' +
    date(week.at(-1).date) +
    '</b><button data-act="nextWeek" aria-label="Nächste Woche" ' +
    (start + 7 >= horizon ? 'disabled' : '') +
    '>›</button></div>'
  return (
    '<section><div class="flex search">' +
    pick('scope', { '': 'Gesamtvermögen', ...options(s.accounts) }, scope) +
    pick('horizon', { 30: '30 Tage', 60: '60 Tage', 90: '90 Tage' }, horizon) +
    '</div><div class="scenarios">' +
    scenarios +
    '</div><div class="muted">Erwartet am ' +
    date(points.at(-1).date) +
    '</div><div class="amount">' +
    fmt(points.at(-1).balance) +
    '</div>' +
    '<div class="plotkey"><span>Ausgabe</span><span>Einnahme</span><span>Tiefster Stand</span>' +
    (salary ? '<span>Gehalt am ' + date(salary.date) + '</span>' : '') +
    '</div>' +
    chart(horizon, true, data, result) +
    '<div class="cover"><b>' +
    label +
    '</b><p>Tiefster Stand ' +
    fmt(low.balance) +
    ' · ' +
    (low.date ? date(low.date) : 'heute') +
    '</p></div>' +
    '<p>Startsaldo ' +
    fmt(data.balance) +
    ' · Alltag insgesamt ' +
    fmt(Math.abs(points.reduce((v, p) => v + p.variable, 0))) +
    '. ' +
    explanation +
    ' Interne Umbuchungen sind nicht eingeplant.</p></section>' +
    '<section><h2>Zahlungskalender</h2><p>Tippe auf einen Tag für die Einzelposten. Rechts steht der erwartete Tagesendsaldo.</p>' +
    controls +
    calendar +
    '</section>' +
    '<section><h2>Regelmäßige Buchungen</h2>' +
    rows(
      points.flatMap((p) => p.events),
      true,
    ) +
    '</section>' +
    (!scope ? reviewPanel() : '')
  )
}
function savedAccuracy() {
  const comparisons = accuracy(s, today)
  if (!comparisons.length)
    return '<p>Sobald eine gespeicherte Prognose für heute vorliegt, siehst du hier den Vergleich.</p>'
  return (
    '<h3>Gespeicherte Prognosen · Realistisch</h3><p>Aktueller Saldo ' +
    fmt(s.balance) +
    ' · Differenz gegenüber der damaligen Schätzung</p>' +
    comparisons
      .map(
        (a) =>
          '<div class="dayitem"><span>Vor ' +
          a.n +
          (a.n === 1 ? ' Tag' : ' Tagen') +
          ' · ' +
          fmt(a.estimate) +
          '</span><b>' +
          (hidden ? fmt(0) : signed(a.error)) +
          '</b></div>',
      )
      .join('')
  )
}
function filtered() {
  const selected = expenseSelection
    ? new Set(
        expenseGroups(s, today, [30, 90, 365][period]).find((g) => g.name === expenseSelection)
          ?.rows,
      )
    : null
  const matches = s.rows.filter(
    (r) =>
      (!reviewOnly || needsReview(r, s)) &&
      (!accountFilter ||
        r.account === accountFilter ||
        accountFilter === kindKey(account(r.account))) &&
      (selected
        ? selected.has(r)
        : !filter || category(r, s) === filter || parentOf(s, category(r, s)) === filter) &&
      (shopTitle(r) + ' ' + r.name + ' ' + (r.note || ''))
        .toLowerCase()
        .includes(query.toLowerCase()),
  )
  const summary = reviewOnly
    ? '<div class="expenseFilter"><span>Zu prüfen · ' +
      matches.length +
      '</span>' +
      btn('clearFilters', 'Filter zurücksetzen', 'link') +
      '</div>'
    : selected
      ? '<div class="expenseFilter"><span>' +
        esc(expenseSelection) +
        ' · ' +
        periodsShown[period] +
        ' · ' +
        fmt(Math.abs(sum(matches))) +
        '</span>' +
        btn('clearFilters', 'Filter zurücksetzen', 'link') +
        '</div>'
      : ''
  return summary + rows(matches)
}
let syncing = false
function syncAction() {
  if (!bankReady) return ''
  if (!links.length) return page === 'Konten' ? '' : btn('connect', 'Bank verbinden', 'primary')
  return (
    '<button type="button" class="primary" data-act="sync" ' +
    (syncing ? 'disabled' : '') +
    '>' +
    icon('sync') +
    (syncing ? 'Synchronisiere …' : 'Synchronisieren') +
    '</button>'
  )
}
async function synchronize() {
  if (syncing || bankBusy || saving)
    return notice('Bitte warte, bis der laufende Vorgang beendet ist.')
  syncing = true
  const button = $('[data-act="sync"]')
  if (button) {
    button.disabled = true
    button.innerHTML = icon('sync') + 'Synchronisiere …'
  }
  try {
    const result = await loadBank('sync')
    if (result) {
      const { successful, total } = result
      notice(
        total === 0
          ? 'Keine aktiven Konten zum Synchronisieren.'
          : successful +
              ' von ' +
              total +
              (total === 1 ? ' Konto' : ' Konten') +
              ' erfolgreich synchronisiert' +
              (successful < total ? ' · Details unter Konten' : ''),
      )
    }
  } catch (e) {
    notice(e.message)
  } finally {
    syncing = false
    const current = $('[data-act="sync"]')
    if (current) {
      current.disabled = false
      current.innerHTML = icon('sync') + 'Synchronisieren'
    }
  }
}
function render(motion = '') {
  if (locked) return
  const previous = page
  today = localDay()
  prepare(s)
  page = pages.find((t) => t.toLowerCase() === decodeURI(location.hash.slice(1))) || pages[0]
  s.rows.sort((a, b) => b.date.localeCompare(a.date))
  active = contracts(s, today, { includeEnded: true, includeToday: true })
  if (previous !== page) motion = 'page'
  if (page !== 'Buchungen' && expenseSelection) clearFilters()
  $('main').dataset.motion = motion
  $('nav').classList.toggle('arriving', motion === 'page')
  const parent = page === 'Statistik' ? originTab : parents[page]
  const selected = parent || page
  $('nav').innerHTML = tabs
    .map((t) => btn('goto-' + t, icon(t) + t, selected === t ? 'selected' : ''))
    .join('')
  $('nav .selected')?.setAttribute('aria-current', 'page')
  $('aside').innerHTML =
    (demo ? btn('settings', 'Demo', 'demo') : '') +
    (page === 'Verträge'
      ? quick('goto-Kalender', 'Vertragskalender', 'calendar') +
        quick('order', 'Verträge filtern', 'sort')
      : '') +
    quick('settings', 'Einstellungen', 'profile')
  let body = ''
  if (page === 'Übersicht') {
    body = overview()
  } else if (page === 'Statistik') {
    body = statistic()
  } else if (page === 'Analysen') {
    body =
      btn('goto-Statistik', 'Statistik' + icon('right'), 'shortcut') +
      btn('goto-Prognose', 'Prognose' + icon('right'), 'shortcut') +
      '<div class="grid"><section><div class="flex"><div><div class="muted">Gesamtsaldo <button aria-label="Beträge ausblenden" data-act="eye">' +
      icon('eye') +
      '</button></div><div class="amount">' +
      fmt(s.balance) +
      '</div></div>' +
      pick('span', { 30: '30 Tage', 60: '60 Tage', 90: '90 Tage' }, span) +
      '</div><div class="keys">Verlauf <span></span> Prognose</div>' +
      chart(span) +
      stats(span) +
      '</section>' +
      donut() +
      '</div><section class="review"><div class="flex"><h2>Wie gut passt die Prognose?</h2>' +
      btn('review', '30 Tage prüfen ' + icon('right'), 'link') +
      '</div></section>'
  } else if (page === pages[1]) {
    body =
      (expenseSelection ? '' : transferPanel()) +
      '<section><div class="flex search">' +
      btn('categories', 'Kategorien verwalten') +
      '<input id="query" placeholder="Buchungen suchen …" value="' +
      esc(query) +
      '">' +
      pick(
        'accountFilter',
        { '': 'Alle Konten', ...byKind, ...options(s.accounts) },
        accountFilter,
      ) +
      pick(
        'filter',
        {
          '': 'Alle Kategorien',
          ...categoryOptions(),
          ...(expenseSelection === 'Weitere' ? { Weitere: 'Weitere' } : {}),
        },
        filter,
      ) +
      '</div><div id="results">' +
      filtered() +
      '</div></section>'
  } else if (['Verträge', 'Kalender', 'Prüfen'].includes(page)) {
    body = contractPanel()
  } else if (page === pages[4]) body = accountsPage() + devicePanel()
  else body = projection()
  $('main').innerHTML =
    '<div class="head flex"><div>' +
    (parent ? quick('goto-' + parent, 'Zurück zu ' + parent, 'back') : '') +
    '<h1>' +
    page +
    '</h1><div class="muted">' +
    date(today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) +
    '</div></div><div class="actions">' +
    (page === 'Verträge'
      ? btn('newPlan', icon('plus') + 'Vertrag hinzufügen', 'primary')
      : syncAction()) +
    '</div></div>' +
    body
  const g = $('.graph')
  if (g) bindChart(g)
}
function modal(title, html, submit, label = 'Speichern') {
  dialog.innerHTML =
    '<form><div class="flex"><h2>' +
    title +
    '</h2>' +
    quick('close', 'Schließen', 'close') +
    '</div>' +
    html +
    '<div role="alert"></div>' +
    (submit ? '<button class="primary">' + label + '</button>' : '') +
    '</form>'
  dialog.scrollTop = 0
  if (!dialog.open) dialog.showModal()
  $('form').onsubmit = async (e) => {
    e.preventDefault()
    if (!submit) return
    try {
      await submit(Object.fromEntries(new FormData(e.target)))
    } catch (err) {
      $('[role=alert]').textContent = err.message
    }
  }
}
const field = (label, name, value = '', extra = 'required') =>
  '<label>' + label + '<input name="' + name + '" value="' + esc(value) + '" ' + extra + '></label>'
const kinds = { Girokonto: 'Girokonto', Sparkonto: 'Sparkonto' }
let accountFilter = '',
  links = [],
  bankBusy = false
const account = (id) => s.accounts.find((a) => a.id === id)
const options = (list) => Object.fromEntries(list.map((a) => [a.id, a.name]))
function accountForm(a) {
  if (!a) return
  modal(
    'Konto bearbeiten',
    field('Kontoname', 'name', a.name) +
      '<label>Kontoart' +
      pick('kind', kinds, a.kind) +
      '</label>' +
      btn('remove-' + a.id, 'Konto entfernen', 'danger'),
    (f) => {
      if (!f.name.trim()) throw Error('Bitte Kontoname eintragen.')
      a.name = f.name.trim()
      a.kind = f.kind
      save('Konto gespeichert')
    },
  )
}
function reviewPanel() {
  const { count, open, comparison: c } = review(s, today)
  const unknown = open.sort((a, b) => a.amount - b.amount)
  const audit = c
    ? '<h3>Rückrechnung · 30 Tage</h3><p>Vor 30 Tagen hätte Piepen mit ' +
      fmt(c.estimate) +
      ' gerechnet. Tatsächlich sind es ' +
      fmt(s.balance) +
      '. Abweichung: ' +
      fmt(Math.abs(s.balance - c.estimate)) +
      ' ' +
      (s.balance === c.estimate ? '' : s.balance > c.estimate ? 'mehr' : 'weniger') +
      '.</p><p>' +
      (c.due
        ? c.hits +
          ' von ' +
          c.due +
          ' erwarteten regelmäßigen Zahlungen wurden beim gleichen Partner innerhalb von vier Tagen gebucht.'
        : 'Keine abschließend prüfbaren regelmäßigen Zahlungen.') +
      '</p><p>Rückrechnung mit heutigen Regeln, ' +
      c.days +
      ' Tagen Vorgeschichte und dem aus den Umsätzen rekonstruierten Startsaldo. Die letzten vier Tage bleiben beim Terminvergleich offen. Fehlende Umsätze können das Ergebnis verzerren.</p>'
    : '<p>Für den Prognosevergleich braucht Piepen mindestens 30 Tage Vorgeschichte vor dem Prüfzeitraum.</p>'
  return (
    '<section class="review"><div class="flex"><h2>Prognosevergleich</h2>' +
    btn('goto-Verträge', 'Verträge prüfen ' + icon('right'), 'link') +
    '</div><p>' +
    (count
      ? count -
        open.length +
        ' von ' +
        count +
        ' Ausgaben der letzten 30 Tage haben eine konkrete Kategorie.'
      : 'Keine Ausgaben in diesem Zeitraum.') +
    '</p>' +
    (unknown.length
      ? '<h3>Sonstiges · ' +
        fmt(-sum(open)) +
        '</h3><p>Wähle eine Buchung aus, um die Kategorie zu ändern. Die höchsten Beträge stehen oben.</p>' +
        rows(unknown)
      : '') +
    savedAccuracy() +
    audit +
    '</section>'
  )
}
function summary(expanded = false) {
  const v = available(s, today)
  const until = s.availableUntil === 'month' ? 'Monatsende' : 'Gehalt'
  const missing =
    'Kein Gehaltseingang erkannt. Wähle in den Einstellungen den Kalendermonat oder ordne eine Buchung der Kategorie Gehalt zu.'
  const totalIncome = v ? v.income + v.incoming : 0
  const remaining = !v
    ? 'Zeitraum wählen'
    : !v.days
      ? 'Gehalt ausstehend'
      : v.days + ' ' + (v.days === 1 ? 'Tag' : 'Tage') + ' bis ' + until
  const content =
    '<span class="flex"><b>Statistik</b><span>' +
    remaining +
    icon('right') +
    '</span></span>' +
    '<span class="freeValue"><strong>' +
    (v ? fmt(v.free) : '–') +
    '</strong> Verfügbare Einnahmen</span>' +
    (v
      ? '<span class="meter' +
        (!hidden && v.free < 0 ? ' deficit' : '') +
        '"><i style="width:' +
        (hidden || !totalIncome ? 0 : Math.max(0, (v.free / totalIncome) * 100)) +
        '%"></i></span>'
      : '<small>' + missing + '</small>')
  if (!expanded) return btn('goto-Statistik', content, 'summaryCard')
  const line = (label, amount) =>
    '<div class="flex periodLine"><span>' + label + '</span><b>' + fmt(amount || 0) + '</b></div>'
  return (
    '<section><h2>Verfügbare Einnahmen</h2>' +
    (v
      ? '<p>' +
        date(v.start) +
        ' – ' +
        date(v.days ? day(v.date, -1) : today) +
        (until === 'Gehalt'
          ? v.days
            ? ' · bis zum erwarteten Gehalt'
            : ' · Gehalt ausstehend'
          : '') +
        '</p>' +
        line('Gebuchte Einnahmen', v.income) +
        line('Gebuchte Ausgaben', -v.spent) +
        line('Erwartete Einnahmen', v.incoming) +
        line('Erwartete Abbuchungen', -v.fixed) +
        (v.expected.length
          ? '<details class="expected"><summary>Erwartete Zahlungen (' +
            v.expected.length +
            ')</summary>' +
            v.expected.map((r) => line(esc(r.name) + ' · ' + date(r.date), r.amount)).join('') +
            '</details>'
          : '') +
        line('Alltag (geschätzt)', -v.variable) +
        '<div class="flex net">Verfügbar<strong>' +
        fmt(v.free) +
        '</strong></div>'
      : '<p>' + missing + '</p>') +
    btn('settings', 'Zeitraum ändern', 'link') +
    '</section>'
  )
}
function sortAccounts() {
  const groups = Object.entries(byKind)
    .map(([id, title]) => ({ title, list: s.accounts.filter((a) => kindKey(a) === id) }))
    .filter((g) => g.list.length)
  const content = groups
    .map(({ title, list }) => {
      const positions = list.map((_, i) => '<option>' + (i + 1) + '</option>').join('')
      return (
        '<h3>' +
        title +
        '</h3><div class="orderGroup">' +
        list
          .map(
            (a) =>
              '<div class="orderRow"><select aria-label="Position für ' +
              esc(a.name) +
              '" ' +
              (list.length === 1 ? 'disabled' : '') +
              '>' +
              positions +
              '</select>' +
              '<span>' +
              esc(a.name) +
              '</span>' +
              (list.length === 1
                ? ''
                : '<div class="grip" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></div>') +
              '</div>',
          )
          .join('') +
        '</div>'
      )
    })
    .join('')
  modal(
    'Konten sortieren',
    '<p>Am Griff ziehen oder links die Position auswählen.</p><div id="accountOrder">' +
      content +
      '</div>',
    () => {
      s.accounts = groups.flatMap((g) => g.list)
      save('Reihenfolge gespeichert')
    },
  )
  const box = $('#accountOrder')
  box.querySelectorAll('.orderGroup').forEach((group, g) => {
    const list = groups[g].list
    const renumber = () =>
      group.querySelectorAll('select').forEach((select, i) => (select.selectedIndex = i))
    function move(from, to) {
      if (from === to) return
      const row = group.children[from]
      group.insertBefore(row, group.children[to + (from < to ? 1 : 0)] || null)
      list.splice(to, 0, ...list.splice(from, 1))
      renumber()
    }
    renumber()
    group.onchange = (e) => {
      move([...group.children].indexOf(e.target.parentElement), e.target.selectedIndex)
      e.target.focus({ preventScroll: true })
      e.target.scrollIntoView({ block: 'nearest' })
    }
    group.onpointerdown = (e) => {
      const handle = e.target.closest('.grip')
      if (!handle || !e.isPrimary || e.button !== 0 || box.classList.contains('sorting')) return
      e.preventDefault()
      const row = handle.parentElement,
        rows = [...group.children],
        from = rows.indexOf(row)
      const height = row.getBoundingClientRect().height,
        start = e.clientY + box.scrollTop
      let y = e.clientY,
        to = from,
        frame
      handle.setPointerCapture(e.pointerId)
      row.classList.add('lifted')
      box.classList.add('sorting')
      function preview() {
        const offset = Math.max(
          -from * height,
          Math.min((rows.length - 1 - from) * height, y + box.scrollTop - start),
        )
        to = from + Math.round(offset / height)
        rows.forEach((item, i) => {
          const shift = i > from && i <= to ? -height : i < from && i >= to ? height : 0
          item.style.transform = 'translateY(' + (item === row ? offset : shift) + 'px)'
        })
        row.querySelector('select').selectedIndex = to
      }
      function scroll() {
        const rect = box.getBoundingClientRect()
        const speed = Math.max(
          -12,
          Math.min(12, Math.min(0, y - rect.top - 40) + Math.max(0, y - rect.bottom + 40)),
        )
        const before = box.scrollTop
        if (speed) box.scrollTop += speed
        if (box.scrollTop !== before) {
          preview()
          frame = requestAnimationFrame(scroll)
        }
      }
      handle.onpointermove = (event) => {
        if (event.pointerId !== e.pointerId) return
        y = event.clientY
        preview()
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(scroll)
      }
      function finish(event) {
        if (event.pointerId !== e.pointerId) return
        cancelAnimationFrame(frame)
        handle.onpointermove =
          handle.onpointerup =
          handle.onpointercancel =
          handle.onlostpointercapture =
            null
        if (event.type === 'pointerup') {
          y = event.clientY
          preview()
          move(from, to)
        }
        box.classList.remove('sorting')
        row.classList.remove('lifted')
        rows.forEach((item) => (item.style.transform = ''))
        renumber()
      }
      handle.onpointerup = handle.onpointercancel = handle.onlostpointercapture = finish
    }
  })
}
function excludedAccount(a) {
  return s.excludedBankIds?.includes(a.id)
}
function accountsPage() {
  const removed = links.flatMap((l) => l.accounts || []).filter(excludedAccount)
  return (
    '<section><div class="flex"><h2>Konten</h2>' +
    (s.accounts.length > 1 ? btn('sortAccounts', 'Sortieren', 'link') : '') +
    '</div>' +
    s.accounts
      .map((a) =>
        btn(
          'account-' + a.id,
          '<span>' +
            esc(a.name) +
            '<small>' +
            esc(a.kind) +
            ' · ' +
            (a.bank
              ? 'Bankabruf ' +
                new Date(a.updated).toLocaleString('de-DE') +
                (['ITBD', 'CLBD'].includes(a.balanceType) ? '' : ' · Ersatzsaldo')
              : demo
                ? 'Demo'
                : 'Lokaler Bestand') +
            '</small></span><b>' +
            fmt(a.balance) +
            '</b>' +
            icon('right'),
          'row acct',
        ),
      )
      .join('') +
    '<div class="flex"><h2>Gesamtsaldo</h2><strong>' +
    fmt(s.balance) +
    '</strong></div></section>' +
    (removed.length
      ? '<section><h2>Vom Abruf ausgeschlossen</h2>' +
        removed
          .map((a) =>
            btn(
              'restoreAccount-' + a.id,
              '<span>' + esc(a.name) + '</span><b>Aktivieren</b>',
              'row acct',
            ),
          )
          .join('') +
        '</section>'
      : '') +
    '<section><h2>Enable Banking</h2><p>Automatischer Abruf alle acht Stunden bei laufendem Server. Nur Lesezugriff auf freigegebene Euro-Konten. </p>' +
    links
      .map(
        (l) =>
          '<div class="flex search"><p>' +
          esc(l.name) +
          ' · Freigabe bis ' +
          date(l.until.slice(0, 10), { dateStyle: 'medium' }) +
          (l.skipped ? ' · ' + l.skipped + ' Konten übersprungen' : '') +
          '<br>' +
          esc(l.error || '') +
          '</p>' +
          btn('disconnect-' + l.id, 'Trennen', 'danger') +
          '</div>',
      )
      .join('') +
    '<div class="actions bank">' +
    (bankReady
      ? btn('connect', 'Bank verbinden', 'primary')
      : '<p>Bankzugang nicht eingerichtet. Siehe README.md.</p>') +
    '</div></section>'
  )
}
function categoryHint(r) {
  const info = categoryInfo(r, s)
  if (info.shop) return 'Händler erkannt · ' + esc(info.match)
  if (info.mcc) return 'Händlercode der Bank · ' + esc(info.match)
  if (info.model) return 'Lokales Modell · Modellwert ' + Math.round(100 * info.score) + ' %'
  if (info.suggestion)
    return 'Modellvorschlag · ' + esc(info.suggestion) + ' (' + Math.round(100 * info.score) + ' %)'
  if (info.manual) return 'Manuell zugeordnet'
  if (info.transfer) return 'Als Umbuchung markiert'
  if (info.learned) return 'Aus deiner Korrektur für diesen Zahlungspartner gelernt'
  if (!info.match) return 'Keine passende Regel gefunden'
  const term =
    info.term && info.term.toLowerCase() !== info.match.toLowerCase() ? ' → ' + esc(info.term) : ''
  return 'Erkannt an „' + esc(info.match) + '“' + term
}
function edit(i) {
  const r = s.rows[i]
  if (!r) return
  const k = cycleKey(r),
    c = active.find((c) => c.id === k)
  const info = categoryInfo(r, s)
  const options = categoryOptions()
  const assigned = options[info.cat] || labelText(info.cat)
  const automatic = r.cat ? category({ ...r, cat: '' }, s) : info.cat
  const proposal = info.suggestion || info.cat
  const confirm =
    !r.cat &&
    !r.transfer &&
    s.mlEnabled !== false &&
    !['Sonstiges', 'Einnahmen', 'Gehalt', 'Erstattungen'].includes(proposal)
  const title = shopTitle(r)
  const brand = r.amount < 0 && !r.transfer && findShop(r, s)?.brand
  const header =
    '<div class="txSummary">' +
    shopBadge(title, brand) +
    '<div><strong>' +
    esc(title) +
    '</strong><small>' +
    date(r.date, { day: 'numeric', month: 'short', year: 'numeric' }) +
    ' · ' +
    esc(account(r.account).name) +
    '</small></div>' +
    '<b class="' +
    (r.amount > 0 ? 'green' : '') +
    '">' +
    (hidden ? fmt(r.amount) : signed(r.amount)) +
    '</b></div>'
  const details =
    '<details class="txBank"><summary>' +
    icon('list') +
    'Bankdaten & Verwendungszweck' +
    icon('down') +
    '</summary>' +
    '<dl><dt>Originalname</dt><dd>' +
    esc(r.name) +
    '</dd>' +
    (r.note ? '<dt>Verwendungszweck</dt><dd>' + esc(r.note) + '</dd>' : '') +
    (r.mcc ? '<dt>Händlercode (MCC)</dt><dd>' + esc(r.mcc) + '</dd>' : '') +
    '</dl></details>'
  const categoryPanel =
    '<div class="txCategory"><label for="cat"><span>Zugeordnete Kategorie</span>' +
    '<strong id="txAssigned">' +
    esc(assigned) +
    '</strong>' +
    icon('down') +
    pick('cat', { '': labelText(automatic) + ' (automatisch)', ...options }, r.cat || '') +
    '</label>' +
    '<div class="txHint"><small id="txSource" aria-live="polite">' +
    categoryHint(r) +
    '</small>' +
    (confirm
      ? btn(
          'acceptCategory',
          info.suggestion ? 'Vorschlag übernehmen' : 'Bestätigen',
          'acceptCategory',
        )
      : '') +
    '</div></div>'
  const toggle = (name, on, text) =>
    '<label class="check txToggle">' +
    text +
    '<input type="checkbox" name="' +
    name +
    '" ' +
    (on ? 'checked' : '') +
    '></label>'
  const contract = s.plans[k]?.source
    ? btn('plan-' + active.indexOf(c), icon('Verträge') + 'Vertrag bearbeiten')
    : '<label class="txContract"><span>' +
      icon('Verträge') +
      'Vertrag</span>' +
      pick(
        'cycle',
        {
          '': 'Automatisch' + (c && !c.manual ? ' · ' + periods[c.interval] : ''),
          0: 'Kein Vertrag',
          ...periods,
        },
        s.cycles[k] ?? '',
      ) +
      '</label>'
  modal(
    'Buchung bearbeiten',
    header +
      details +
      categoryPanel +
      '<div class="txOptions">' +
      toggle('remember', !r.noTraining, 'Für diesen Zahlungspartner lernen') +
      toggle('noTransfer', r.noTransfer, 'Automatische Umbuchung ausschließen') +
      contract +
      '</div>',
    (f) => {
      const item = { ...r }
      item.cat = f.cat
      item.noTransfer = f.cat !== 'Umbuchung' && (!!f.noTransfer || !!(r.transfer && f.cat))
      if (f.cat !== (r.cat || '')) {
        item.noTraining = !f.remember
        delete item.ml
        if (f.remember) learn(s, item, f.cat)
        if (demo && f.remember) {
          s.mlStats ??= {}
          s.mlStats.pending = (s.mlStats.pending || 0) + 1
        }
      }
      const id = cycleKey(item)
      if (f.cycle !== undefined && !s.plans[id]?.source) {
        if (f.cycle === '' || f.cycle === '0') delete s.plans[id]
        if (f.cycle === '') delete s.cycles[id]
        else s.cycles[id] = +f.cycle
      }
      s.rows[i] = item
      save('Buchung gespeichert')
    },
  )
  $('#cat').onchange = ({ target }) => {
    const changed = target.value !== (r.cat || '')
    $('#txAssigned').textContent =
      options[target.value || automatic] || labelText(target.value || automatic)
    $('#txSource').innerHTML = changed
      ? target.value
        ? 'Manuell ausgewählt'
        : 'Automatische Zuordnung'
      : categoryHint(r)
    if (confirm) $('[data-act=acceptCategory]').hidden = changed
  }
  if (confirm)
    $('[data-act=acceptCategory]').onclick = () => {
      $('#cat').value = proposal
      dialog.querySelector('form').requestSubmit()
    }
}
let historyRange = '1y'
function bankSettings() {
  const linked = links.flatMap((link) => link.accounts || []).filter((a) => !excludedAccount(a))
  const names = Object.fromEntries(
    linked.map((a) => [a.id, (!demo && account(a.id)?.name) || a.name]),
  )
  const select = pick('historyRange', historyRanges, historyRange)
  const info =
    'Die Bank bestimmt, wie weit die Umsätze zurückreichen. Ein kürzerer Zeitraum löscht keine Buchungen.'
  const reload = linked.length
    ? '<label>Konto zum Nachladen' +
      pick('historyAccount', names, linked[0].id) +
      '</label>' +
      '<p id="oldest"></p><p>Einmaliger Abruf für dieses Konto mit dem oben gewählten Zeitraum. Der gespeicherte Standard bleibt dabei unverändert.</p>' +
      btn('backfill', 'Historische Buchungen nachladen') +
      '<p id="historyResult" aria-live="polite"></p>'
    : '<p>' +
      (bankReady
        ? 'Verbinde zuerst eine Bank unter Konten.'
        : 'Für das Nachladen muss Enable Banking auf dem Server eingerichtet sein.') +
      '</p>'
  modal(
    'Bankanbindung',
    backToSettings() +
      '<label>Abrufzeitraum' +
      select +
      '</label><p>' +
      info +
      '</p>' +
      (managed
        ? btn('saveRange', 'Als Standard speichern', 'primary') +
          '<p id="rangeInfo" aria-live="polite">Erstabruf neuer Konten · ' +
          historyRanges[historyRange] +
          '</p>'
        : '<p>Speichern ist nur im Serverbetrieb verfügbar.</p>') +
      '<hr>' +
      reload +
      btn('goto-konten', 'Zu den Konten', 'link'),
  )
  const form = $('dialog form')
  const range = form.elements.historyRange
  const accountSelect = form.elements.historyAccount
  const hint = form.querySelector('#historyResult')
  const error = form.querySelector('[role=alert]')
  async function run(work) {
    if (bankBusy || saving) {
      error.textContent = 'Ein Abruf läuft bereits. Bitte erneut versuchen.'
      return
    }
    error.textContent = ''
    const controls = form.querySelectorAll('button:not([data-act=close]),select')
    controls.forEach((el) => (el.disabled = true))
    try {
      await work()
    } catch (e) {
      if (hint) hint.textContent = ''
      error.textContent = e.message
    } finally {
      controls.forEach((el) => (el.disabled = false))
    }
  }
  if (managed)
    form.querySelector('[data-act=saveRange]').onclick = () =>
      run(async () => {
        await api('history-range', { range: range.value })
        if (!token) return
        historyRange = range.value
        form.querySelector('#rangeInfo').textContent =
          'Gespeichert · Erstabruf neuer Konten · ' + historyRanges[historyRange]
      })
  if (!accountSelect) return
  function showEarliest() {
    const oldest = demo ? null : s.rows.findLast((r) => r.account === accountSelect.value)
    form.querySelector('#oldest').textContent = oldest
      ? 'Älteste gespeicherte Buchung · ' + date(oldest.date, { dateStyle: 'medium' })
      : 'Noch keine Buchungen gespeichert.'
    hint.textContent = ''
  }
  showEarliest()
  accountSelect.onchange = showEarliest
  range.onchange = () => {
    hint.textContent = ''
  }
  form.querySelector('[data-act=backfill]').onclick = () =>
    run(async () => {
      hint.textContent = 'Historische Buchungen werden abgerufen …'
      const result = await loadBank('backfill', { id: accountSelect.value, range: range.value })
      if (!result || !token) return
      showEarliest()
      hint.textContent =
        result.added === 0
          ? 'Keine neuen Buchungen geliefert.'
          : result.added === 1
            ? 'Eine neue Buchung übernommen.'
            : result.added + ' neue Buchungen übernommen.'
    })
}
function backToSettings() {
  return btn('settings', icon('back') + 'Einstellungen', 'link settingsBack')
}
let trainingStatus = 'idle',
  reviewOnly = false
function modelSettings(message = '') {
  const enabled = s.mlEnabled !== false
  const live = trainingStats(s),
    stats = s.mlStats || {},
    evaluation = stats.validation
  const count = s.rows.filter((r) => needsReview(r, s)).length
  const classified = s.rows.filter((r) => categoryInfo(r, s).model).length
  const metric = (label, value) =>
    '<div class="flex periodLine"><span>' + label + '</span><b>' + esc(value) + '</b></div>'
  const ready = live.categories >= 2 && live.merchants >= 6
  const status = !enabled
    ? 'Deaktiviert'
    : trainingStatus === 'running'
      ? 'Training läuft …'
      : trainingStatus === 'failed'
        ? 'Training fehlgeschlagen'
        : stats.ready
          ? 'Aktiv'
          : ready
            ? 'Bereit zum Trainieren'
            : 'Lernphase'
  const check = evaluation
    ? Math.round((100 * evaluation.hits) / evaluation.total) + ' %'
    : 'Noch keine Messung'
  const explanation = evaluation
    ? evaluation.hits +
      ' von ' +
      evaluation.total +
      ' Buchungen bei ' +
      evaluation.merchants +
      ' zurückgehaltenen Händlern richtig erkannt. Die Testhändler waren beim Training für diese Messung ausgeschlossen.'
    : 'Die Messung braucht Händler, die beim Testtraining nicht vorkommen.'
  const training = stats.trainedAt
    ? new Date(stats.trainedAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })
    : 'Noch nie'
  modal(
    'Intelligente Kategorisierung',
    backToSettings() +
      '<label class="check"><input type="checkbox" id="enableModel" ' +
      (enabled ? 'checked' : '') +
      '>Lokales Modell verwenden</label>' +
      '<div class="modelStats">' +
      metric('Status', status) +
      metric('Verfügbare Beispiele', live.count) +
      metric('Verschiedene Händler', live.merchants || 0) +
      metric('Kategorien', live.categories || 0) +
      metric('Trainingsbuchungen', stats.ready ? stats.count : 0) +
      metric('Vom Modell zugeordnet', classified) +
      metric('Letztes Training', training) +
      metric('Neue Korrekturen', stats.pending || 0) +
      '</div>' +
      (enabled
        ? '<div><h3>Trefferquote bei neuen Händlern</h3><strong>' +
          check +
          '</strong><p>' +
          explanation +
          '</p></div>' +
          (!ready
            ? '<p>Für den Start brauchst du mindestens sechs verschiedene Händler und zwei Kategorien. Öffne eine Buchung und bestätige oder ändere ihre Kategorie.</p>'
            : '') +
          '<p id="trainingMessage" aria-live="polite">' +
          esc(message) +
          '</p>' +
          (count
            ? btn(
                'reviewModel',
                count + (count === 1 ? ' Buchung prüfen' : ' Buchungen prüfen'),
                'primary',
              )
            : '<small>Keine offenen Buchungen zur Prüfung.</small>') +
          (!managed || !demo ? btn('trainModel', 'Jetzt trainieren') : '') +
          '<details><summary>Wie lernt Piepen?</summary><p>Bestätigte Kategorien und deine Händlerregeln liefern die Beispiele. Eigene Vorhersagen lernt das Modell erst nach Bestätigung. Ab einem Modellwert von ' +
          Math.round(modelThreshold * 100) +
          ' % übernimmt Piepen den Vorschlag. Der Wert ist keine garantierte Trefferquote.</p>' +
          '<p>Das Training läuft nach Bankimporten, nach ' +
          correctionLimit +
          ' Korrekturen und täglich ' +
          (managed ? 'auf deinem Server' : 'bei geöffneter App') +
          '. Piepen nutzt bis zu 4.000 Beispiele, höchstens acht pro Händler. Keine Daten gehen an externe KI-Dienste.</p></details>'
        : '<p>Deine Regeln und manuellen Kategorien bleiben erhalten.</p>'),
  )
  if ($('#trainingMessage') && !message) $('#trainingMessage').hidden = true
}
async function trainNow() {
  const button = $('[data-act=trainModel]'),
    hint = $('#trainingMessage')
  button.disabled = true
  hint.hidden = false
  hint.textContent = 'Training läuft …'
  try {
    if (managed && !demo) {
      const response = await loadBank('train', { version })
      if (!response) throw Error('Bitte warte, bis die Synchronisierung beendet ist.')
    } else {
      await new Promise((resolve) => setTimeout(resolve, 30))
      if (!button.isConnected || !dialog.open) return
      installClassifier(s, trainClassifier(s))
      if (!demo) localStorage.setItem(storage, JSON.stringify(s))
      render()
    }
    if (button.isConnected && dialog.open)
      modelSettings(
        s.mlStats?.ready ? 'Training abgeschlossen.' : 'Noch nicht genug bestätigte Beispiele.',
      )
  } catch (error) {
    hint.textContent = error.message
  } finally {
    button.disabled = false
  }
}
function settings() {
  const row = (action, symbol, title, hint = '') =>
    btn(
      action,
      icon(symbol) +
        '<span>' +
        title +
        (hint ? '<small>' + hint + '</small>' : '') +
        '</span>' +
        icon('right'),
      'prefRow',
    )
  const group = (title, content) =>
    '<div class="prefGroup"><h3>' + title + '</h3><div>' + content + '</div></div>'
  const picker = pick(
    'availableUntil',
    { salary: 'Bis zur Gehaltszahlung', month: 'Bis zum 1. des Monats' },
    s.availableUntil || 'salary',
  )
  const finance =
    '<label class="periodPref">Verfügbare Einnahmen' +
    picker +
    '</label>' +
    row('prefCategories', 'list', 'Kategorien verwalten') +
    row('manageShops', 'list', 'Händler verwalten', 'Namen, Schreibweisen und Kategorien') +
    row('modelPrefs', 'Analysen', 'Intelligente Kategorisierung', 'Training und Buchungen prüfen')
  const bank =
    row('goto-konten', 'Konten', 'Konten verwalten', 'Verbinden, sortieren und bearbeiten') +
    row('bankSettings', 'sync', 'Bankanbindung', 'Abrufzeitraum und historische Buchungen')
  const data =
    row(
      'devices',
      'shield',
      'Geräte & Sicherheit',
      managed ? 'Passkeys, Push und Backups' : 'Geräte verbinden',
    ) + (demo ? '' : row('export', 'download', 'Buchungen als CSV exportieren'))
  const session = managed
    ? btn('lock', icon('logout') + 'Abmelden', 'sessionAction')
    : demo
      ? ''
      : btn('reset', 'Lokale Daten löschen', 'sessionAction danger')
  modal(
    'Einstellungen',
    '<div class="prefs">' +
      group('Auswertung', finance) +
      group('Konten & Banken', bank) +
      group('Daten & Sicherheit', data) +
      '<div class="flex prefFooter"><small>' +
      (demo ? 'Demodaten' : managed ? 'Synchronisiert' : 'Lokal gespeichert') +
      '</small>' +
      session +
      '</div></div>',
  )
}
let hasPasskey = false,
  managed = false,
  token = false,
  version = -1,
  pushKey = '',
  bankReady = false,
  saving = false,
  locked = false
function devicePanel() {
  if (!managed)
    return '<section><h2>Geräte verbinden</h2><p>Lokaler Modus · Für Passkeys, Synchronisation und Benachrichtigungen den Server mit node init.mjs einrichten.</p></section>'
  return (
    '<section><h2>Geräte & Sicherheit</h2><p class="syncLine">SQLite · Synchronisiert · Version ' +
    version +
    '</p>' +
    '<div class="actions bank">' +
    btn('passkeys', 'Passkeys verwalten') +
    btn('backup', 'Backup herunterladen') +
    btn('lock', 'Abmelden') +
    btn('lockAll', 'Überall abmelden') +
    '</div>' +
    '<p>Benachrichtigungen bei höheren Vertragsabbuchungen und ungewöhnlichen Ausgaben. Auf dem iPhone die App zuerst über Safari zum Home-Bildschirm hinzufügen.</p>' +
    '<div class="actions bank">' +
    btn('push', 'Push aktivieren', 'primary') +
    btn('testpush', 'Push testen') +
    btn('unpush', 'Deaktivieren') +
    '</div>' +
    (saved && version === 0
      ? '<p>Auf diesem Gerät sind ältere lokale Daten vorhanden.</p>' +
        btn('migrate', 'Lokale Daten übernehmen')
      : '') +
    '</section>'
  )
}
async function api(path, body = {}) {
  const res = await fetch('/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.headers.get('content-type')?.includes('application/json'))
    throw Error('Server nicht erreichbar.')
  const data = await res.json()
  if (res.status === 401) showLogin()
  if (data.error) throw Object.assign(Error(data.error), { status: res.status })
  return data
}
async function loadBank(path = 'state', args = {}, quiet = false) {
  if (bankBusy || saving || !token) return
  bankBusy = true
  const form = dialog.open ? $('dialog form') : null
  try {
    const response = path === 'state' ? null : await api(path, args)
    const prior = version,
      result = await api('state', { version })
    if (!token || saving || prior !== version) return
    // An open form refers to the current rows. The next refresh applies the new state after it closes.
    if (dialog.open && (quiet || $('dialog form') !== form)) return response
    const changed =
      bankReady !== result.bank ||
      version !== result.version ||
      JSON.stringify(links) !== JSON.stringify(result.links)
    trainingStatus = result.training || 'idle'
    historyRange = result.historyRange || '1y'
    links = result.links
    bankReady = result.bank
    pushKey = result.publicKey
    if (changed) {
      if (result.state) {
        s = prepare(result.state)
        demo = false
      }
      version = result.version
    }
    if (changed || !quiet) render()
    if (result.busy) setTimeout(() => refreshBank(), 3500)
    return response
  } finally {
    bankBusy = false
  }
}
function showLogin() {
  page = undefined
  locked = true
  token = false
  historyRange = '1y'
  version = -1
  links = []
  s = example()
  demo = true
  active = []
  window.graph = []
  clearFilters()
  expenseList = []
  scope = ''
  dialog.close()
  dialog.innerHTML = ''
  $('nav').innerHTML = ''
  $('aside').innerHTML = ''
  $('main').innerHTML =
    '<section class="signin"><img width="80" src="' +
    $('header img').src +
    '" alt=""><h1>Willkommen zurück</h1><p>Öffne deine Finanzübersicht auf diesem Gerät.</p>' +
    (hasPasskey ? btn('signin', 'Mit Passkey anmelden', 'primary') : '') +
    btn('unlock', 'Mit Zugangscode anmelden', hasPasskey ? '' : 'primary') +
    '<p>Beim ersten Mal den FM_TOKEN aus deiner Serverkonfiguration verwenden. Einen Passkey kannst du danach unter Konten hinzufügen.</p></section>'
}
async function signedIn() {
  token = true
  locked = false
  dialog.close()
  try {
    await loadBank()
  } catch (e) {
    showLogin()
    throw e
  }
}
function unlock() {
  modal(
    'Anmelden',
    field(
      'Server-Zugangscode',
      'code',
      '',
      'type="password" required autocomplete="current-password"',
    ),
    async (f) => {
      await api('login', { code: f.code })
      await signedIn()
    },
    'Anmelden',
  )
}
async function passkey(register, name = '') {
  if (!window.PublicKeyCredential || !window.SimpleWebAuthnBrowser)
    throw Error('Passkeys benötigen HTTPS oder localhost und ein kompatibles Gerät.')
  const type = register ? 'register' : 'authenticate'
  const { id, options } = await api(type + '-options')
  const method = register ? 'startRegistration' : 'startAuthentication'
  const response = await window.SimpleWebAuthnBrowser[method]({ optionsJSON: options })
  await api(type + '-finish', { id, response, name })
  if (register) {
    hasPasskey = true
    notice('Passkey gespeichert')
  } else await signedIn()
}
async function managePasskeys() {
  const { passkeys } = await api('passkeys')
  hasPasskey = passkeys.length > 0
  const title = (p, i) => p.name || 'Passkey ' + (i + 1)
  const when = (d) => (d ? date(d, { dateStyle: 'medium' }) : 'unbekannt')
  modal(
    'Passkeys',
    btn('devices', icon('back') + 'Geräte & Sicherheit', 'link settingsBack') +
      btn('newPasskey', icon('plus') + 'Passkey hinzufügen', 'primary') +
      passkeys
        .map((p, i) =>
          btn(
            'passkey-' + i,
            '<span>' +
              esc(title(p, i)) +
              '<small>Hinzugefügt: ' +
              when(p.created) +
              ' · Zuletzt verwendet: ' +
              when(p.lastUsed) +
              '</small></span><b>Entfernen</b>',
            'row acct',
          ),
        )
        .join('') +
      (passkeys.length ? '' : '<p>Noch kein Passkey gespeichert.</p>'),
  )
  $('[data-act=newPasskey]').onclick = () =>
    modal(
      'Passkey hinzufügen',
      field('Gerätename', 'name', '', 'required maxlength="60" placeholder="z. B. iPhone"'),
      async (f) => {
        await passkey(true, f.name)
        await managePasskeys()
      },
      'Hinzufügen',
    )
  passkeys.forEach(
    (p, i) =>
      ($('[data-act=passkey-' + i + ']').onclick = () =>
        modal(
          'Passkey entfernen?',
          '<p>„' +
            esc(title(p, i)) +
            '“ kann sich danach nicht mehr anmelden. Alle anderen Geräte werden sofort abgemeldet. Die Anmeldung mit dem Zugangscode bleibt möglich.</p>',
          async () => {
            await api('remove-passkey', { id: p.id })
            await managePasskeys()
            notice('Passkey entfernt')
          },
          'Entfernen',
        )),
  )
}
async function pushAction(action) {
  if (!('PushManager' in window) || !('Notification' in window) || !navigator.serviceWorker)
    throw Error('Web Push nicht verfügbar. Auf dem iPhone bitte über den Home-Bildschirm starten.')
  if (action === 'push' && (await Notification.requestPermission()) !== 'granted')
    throw Error('Benachrichtigungen wurden nicht erlaubt.')
  const reg = await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (action === 'push') {
    const key = Uint8Array.from(atob(pushKey.replaceAll('-', '+').replaceAll('_', '/')), (c) =>
      c.charCodeAt(0),
    )
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
    await api('subscribe', sub.toJSON())
    notice('Benachrichtigungen aktiviert')
  } else if (!sub) throw Error('Bitte zuerst Push aktivieren.')
  else if (action === 'unpush') {
    await api('unsubscribe', { endpoint: sub.endpoint })
    await sub.unsubscribe()
    notice('Push deaktiviert')
  } else {
    await api('test-push', { endpoint: sub.endpoint })
    notice('Test gesendet')
  }
}
async function backup() {
  const { name, content } = await api('backup')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(
    new Blob([Uint8Array.from(atob(content), (c) => c.charCodeAt(0))]),
  )
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  notice('Backup erstellt · FM_KEY separat aufbewahren')
}

function connect() {
  modal(
    'Bank verbinden',
    field('Ländercode', 'country', 'DE', 'required pattern="[A-Za-z]{2}"'),
    async (f) => {
      const country = f.country.toUpperCase(),
        names = await api('banks', { country })
      if (!names.length) throw Error('Keine Banken gefunden.')
      modal(
        'Bank auswählen',
        '<label>Bank' +
          pick('institution', Object.fromEntries(names.map((n) => [n, n]))) +
          '</label><p>Du wirst zu Enable Banking weitergeleitet. Wähle dort die Konten aus und bestätige den Lesezugriff. Zugangsdaten nur bei deiner Bank eingeben.</p>',
        async (g) => {
          const { url } = await api('connect', { country, name: g.institution })
          location.assign(url)
        },
        'Weiter zu Enable Banking',
      )
    },
    'Banken laden',
  )
}

document.onclick = async (e) => {
  const a = e.target.closest('[data-act]')?.dataset.act
  if (!a) return
  if (a.startsWith('ledger-')) {
    clearFilters()
    accountFilter = a.slice(7)
    location.hash = 'buchungen'
    window.scrollTo(0, 0)
    return
  }
  if (a === 'older' || a === 'newer') {
    monthOffset = Math.min(0, monthOffset + (a === 'older' ? -1 : 1))
    detail = ''
    render()
    return
  }
  if (a.startsWith('detail-')) {
    detail = detail === a.slice(7) ? '' : a.slice(7)
    render()
    return
  }
  if (a === 'order')
    return modal(
      'Verträge filtern',
      '<label>Anzeige' + pick('selection', contractFilters, contractFilter) + '</label>',
      (f) => {
        contractFilter = f.selection
        dialog.close()
        render()
      },
      'Anzeigen',
    )
  if (a === 'goto-Statistik') {
    originTab = page === 'Analysen' ? 'Analysen' : 'Übersicht'
    monthOffset = 0
    detail = ''
  }
  if (a.startsWith('expense-')) return openExpenses(+a.slice(8))
  if (a === 'clearFilters') {
    clearFilters()
    render()
    return
  }
  if (a.startsWith('mode-')) {
    mode = a.slice(5)
    render('plot')
    return
  }
  if (a === 'prevWeek' || a === 'nextWeek') {
    calendarPage += a === 'nextWeek' ? 1 : -1
    render('week')
    return
  }
  if (a === 'clearEnd') {
    dialog.querySelector('[name=end]').value = ''
    e.target.closest('button').hidden = true
    return
  }
  if (a === 'newPlan') manualForm()
  if (a === 'categories') manage()
  if (a === 'manageShops') return manageShops()
  if (a === 'newShop') return shopForm()
  if (a === 'prefCategories') manage(true)
  if (a === 'devices')
    modal(
      'Geräte & Sicherheit',
      backToSettings() +
        '<div class="devicePrefs">' +
        devicePanel() +
        '</div><p class="settingsFeedback" aria-live="polite" hidden></p>',
    )
  if (a === 'newlabel') labelForm()
  if (a.startsWith('label-')) labelForm(categoryList[+a.slice(6)])
  if (a.startsWith('plan-')) planForm([...active, ...suggestions][+a.slice(5)])
  if (a.startsWith('pair-')) inspectPair(+a.slice(5))
  if (a === 'review') {
    scope = ''
    mode = 'real'
    location.hash = 'prognose'
    setTimeout(() => $('.review')?.scrollIntoView(), 0)
  }
  if (a === 'goto-Prognose') {
    scope = ''
    mode = 'real'
    calendarPage = 0
  }
  if (a.startsWith('goto-')) {
    dialog.close()
    clearFilters()
    const before = location.hash
    location.hash = a.slice(5).toLowerCase()
    if (before === location.hash) render()
    window.scrollTo(0, 0)
  }
  if (a === 'unlock') unlock()
  if (a === 'connect') connect()
  try {
    if (a === 'lock') {
      try {
        await api('logout')
      } finally {
        showLogin()
      }
    }
    if (a === 'lockAll') {
      await api('logout-all')
      showLogin()
      notice('Alle Geräte abgemeldet')
    }
    if (a === 'passkeys') await managePasskeys()
    if (a === 'signin') await passkey(false)
    if (['push', 'testpush', 'unpush'].includes(a)) await pushAction(a)
    if (a === 'backup') await backup()
    if (a === 'migrate' && version === 0 && saved)
      modal(
        'Lokale Daten übernehmen?',
        '<p>Konten, Umsätze und Regeln werden auf diesem Server gespeichert. Die bisherige lokale Kopie bleibt bestehen.</p>',
        async () => {
          s = prepare(structuredClone(saved))
          demo = false
          await save('Übernommen')
        },
        'Übernehmen',
      )
  } catch (e) {
    notice(e.message)
  }
  if (a === 'sync') await synchronize()
  if (a.startsWith('disconnect-'))
    modal(
      'Verbindung trennen?',
      '<p>Die Sitzung wird bei Enable Banking beendet und die serverseitige Kopie gelöscht. Die bereits synchronisierten Buchungen bleiben erhalten.</p>',
      async () => {
        await loadBank('disconnect', { id: a.slice(11) })
        dialog.close()
      },
      'Verbindung trennen',
    )
  if (a === 'sortAccounts') return sortAccounts()
  if (a.startsWith('restoreAccount-')) {
    s.excludedBankIds = s.excludedBankIds.filter((id) => id !== a.slice('restoreAccount-'.length))
    return save('Konto aktiviert. Beim nächsten Bankabruf wird es erneut geladen.')
  }
  if (a.startsWith('account-')) accountForm(account(a.slice(8)))
  if (a.startsWith('remove-'))
    modal(
      'Konto entfernen?',
      '<p>Damit werden alle Buchungen des Kontos entfernt.' +
        (managed ? ' Das betrifft alle synchronisierten Geräte.' : '') +
        (account(a.slice(7)).bank
          ? ' Das Konto bleibt vom Bankabruf ausgeschlossen, bis du es wieder aktivierst.'
          : '') +
        '</p>',
      () => {
        const id = a.slice(7)
        if (account(id).bank) (s.excludedBankIds ??= []).push(id)
        for (const [k, p] of Object.entries(s.plans))
          if (p.source?.account === id) {
            delete s.plans[k]
            delete s.cycles[k]
          }
        s.accounts = s.accounts.filter((x) => x.id !== id)
        s.rows = s.rows.filter((x) => x.account !== id)
        accountFilter = ''
        save('Konto entfernt')
      },
      'Entfernen',
    )
  if (a === 'modelPrefs') return modelSettings()
  if (a === 'trainModel') return trainNow()
  if (a === 'reviewModel') {
    dialog.close()
    clearFilters()
    reviewOnly = true
    if (page === 'Buchungen') render()
    else location.hash = 'buchungen'
    window.scrollTo(0, 0)
    return
  }
  if (a === 'settings') settings()
  if (a === 'bankSettings') bankSettings()
  if (a === 'eye') {
    hidden = !hidden
    render()
  }
  if (a === 'close') dialog.close()

  if (a === 'reset')
    modal(
      'Alle eigenen Daten löschen?',
      '<p>Damit gehen alle lokalen Buchungen und Regeln verloren.</p>',
      () => {
        localStorage.removeItem(storage)
        sessionStorage.removeItem('fm-access')
        token = ''
        links = []
        demo = true
        s = example()
        dialog.close()
        render()
      },
      'Endgültig löschen',
    )

  if (a.startsWith('edit-')) edit(+a.slice(5))
  if (a === 'export') {
    const csv = [
      'Datum;Name;Betrag;Verwendungszweck;Konto',
      ...s.rows.map((r) =>
        [
          r.date,
          r.name,
          (r.amount / 100).toFixed(2).replace('.', ','),
          r.note || '',
          account(r.account).name,
        ]
          .map((v, i) => (i !== 2 && /^[=+@-]/.test(v) ? "'" + v : v))
          .map((v) => '"' + v.replaceAll('"', '""') + '"')
          .join(';'),
      ),
    ].join('\r\n')
    const link = document.createElement('a')
    link.download = 'Piepen.csv'
    link.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv' }))
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
}
document.onchange = ({ target: t }) => {
  if (t.id === 'enableModel') {
    s.mlEnabled = t.checked
    if (!t.checked) {
      delete s.mlStats
      for (const r of s.rows) delete r.ml
    }
    save(t.checked ? 'Modell aktiviert' : 'Modell deaktiviert')
    return
  }
  if (t.id === 'availableUntil') {
    s.availableUntil = t.value
    save('Zeitraum gespeichert')
    return
  }
  if (t.id === 'contractOrder') contractOrder = t.value
  else if (t.id === 'contractFilter') contractFilter = t.value
  else if (t.id === 'scope') scope = t.value
  else if (t.id === 'accountFilter') accountFilter = t.value
  else if (t.id === 'span') span = +t.value
  else if (t.id === 'period') period = +t.value
  else if (t.id === 'horizon') {
    horizon = +t.value
    calendarPage = 0
  } else if (t.id === 'filter') {
    filter = t.value
    expenseSelection = ''
  } else return
  render(t.id === 'period' ? 'ring' : ['span', 'scope', 'horizon'].includes(t.id) ? 'plot' : '')
}
document.oninput = ({ target: t }) => {
  if (t.id === 'query') {
    query = t.value
    $('#results').innerHTML = filtered()
  }
}
if (['#connected', '#error'].includes(location.hash)) {
  notice(
    location.hash === '#connected'
      ? 'Freigabe erhalten · Bankdaten werden geladen'
      : 'Freigabe fehlgeschlagen oder abgebrochen',
  )
  history.replaceState(null, '', '#konten')
}
window.onhashchange = () => render()
window.addEventListener('pageshow', (e) => {
  if (e.persisted && managed) location.reload()
})
const refreshBank = () => {
  if (!managed && !demo && !dialog.open && !document.hidden && needsDailyTraining(s)) {
    installClassifier(s, trainClassifier(s))
    try {
      localStorage.setItem(storage, JSON.stringify(s))
    } catch {
      notice('Training konnte nicht gespeichert werden.')
    }
    render()
  }
  if (!dialog.open && today !== localDay()) render()
  if (token && !dialog.open && !document.hidden)
    loadBank('state', {}, true).catch((e) => notice(e.message))
}
setInterval(refreshBank, 15000)
document.addEventListener('visibilitychange', refreshBank)
async function startup() {
  if (location.protocol === 'file:') {
    render()
    return
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {})
  try {
    const result = await api('session')
    hasPasskey = result.passkeys > 0
    managed = result.managed
    if (!managed) {
      render()
      return
    }
    sessionStorage.removeItem('fm-access')
    demo = true
    s = example()
    const script = document.createElement('script')
    script.src = '/passkeys.js'
    document.head.append(script)
    if (result.authenticated) await signedIn()
    else showLogin()
  } catch (e) {
    locked = true
    $('main').innerHTML =
      '<section class="signin"><h2>Server nicht erreichbar</h2><p>Für deine synchronisierten Daten ist eine Verbindung erforderlich.</p><a href="/">Erneut versuchen</a></section>'
  }
}
startup()
