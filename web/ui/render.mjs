import { paymentContracts, prepare, withGroupCache } from '../../shared/engine.mjs'
import { accountsPage } from './accounts.mjs'
import { analysisPage, statementPage } from './analysis.mjs'
import { missingBalance } from './bank-status.mjs'
import { syncAction } from './banks.mjs'
import { categoryField } from './category-picker.mjs'
import { bindChart } from './chart.mjs'
import { contractPanel } from './contracts.mjs'
import { $, btn, date, esc, icon, pick, quick } from './dom.mjs'
import { forecastPage } from './forecast.mjs'
import { overview } from './home.mjs'
import {
  budgetsPage,
  fixedPage,
  reservePage,
  savingsPage,
  spendingPage,
  unusualPage,
  yearPage,
} from './insights.mjs'
import { app, localDay, setContracts } from './state.mjs'
import { accountChoices, byKind, clearFilters, filtered } from './transactions.mjs'
import { transferPanel } from './transfers.mjs'
import { countCircle, leaveList, newCounts } from './unseen.mjs'

// Page identifiers appear in the address. The values are the titles shown in the app.
export const pages = {
  overview: 'Übersicht',
  transactions: 'Buchungen',
  contracts: 'Verträge',
  accounts: 'Konten',
  calendar: 'Kalender',
  review: 'Prüfen',
  analysis: 'Analysen',
  statistics: 'Monatsbilanz',
  spending: 'Ausgaben',
  budgets: 'Budgets',
  forecast: 'Prognose',
  reserve: 'Notgroschen',
  savings: 'Sparquote',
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
  ['statistik', 'statistics'],
])
const tabs = ['overview', 'transactions', 'contracts', 'analysis']
// Each evaluation answers one question on its own page. The overview leads to all of them.
export const evaluations = {
  analysis: analysisPage,
  statistics: statementPage,
  spending: spendingPage,
  budgets: budgetsPage,
  forecast: forecastPage,
  reserve: reservePage,
  savings: savingsPage,
  fixed: fixedPage,
  unusual: unusualPage,
  year: yearPage,
}
const parents = { accounts: 'overview', calendar: 'contracts', review: 'contracts' }
// Where sums or forecasts need the balance of every account. The overview says so itself.
const balancePages = ['accounts', 'analysis', 'forecast', 'reserve']
// A detail page belongs to the tab it was opened from. Everything else is a tab itself.
function parentPage() {
  if (tabs.includes(app.page)) {
    if (!app.expenseSelection) app.origin = app.page
    return ''
  }
  return ['', 'transactions'].includes(app.origin) ? parents[app.page] || 'analysis' : app.origin
}
function currentPage() {
  const hash = decodeURIComponent(location.hash.slice(1)).toLowerCase()
  if (Object.hasOwn(pages, hash)) return hash
  const id = formerPages[hash]
  if (id) history.replaceState(null, '', '#' + id)
  return id || 'overview'
}
// Before the first bank there is nothing to show, so every page says how to begin and what it
// will be good for.
const withoutBank = () =>
  app.managed && !app.data.accounts.length && !app.links.length && app.page !== 'accounts'
function firstSteps() {
  const later = {
    overview: 'deine Konten, die letzten Buchungen und was bis zum Gehalt übrig bleibt',
    transactions: 'alle Buchungen, nach Tagen geordnet und mit Kategorie',
    contracts: 'Miete, Abos und andere regelmäßige Zahlungen, die Piepen selbst erkennt',
  }
  return (
    '<section class="firstSteps">' +
    icon('bank') +
    '<h2>Verbinde deine erste Bank</h2><p>Danach findest du hier ' +
    (later[app.page] || 'deine Auswertungen') +
    '.</p>' +
    btn('connect', 'Bank verbinden', 'primary') +
    '</section>'
  )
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
  setContracts(paymentContracts(app.data, app.today))
  if (previous !== app.page) {
    motion = 'page'
    leaveList()
  }
  if (app.page !== 'transactions' && app.expenseSelection) clearFilters()
  $('main').dataset.motion = motion
  $('nav').classList.toggle('arriving', motion === 'page')
  const parent = parentPage()
  const selected = parent || app.page
  const fresh = newCounts()
  $('nav').innerHTML = tabs
    .map((t) =>
      btn(
        'goto-' + t,
        icon(t) + pages[t] + (t === 'transactions' ? countCircle('@all', fresh) : ''),
        selected === t ? 'selected' : '',
      ),
    )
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
  const empty = withoutBank()
  let body = ''
  if (empty) {
    body = firstSteps()
  } else if (app.page === 'overview') {
    body = overview()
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
        { '': 'Alle Konten', ...byKind, ...accountChoices(app.data.accounts) },
        app.accountFilter,
      ) +
      categoryField('filter', app.filter, 'Alle Kategorien', { transfer: true, filter: true }) +
      '</div></div><div id="results">' +
      filtered() +
      '</div></section>'
  } else if (['contracts', 'calendar', 'review'].includes(app.page)) {
    body = contractPanel()
  } else if (app.page === 'accounts') body = accountsPage()
  else if (!parent) body = analysisPage()
  else body = '<div class="insights">' + evaluations[app.page]() + '</div>'
  $('main').innerHTML =
    '<div class="head flex"><div>' +
    (parent ? quick('goto-' + parent, 'Zurück zu ' + pages[parent], 'back') : '') +
    '<h1>' +
    pages[app.page] +
    '</h1><div class="muted">' +
    date(app.today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) +
    '</div></div><div class="actions">' +
    (empty
      ? ''
      : app.page === 'contracts'
        ? btn('newPlan', icon('plus') + 'Vertrag hinzufügen', 'primary')
        : syncAction()) +
    '</div></div>' +
    (balancePages.includes(app.page) ? missingBalance() : '') +
    body
  const g = $('.graph')
  if (g) bindChart(g)
}
