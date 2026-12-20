import { contracts, prepare } from './engine.mjs'
import { accountsPage, syncAction } from './ui-accounts.mjs'
import { overview, projection, statistic } from './ui-analysis.mjs'
import { categoryOptions } from './ui-categories.mjs'
import { bindChart, chart, donut, stats } from './ui-chart.mjs'
import { contractPanel } from './ui-contracts.mjs'
import { $, btn, date, esc, fmt, icon, options, pick, quick } from './ui-dom.mjs'
import { devicePanel } from './ui-settings.mjs'
import { app, localDay } from './ui-state.mjs'
import { byKind, clearFilters, filtered, transferPanel } from './ui-transactions.mjs'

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
const parents = {
  Konten: 'Übersicht',
  Statistik: 'Übersicht',
  Prognose: 'Analysen',
  Kalender: 'Verträge',
  Prüfen: 'Verträge',
}
export function render(motion = '') {
  if (app.locked) return
  const previous = app.page
  app.today = localDay()
  prepare(app.data)
  app.page = pages.find((t) => t.toLowerCase() === decodeURI(location.hash.slice(1))) || pages[0]
  app.data.rows.sort((a, b) => b.date.localeCompare(a.date))
  app.active = contracts(app.data, app.today, { includeEnded: true, includeToday: true })
  if (previous !== app.page) motion = 'page'
  if (app.page !== 'Buchungen' && app.expenseSelection) clearFilters()
  $('main').dataset.motion = motion
  $('nav').classList.toggle('arriving', motion === 'page')
  const parent = app.page === 'Statistik' ? app.originTab : parents[app.page]
  const selected = parent || app.page
  $('nav').innerHTML = tabs
    .map((t) => btn('goto-' + t, icon(t) + t, selected === t ? 'selected' : ''))
    .join('')
  $('nav .selected')?.setAttribute('aria-current', 'page')
  $('aside').innerHTML =
    (app.demo ? btn('settings', 'Demo', 'demo') : '') +
    (app.page === 'Verträge'
      ? quick('goto-Kalender', 'Vertragskalender', 'calendar') +
        quick('order', 'Verträge filtern', 'sort')
      : '') +
    quick('settings', 'Einstellungen', 'profile')
  let body = ''
  if (app.page === 'Übersicht') {
    body = overview()
  } else if (app.page === 'Statistik') {
    body = statistic()
  } else if (app.page === 'Analysen') {
    body =
      btn('goto-Statistik', 'Statistik' + icon('right'), 'shortcut') +
      btn('goto-Prognose', 'Prognose' + icon('right'), 'shortcut') +
      '<div class="grid"><section><div class="flex"><div><div class="muted">Gesamtsaldo <button aria-label="Beträge ausblenden" data-act="eye">' +
      icon('eye') +
      '</button></div><div class="amount">' +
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
    body =
      (app.expenseSelection ? '' : transferPanel()) +
      '<section><div class="flex search">' +
      btn('categories', 'Kategorien verwalten') +
      '<input id="query" placeholder="Buchungen suchen …" value="' +
      esc(app.query) +
      '">' +
      pick(
        'accountFilter',
        { '': 'Alle Konten', ...byKind, ...options(app.data.accounts) },
        app.accountFilter,
      ) +
      pick(
        'filter',
        {
          '': 'Alle Kategorien',
          ...categoryOptions(),
          ...(app.expenseSelection === 'Weitere' ? { Weitere: 'Weitere' } : {}),
        },
        app.filter,
      ) +
      '</div><div id="results">' +
      filtered() +
      '</div></section>'
  } else if (['Verträge', 'Kalender', 'Prüfen'].includes(app.page)) {
    body = contractPanel()
  } else if (app.page === pages[4]) body = accountsPage() + devicePanel()
  else body = projection()
  $('main').innerHTML =
    '<div class="head flex"><div>' +
    (parent ? quick('goto-' + parent, 'Zurück zu ' + parent, 'back') : '') +
    '<h1>' +
    app.page +
    '</h1><div class="muted">' +
    date(app.today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) +
    '</div></div><div class="actions">' +
    (app.page === 'Verträge'
      ? btn('newPlan', icon('plus') + 'Vertrag hinzufügen', 'primary')
      : syncAction()) +
    '</div></div>' +
    body
  const g = $('.graph')
  if (g) bindChart(g)
}
