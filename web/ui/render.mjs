// Draws the page that the address names, with the navigation around it.
import { localDay } from '../../shared/dates.mjs'
import { paymentContracts, prepare, withGroupCache } from '../../shared/engine.mjs'
import { t } from '../../shared/language.mjs'
import { accountsPage } from './accounts.mjs'
import { analysisPage, statementPage } from './analysis.mjs'
import { missingBalance } from './bank-status.mjs'
import { syncAction } from './banks.mjs'
import { bindChart } from './chart.mjs'
import { contractPanel } from './contracts.mjs'
import { $, btn, date, icon, quick } from './dom.mjs'
import { forecastPage } from './forecast.mjs'
import { overview } from './home.mjs'
import { fixedPage, unusualPage, yearPage } from './insights.mjs'
import { currentPage, pages } from './pages.mjs'
import { reservePage, savingsPage } from './savings.mjs'
import { budgetsPage, spendingPage } from './spending.mjs'
import { app, setContracts } from './state.mjs'
import { clearFilters, transactionsPage } from './transactions.mjs'
import { countCircle, leaveList, newCounts } from './unseen.mjs'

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
function drawNavigation(selected) {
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
}
function pageBody() {
  if (app.page === 'overview') return overview()
  if (app.page === 'transactions') return transactionsPage()
  if (['contracts', 'calendar', 'review'].includes(app.page)) return contractPanel()
  if (app.page === 'accounts') return accountsPage()
  const body = evaluations[app.page]()
  return app.page === 'analysis' ? body : '<div class="insights">' + body + '</div>'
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
    app.historyBack = 0
    leaveList()
  }
  if (app.page !== 'transactions' && app.expenseSelection) clearFilters()
  $('main').dataset.motion = motion
  $('nav').classList.toggle('arriving', motion === 'page')
  const parent = parentPage()
  drawNavigation(parent || app.page)
  const empty = withoutBank()
  const body = empty ? firstSteps() : pageBody()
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
