import { paymentContracts, prepare, withGroupCache } from '../../shared/engine.mjs'
import { t } from '../../shared/language.mjs'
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
export const pages = () => ({
  overview: t('Overview'),
  transactions: t('Transactions'),
  contracts: t('Contracts'),
  accounts: t('Accounts'),
  calendar: t('Calendar'),
  review: t('Review'),
  analysis: t('Insights'),
  statistics: t('Monthly statement'),
  spending: t('Spending'),
  budgets: t('Budgets'),
  forecast: t('Forecast'),
  reserve: t('Emergency fund'),
  savings: t('Savings rate'),
  fixed: t('Fixed costs'),
  unusual: t('Unusual activity'),
  year: t('Year in review'),
})
// Addresses from older versions used the German titles.
const formerPages = {
  übersicht: 'overview',
  uebersicht: 'overview',
  buchungen: 'transactions',
  verträge: 'contracts',
  vertraege: 'contracts',
  konten: 'accounts',
  kalender: 'calendar',
  prüfen: 'review',
  pruefen: 'review',
  analysen: 'analysis',
  monatsbilanz: 'statistics',
  statistik: 'statistics',
  ausgaben: 'spending',
  prognose: 'forecast',
  notgroschen: 'reserve',
  sparquote: 'savings',
  fixkosten: 'fixed',
  auffälligkeiten: 'unusual',
  jahresrückblick: 'year',
}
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
  if (Object.hasOwn(pages(), hash)) return hash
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
    overview: t(
      'You will then find your accounts here, the latest transactions and what is left until payday.',
    ),
    transactions: t('You will then find all transactions here, sorted by day and with a category.'),
    contracts: t(
      'You will then find rent, subscriptions and other regular payments here. Piepen recognizes them on its own.',
    ),
  }
  return (
    '<section class="firstSteps">' +
    icon('bank') +
    '<h2>' +
    t('Connect your first bank') +
    '</h2><p>' +
    (later[app.page] || t('You will then find your insights here.')) +
    '</p>' +
    btn('connect', t('Connect bank'), 'primary') +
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
    app.allNews = false
    leaveList()
  }
  if (app.page !== 'transactions' && app.expenseSelection) clearFilters()
  $('main').dataset.motion = motion
  $('nav').classList.toggle('arriving', motion === 'page')
  const parent = parentPage()
  const selected = parent || app.page
  const fresh = newCounts()
  $('nav').innerHTML = tabs
    .map((tab) =>
      btn(
        'goto-' + tab,
        icon(tab) + pages()[tab] + (tab === 'transactions' ? countCircle('@all', fresh) : ''),
        selected === tab ? 'selected' : '',
      ),
    )
    .join('')
  $('nav .selected')?.setAttribute('aria-current', 'page')
  $('aside').innerHTML =
    (app.demo ? btn('settings', t('Demo'), 'demo') : '') +
    quick(
      'eye',
      app.hidden ? t('Show amounts') : t('Hide amounts'),
      app.hidden ? 'eyeOff' : 'eye',
    ) +
    quick('settings', t('Settings'), 'settings')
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
      '<input type="search" id="query" aria-label="' +
      t('Search transactions by name, reference, amount or date') +
      '" placeholder="' +
      t('Name, amount, date…') +
      '" value="' +
      esc(app.query) +
      '"><button type="button" class="filterToggle" data-act="filters" aria-controls="filters" aria-expanded="' +
      open +
      '">' +
      icon('sort') +
      t('Filter') +
      (active ? ' (' + active + ')' : '') +
      '</button><div id="filters" class="filters' +
      (open ? ' open' : '') +
      '">' +
      pick(
        'accountFilter',
        { '': t('All accounts'), ...byKind(), ...accountChoices(app.data.accounts) },
        app.accountFilter,
      ) +
      categoryField('filter', app.filter, t('All categories'), { transfer: true, filter: true }) +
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
    (parent
      ? quick('goto-' + parent, t('Back to {page}', { page: pages()[parent] }), 'back')
      : '') +
    '<h1>' +
    pages()[app.page] +
    '</h1><div class="muted">' +
    date(app.today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) +
    '</div></div><div class="actions">' +
    (empty
      ? ''
      : app.page === 'contracts'
        ? btn('newPlan', icon('plus') + t('Add contract'), 'primary')
        : syncAction()) +
    '</div></div>' +
    (balancePages.includes(app.page) ? missingBalance() : '') +
    body
  const g = $('.graph')
  if (g) bindChart(g)
}
