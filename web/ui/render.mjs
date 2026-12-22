import { paymentContracts, prepare, withGroupCache } from '../../shared/engine.mjs'
import { accountsPage, syncAction } from './accounts.mjs'
import { analysisTabs, overview, projection, statistic } from './analysis.mjs'
import { categoryField } from './category-picker.mjs'
import { bindChart, chart, donut, stats } from './chart.mjs'
import { contractPanel } from './contracts.mjs'
import { $, btn, date, esc, fmt, icon, options, pick, quick } from './dom.mjs'
import { app, localDay } from './state.mjs'
import { byKind, clearFilters, filtered, transferPanel } from './transactions.mjs'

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
const tabs = ['Übersicht', 'Buchungen', 'Verträge', 'Analysen']
const analyses = ['Analysen', 'Statistik', 'Prognose']
const parents = {
  Konten: 'Übersicht',
  Kalender: 'Verträge',
  Prüfen: 'Verträge',
}
export function render(motion = '') {
  withGroupCache(() => renderPage(motion))
}
function renderPage(motion) {
  if (app.locked) return
  const previous = app.page
  app.today = localDay()
  prepare(app.data)
  app.page = pages.find((t) => t.toLowerCase() === decodeURI(location.hash.slice(1))) || pages[0]
  app.data.rows.sort((a, b) => b.date.localeCompare(a.date))
  app.active = paymentContracts(app.data, app.today)
  if (app.page !== 'Konten') app.arrangeAccounts = false
  if (previous !== app.page) motion = 'page'
  if (app.page !== 'Buchungen' && app.expenseSelection) clearFilters()
  $('main').dataset.motion = motion
  $('nav').classList.toggle('arriving', motion === 'page')
  const parent = parents[app.page]
  const section = analyses.includes(app.page) ? 'Analysen' : app.page
  const selected = parent || section
  $('nav').innerHTML = tabs
    .map((t) => btn('goto-' + t, icon(t) + t, selected === t ? 'selected' : ''))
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
  if (app.page === 'Übersicht') {
    body = overview()
  } else if (app.page === 'Statistik') {
    body = analysisTabs() + statistic()
  } else if (app.page === 'Analysen') {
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
      '</div><section class="review"><div class="flex"><h2>Wie gut passt die Prognose?</h2>' +
      btn('review', '30 Tage prüfen ' + icon('right'), 'link') +
      '</div></section>'
  } else if (app.page === pages[1]) {
    const active = [app.accountFilter, app.filter, app.noticeFilter].filter(Boolean).length
    const open = app.filtersOpen ?? active > 0
    body =
      (app.expenseSelection ? '' : transferPanel()) +
      '<section><div class="flex search ledgerTools">' +
      '<input type="search" id="query" aria-label="Buchungen suchen" placeholder="Buchungen suchen …" value="' +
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
      // The options name the filter themselves, so the bar needs no label above one field.
      pick(
        'noticeFilter',
        { '': 'Bankhinweise ausblenden', all: 'Bankhinweise anzeigen', only: 'Nur Bankhinweise' },
        app.noticeFilter || '',
      ).replace('<select ', '<select aria-label="Bankhinweise" ') +
      categoryField('filter', app.filter, 'Alle Kategorien', { transfer: true, filter: true }) +
      '</div></div><div id="results">' +
      filtered() +
      '</div></section>'
  } else if (['Verträge', 'Kalender', 'Prüfen'].includes(app.page)) {
    body = contractPanel()
  } else if (app.page === pages[4]) body = accountsPage()
  else body = analysisTabs() + projection()
  $('main').innerHTML =
    '<div class="head flex"><div>' +
    (parent ? quick('goto-' + parent, 'Zurück zu ' + parent, 'back') : '') +
    '<h1>' +
    section +
    '</h1><div class="muted">' +
    date(app.today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) +
    '</div></div><div class="actions">' +
    (app.page === 'Verträge'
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
