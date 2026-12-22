import { paymentContracts, prepare, withGroupCache } from '../../shared/engine.mjs'
import { accountsPage, syncAction } from './accounts.mjs'
import { analysisTabs, overview, projection, statistic } from './analysis.mjs'
import { categoryField } from './category-picker.mjs'
import { bindChart, chart, donut, stats } from './chart.mjs'
import { contractPanel } from './contracts.mjs'
import { $, btn, date, esc, fmt, icon, options, pick, quick } from './dom.mjs'
import {
  fixedPage,
  insightLinks,
  savingsPage,
  spendingPage,
  unusualPage,
  yearPage,
} from './insights.mjs'
import { app, localDay } from './state.mjs'
import { byKind, clearFilters, filtered, transferPanel } from './transactions.mjs'

// Page identifiers appear in the address. The values are the titles shown in the app.
export const pages = {
  overview: 'Übersicht',
  transactions: 'Buchungen',
  contracts: 'Verträge',
  forecast: 'Prognose',
  accounts: 'Konten',
  analysis: 'Analysen',
  statistics: 'Statistik',
  calendar: 'Kalender',
  review: 'Prüfen',
  spending: 'Ausgaben',
  savings: 'Sparen',
  fixed: 'Fixkosten',
  unusual: 'Auffälligkeiten',
  year: 'Jahresrückblick',
}
// Addresses from older versions used the German titles.
const formerPages = Object.fromEntries([
  ...Object.entries(pages).map(([id, title]) => [title.toLowerCase(), id]),
  ['uebersicht', 'overview'],
  ['vertraege', 'contracts'],
  ['pruefen', 'review'],
])
const tabs = ['overview', 'transactions', 'contracts', 'analysis']
const analyses = ['analysis', 'spending', 'savings', 'statistics', 'forecast']
const parents = {
  accounts: 'overview',
  calendar: 'contracts',
  review: 'contracts',
  fixed: 'analysis',
  unusual: 'analysis',
  year: 'analysis',
}
const insightPages = {
  spending: spendingPage,
  savings: savingsPage,
  fixed: fixedPage,
  unusual: unusualPage,
  year: yearPage,
}
function currentPage() {
  const hash = decodeURIComponent(location.hash.slice(1)).toLowerCase()
  if (Object.hasOwn(pages, hash)) return hash
  const id = formerPages[hash]
  if (id) history.replaceState(null, '', '#' + id)
  return id || 'overview'
}
export function render(motion = '') {
  withGroupCache(() => renderPage(motion))
}
function renderPage(motion) {
  if (app.locked) return
  const previous = app.page
  app.today = localDay()
  prepare(app.data)
  app.page = currentPage()
  app.data.rows.sort((a, b) => b.date.localeCompare(a.date))
  app.active = paymentContracts(app.data, app.today)
  if (app.page !== 'accounts') app.arrangeAccounts = false
  if (previous !== app.page) motion = 'page'
  if (app.page !== 'transactions' && app.expenseSelection) clearFilters()
  $('main').dataset.motion = motion
  $('nav').classList.toggle('arriving', motion === 'page')
  const parent = parents[app.page]
  const section = analyses.includes(app.page) ? 'analysis' : app.page
  const selected = parent || section
  $('nav').innerHTML = tabs
    .map((t) => btn('goto-' + t, icon(t) + pages[t], selected === t ? 'selected' : ''))
    .join('')
  $('nav .selected')?.setAttribute('aria-current', 'page')
  $('aside').innerHTML =
    (app.demo ? btn('settings', 'Demo', 'demo') : '') +
    quick(
      'eye',
      app.hidden ? 'Beträge anzeigen' : 'Beträge ausblenden',
      app.hidden ? 'eyeOff' : 'eye',
    ) +
    quick('settings', 'Einstellungen', 'settings')
  let body = ''
  if (app.page === 'overview') {
    body = overview()
  } else if (app.page === 'statistics') {
    body = analysisTabs() + statistic()
  } else if (app.page === 'analysis') {
    body =
      analysisTabs() +
      '<div class="grid"><section><div class="flex"><div><div class="muted">Gesamtsaldo</div><div class="amount">' +
      fmt(app.data.balance) +
      '</div></div>' +
      pick('span', { 30: '30 Tage', 60: '60 Tage', 90: '90 Tage' }, app.span) +
      '</div><div class="keys">Verlauf <span></span> Prognose</div>' +
      chart(app.span) +
      stats(app.span) +
      '</section>' +
      donut() +
      '</div>' +
      insightLinks() +
      '<section class="review"><div class="flex"><h2>Wie gut passt die Prognose?</h2>' +
      btn('review', '30 Tage prüfen ' + icon('right'), 'link') +
      '</div></section>'
  } else if (app.page === 'transactions') {
    const active = [app.accountFilter, app.filter].filter(Boolean).length
    const open = app.filtersOpen ?? active > 0
    body =
      (app.expenseSelection ? '' : transferPanel()) +
      '<section><div class="flex search ledgerTools">' +
      '<input type="search" id="query" aria-label="Buchungen nach Name, Verwendungszweck, Betrag oder Datum suchen" placeholder="Name, Betrag, Datum …" value="' +
      esc(app.query) +
      '"><button type="button" class="filterToggle" data-act="filters" aria-controls="filters" aria-expanded="' +
      open +
      '">' +
      icon('sort') +
      'Filter' +
      (active ? ' (' + active + ')' : '') +
      '</button><div id="filters" class="filters' +
      (open ? ' open' : '') +
      '">' +
      pick(
        'accountFilter',
        { '': 'Alle Konten', ...byKind, ...options(app.data.accounts) },
        app.accountFilter,
      ) +
      categoryField('filter', app.filter, 'Alle Kategorien', { transfer: true, filter: true }) +
      '</div></div><div id="results">' +
      filtered() +
      '</div></section>'
  } else if (['contracts', 'calendar', 'review'].includes(app.page)) {
    body = contractPanel()
  } else if (insightPages[app.page]) {
    body =
      (parent ? '' : analysisTabs()) +
      '<div class="insights">' +
      insightPages[app.page]() +
      '</div>'
  } else if (app.page === 'accounts') body = accountsPage()
  else body = analysisTabs() + projection()
  $('main').innerHTML =
    '<div class="head flex"><div>' +
    (parent ? quick('goto-' + parent, 'Zurück zu ' + pages[parent], 'back') : '') +
    '<h1>' +
    pages[section] +
    '</h1><div class="muted">' +
    date(app.today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) +
    '</div></div><div class="actions">' +
    (app.page === 'contracts'
      ? btn('newPlan', icon('plus') + 'Vertrag hinzufügen', 'primary')
      : syncAction()) +
    '</div></div>' +
    (app.data.accounts.some((a) => a.balanceAt === null)
      ? '<p role="status">Für mindestens ein Konto fehlt der Saldo. Summen und Prognosen sind unvollständig.</p>'
      : '') +
    body
  const g = $('.graph')
  if (g) bindChart(g)
}
