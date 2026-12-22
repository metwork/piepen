// The evaluation pages: spending with budgets, savings with the emergency fund, fixed
// costs, unusual bookings and the year in review.
import {
  budgetStatus,
  categoryComparison,
  categoryTrend,
  cents,
  emergencyFund,
  fixedCosts,
  insightBase,
  reserveMonths,
  savingsHistory,
  special,
  unusual,
  yearReview,
  day,
} from '../../shared/engine.mjs'
import { categoryField } from './category-picker.mjs'
import { labelText, paint, shopTitle } from './categories.mjs'
import { $, btn, date, dialog, esc, field, fmt, icon, modal } from './dom.mjs'
import { app } from './state.mjs'
import { save } from './sync.mjs'
import { openSelection, rows } from './transactions.mjs'

// Every render replaces app.active, so the shared data is read once per screen.
const bases = new WeakMap()
function base() {
  if (!bases.has(app.active)) bases.set(app.active, insightBase(app.data, app.today, app.active))
  return bases.get(app.active)
}
// A period is named after the month most of it falls in.
export const periodTitle = (start, opts = { month: 'long', year: 'numeric' }) =>
  date(day(start, 14), opts)
const percent = (n) => (app.hidden ? '•• %' : Math.round(100 * n).toLocaleString('de-DE') + ' %')
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many)
const dot = (name) => '<i class="catdot" style="background:' + paint(name) + '"></i>'
const gauge = (share, state = '') =>
  '<span class="gauge ' +
  state +
  '"><i style="width:' +
  (app.hidden ? 0 : Math.round(100 * Math.max(0, Math.min(1, share)))) +
  '%"></i></span>'

// Buttons that open a list of bookings. The list is worked out again after every edit.
let lists = []
function listButton(title, note, find, content, style) {
  lists.push({ title, note, find, back: app.page })
  return btn('entries-' + (lists.length - 1), content, style)
}
export function openList(index) {
  if (!lists[index]) return
  dialog.close()
  openSelection(lists[index])
}

// Columns with a tap target each. The text below names the selected one.
function columns(items, format, selected = items.length - 1) {
  if (app.hidden) return '<p>Das Diagramm ist zusammen mit den Beträgen ausgeblendet.</p>'
  if (!items.length) return ''
  const max = Math.max(0, ...items.map((m) => m.value))
  const min = Math.min(0, ...items.map((m) => m.value))
  const raw = (max - min) / 3 || 1
  const unit = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((n) => n * unit).find((n) => n >= raw)
  const [low, high] = [Math.floor(min / step) * step, Math.ceil(max / step) * step || step]
  const place = (v) => (100 * (v - low)) / (high - low)
  const grid = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => {
    const v = low + i * step
    return '<div style="bottom:' + place(v) + '%"><span>' + format(v) + '</span></div>'
  }).join('')
  return (
    '<div class="columns">' +
    grid +
    items
      .map(
        (m, i) =>
          '<button type="button" data-act="column" aria-pressed="' +
          (i === selected) +
          '" aria-label="' +
          esc(m.detail) +
          '"><i class="' +
          (m.value < 0 ? 'below' : '') +
          '" style="bottom:' +
          place(Math.min(0, m.value)) +
          '%;height:' +
          (place(Math.abs(m.value)) - place(0)) +
          '%"></i><small>' +
          m.label +
          '</small></button>',
      )
      .join('') +
    '</div><p class="columnDetail" aria-live="polite">' +
    esc(items[selected]?.detail || '') +
    '</p>'
  )
}
export function selectColumn(button) {
  for (const b of button.parentElement.querySelectorAll('button'))
    b.ariaPressed = String(b === button)
  button.parentElement.nextElementSibling.textContent = button.ariaLabel
}
const euros = (n) => (n / 100).toLocaleString('de-DE', { maximumFractionDigits: 0 }) + ' €'
const short = (d) => date(d, { month: 'short' }).slice(0, 3)
const shortPeriod = (d) => periodTitle(d, { month: 'short' }).slice(0, 3)

const stepper = (older, newer, title, last) =>
  '<div class="flex calendarNav">' +
  '<button type="button" data-act="' +
  older +
  '" aria-label="Zurück">‹</button><b>' +
  title +
  '</b><button type="button" data-act="' +
  newer +
  '" aria-label="Weiter"' +
  (last ? ' disabled' : '') +
  '>›</button></div>'

function difference(g) {
  const least = Math.max(500, g.usual * 0.05)
  if (Math.abs(g.delta) < least) return '<em>wie üblich</em>'
  return g.delta > 0
    ? '<em class="more">' + fmt(g.delta) + ' mehr</em>'
    : '<em class="less">' + fmt(-g.delta) + ' weniger</em>'
}
const unevenNote =
  '<p class="hint">Einige Konten reichen weniger weit zurück als andere. Der Durchschnitt kann deshalb zu niedrig sein.</p>'

function budgetSection() {
  const list = budgetStatus(base())
  const line = (b) => {
    const left = b.limit - b.spent
    const text =
      left < 0
        ? 'Um ' + fmt(-left) + ' überschritten'
        : 'Noch ' +
          fmt(left) +
          (b.until
            ? ' · bei diesem Tempo am ' + date(b.until) + ' aufgebraucht'
            : ' · reicht voraussichtlich')
    return btn(
      'budget-' + esc(b.name),
      '<span class="flex"><span>' +
        dot(b.name) +
        esc(labelText(b.name)) +
        '</span><b>' +
        fmt(b.spent) +
        ' <small>von ' +
        fmt(b.limit) +
        '</small></b></span>' +
        gauge(b.spent / b.limit, left < 0 ? 'over' : b.until ? 'tight' : '') +
        '<small class="' +
        (left < 0 ? 'more' : '') +
        '">' +
        text +
        '</small>',
      'budgetRow',
    )
  }
  return (
    '<section><div class="flex"><h2>Budgets</h2>' +
    btn('newBudget', icon('plus') + 'Budget', 'link') +
    '</div>' +
    (list.map(line).join('') ||
      '<p>Lege für eine Kategorie eine Obergrenze fest. Piepen zeigt dann, wie viel noch übrig ist und ob es bis zum Ende des Zeitraums reicht.</p>') +
    '</section>'
  )
}

export function spendingPage() {
  lists = []
  const offset = app.monthOffset
  const { start, end, groups, periods, uneven } = categoryComparison(base(), offset)
  app.comparison = groups
  const total = groups.reduce(
    (t, g) => ({
      amount: t.amount + g.amount,
      usual: t.usual + g.usual,
      pace: t.pace + g.pace,
      delta: t.delta + g.delta,
    }),
    { amount: 0, usual: 0, pace: 0, delta: 0 },
  )
  const usual = (g) =>
    !periods
      ? ''
      : offset
        ? 'Sonst Ø ' + fmt(g.usual)
        : 'Sonst bis heute ' + fmt(g.pace) + ' · gesamt ' + fmt(g.usual)
  const line = (g, i) =>
    btn(
      'compareCategory-' + i,
      dot(g.name) +
        '<span>' +
        esc(labelText(g.name)) +
        '<small>' +
        usual(g) +
        '</small></span><b>' +
        fmt(g.amount) +
        (periods ? difference(g) : '') +
        '</b>',
      'row compareRow',
    )
  return (
    (offset ? '' : budgetSection()) +
    '<section><h2>Im Vergleich zu sonst</h2>' +
    stepper('older', 'newer', periodTitle(start), !offset) +
    '<p>' +
    date(start) +
    ' – ' +
    date(end) +
    ' · ' +
    (periods
      ? 'verglichen mit dem Durchschnitt aus ' +
        plural(periods, 'Zeitraum', 'Zeiträumen') +
        ' davor'
      : 'Für einen Vergleich fehlt noch ein vollständiger Zeitraum davor.') +
    '</p>' +
    (periods && uneven ? unevenNote : '') +
    '<div class="compareTotal"><span>Ausgaben<small>' +
    usual(total) +
    '</small></span><strong>' +
    fmt(total.amount) +
    (periods ? difference(total) : '') +
    '</strong></div>' +
    (groups.map(line).join('') || '<p>Keine Ausgaben im Zeitraum.</p>') +
    '<p class="hint">Ohne Umbuchungen und Sparen. Verträge, die noch abgebucht werden, zählen nicht als Ersparnis.</p></section>'
  )
}

export function categoryDialog(index) {
  const g = app.comparison?.[index]
  if (!g) return
  const offset = app.monthOffset
  const { start } = base().at(offset)
  const trend = categoryTrend(base(), g.name, offset)
  const find = (name) => () => categoryTrend(base(), name, offset, 1)[0].entries.map((e) => e.r)
  const part = (c) =>
    listButton(
      c.name,
      periodTitle(start),
      find(c.name),
      dot(c.name) +
        '<span>' +
        esc(labelText(c.name)) +
        '<small>Sonst Ø ' +
        fmt(c.usual) +
        '</small></span><b>' +
        fmt(c.amount) +
        '</b>',
      'row compareRow',
    )
  const budget = app.data.budgets?.[g.name]
  modal(
    esc(labelText(g.name)),
    columns(
      trend.map((p) => ({
        value: p.total,
        label: shortPeriod(p.start),
        detail:
          periodTitle(p.start) +
          ': ' +
          fmt(p.total) +
          ' · ' +
          plural(p.entries.length, 'Buchung', 'Buchungen'),
      })),
      euros,
    ) +
      (g.children.length ? '<div>' + g.children.map(part).join('') + '</div>' : '') +
      listButton(
        g.name,
        periodTitle(start),
        find(g.name),
        'Alle Buchungen anzeigen (' + g.entries.length + ')',
        'link',
      ) +
      btn(
        'budget-' + esc(g.name),
        budget ? 'Budget ändern (' + fmt(budget) + ')' : 'Budget festlegen',
        'link',
      ),
  )
}

export function budgetForm(name = '') {
  const budgets = app.data.budgets || {}
  const limit = budgets[name]
  modal(
    limit ? 'Budget ändern' : 'Budget festlegen',
    '<label>Kategorie' +
      categoryField('budgetCat', name, 'Kategorie wählen') +
      '</label>' +
      field(
        'Obergrenze je Zeitraum in €',
        'limit',
        limit ? (limit / 100).toFixed(2).replace('.', ',') : '',
        'required inputmode="decimal"',
      ) +
      '<p id="budgetHint"></p>' +
      '<p>Unterkategorien zählen mit. Der Zeitraum richtet sich nach deiner Einstellung für „Verfügbar“.</p>' +
      (limit ? btn('removeBudget', 'Budget entfernen', 'danger') : ''),
    (f) => {
      if (!f.budgetCat) throw Error('Bitte wähle eine Kategorie.')
      const value = cents(f.limit)
      if (value <= 0) throw Error('Die Obergrenze muss größer als null sein.')
      const next = { ...app.data.budgets }
      if (name && name !== f.budgetCat) delete next[name]
      next[f.budgetCat] = value
      app.data.budgets = next
      return save('Budget gespeichert')
    },
  )
  // The usual spending is the best starting point for a limit.
  const suggest = () => {
    const chosen = $('#budgetCat').value
    const past = chosen ? categoryTrend(base(), chosen, 0, 7).slice(0, -1) : []
    const average = past.reduce((n, p) => n + p.total, 0) / past.length
    $('#budgetHint').innerHTML = average
      ? 'Bisher gibst du hier im Schnitt ' + fmt(Math.round(average)) + ' aus. '
      : ''
    if (!average) return
    const value = Math.ceil(average / 500) * 5
    $('#budgetHint').insertAdjacentHTML(
      'beforeend',
      btn('useAverage', app.hidden ? 'Übernehmen' : value + ' € übernehmen', 'link'),
    )
    $('[data-act=useAverage]').onclick = () => (dialog.querySelector('[name=limit]').value = value)
  }
  $('#budgetCat').onchange = suggest
  suggest()
  if (limit)
    $('[data-act=removeBudget]').onclick = () => {
      const { [name]: _, ...rest } = app.data.budgets
      app.data.budgets = rest
      save('Budget entfernt')
    }
}

function reserveSection() {
  const fund = emergencyFund(base())
  const full = fund.target > 0 && fund.saved >= fund.target
  const rest = !fund.target
    ? 'Noch kein Monatseinkommen erkannt. Ordne deinem Gehaltseingang die Kategorie Gehalt zu.'
    : !fund.accounts.length
      ? 'Kein Sparkonto vorhanden. Wähle die Konten, auf denen dein Notgroschen liegt.'
      : full
        ? 'Ziel erreicht.'
        : 'Es fehlen noch ' +
          fmt(fund.missing) +
          '. ' +
          (fund.monthsLeft
            ? 'Mit durchschnittlich ' +
              fmt(fund.monthly) +
              ' pro Monat ist er in etwa ' +
              plural(fund.monthsLeft, 'Monat', 'Monaten') +
              ' voll.'
            : '')
  return (
    '<section id="reserve"><div class="flex"><h2>Notgroschen</h2>' +
    btn('reserve', 'Konten wählen', 'link') +
    '</div><div class="bigValue"><strong>' +
    (fund.target ? percent(fund.saved / fund.target) : '–') +
    '</strong><span>' +
    fmt(fund.saved) +
    ' von ' +
    (fund.target ? fmt(fund.target) : '–') +
    '</span></div>' +
    gauge(fund.share, full ? 'full' : '') +
    '<p>' +
    rest +
    '</p>' +
    (fund.target
      ? '<p class="hint">Ziel: ' +
        reserveMonths +
        ' × ' +
        fmt(fund.income) +
        ' übliches Monatseinkommen. ' +
        (fund.accounts.length
          ? 'Gezählt: ' + fund.accounts.map((a) => esc(a.name)).join(', ') + '.'
          : '') +
        '</p>'
      : '') +
    '</section>'
  )
}
export function reserveForm() {
  const used = new Set(emergencyFund(base()).accounts.map((a) => a.id))
  modal(
    'Notgroschen',
    '<p>Welche Konten gehören zum Notgroschen?</p>' +
      app.data.accounts
        .map(
          (a) =>
            '<label class="check flex"><input type="checkbox" name="account-' +
            a.id +
            '"' +
            (used.has(a.id) ? ' checked' : '') +
            '>' +
            esc(a.name) +
            ' · ' +
            fmt(a.balance) +
            '</label>',
        )
        .join(''),
    () => {
      const accounts = app.data.accounts
        .map((a) => a.id)
        .filter((id) => dialog.querySelector('[name="account-' + id + '"]').checked)
      if (!accounts.length) throw Error('Bitte wähle mindestens ein Konto.')
      app.data.reserve = { ...app.data.reserve, accounts }
      return save('Notgroschen gespeichert')
    },
  )
}

export function savingsPage() {
  const { periods, rate, current, uneven } = savingsHistory(base())
  const aside = (p) => (p.aside > 0 ? ' · davon ' + fmt(p.aside) + ' zurückgelegt' : '')
  const known = periods.filter((p) => p.rate !== null)
  return (
    reserveSection() +
    '<section><h2>Sparquote</h2>' +
    (rate === null
      ? '<p>Dafür braucht Piepen mindestens einen vollständigen Zeitraum mit Einnahmen.</p>'
      : '<div class="bigValue"><strong>' +
        percent(rate) +
        '</strong><span>deiner Einnahmen blieben im Schnitt übrig</span></div>' +
        columns(
          known.map((p) => ({
            value: Math.max(-1, p.rate) * 100,
            label: shortPeriod(p.start),
            detail:
              periodTitle(p.start) +
              ': ' +
              percent(p.rate) +
              ' · ' +
              fmt(p.kept) +
              ' von ' +
              fmt(p.income) +
              aside(p),
          })),
          (v) => Math.round(v) + ' %',
        ) +
        (uneven ? unevenNote : '')) +
    '<p>Laufender Zeitraum seit ' +
    date(current.start) +
    ': bisher ' +
    fmt(current.kept) +
    ' übrig' +
    aside(current) +
    '.</p>' +
    '<p class="hint">Sparpläne und Überweisungen auf Sparkonten gelten als gespart, nicht als ausgegeben.</p></section>'
  )
}

export function fixedPage() {
  const f = fixedCosts(base())
  const plan = (c) => 'plan-' + app.active.findIndex((x) => x.id === c.id)
  return (
    '<section><h2>Laufende Verträge</h2><div class="bigValue"><strong>' +
    fmt(f.total) +
    '</strong><span>pro Monat · ' +
    fmt(f.yearly) +
    ' pro Jahr</span></div>' +
    (f.share === null
      ? ''
      : gauge(f.share) +
        '<p>' +
        percent(f.share) +
        ' deines üblichen Monatseinkommens von ' +
        fmt(f.income) +
        '</p>') +
    (f.savings ? '<p>Davon Sparpläne: ' + fmt(f.savings) + '</p>' : '') +
    btn('goto-contracts', plural(f.count, 'Vertrag', 'Verträge') + ' ansehen', 'link') +
    '</section><section><h2>Verlauf</h2>' +
    (f.months.length > 1
      ? columns(
          f.months.map((m) => ({
            value: m.total,
            label: short(m.start),
            detail:
              date(m.start, { month: 'long', year: 'numeric' }) +
              ': ' +
              fmt(m.total) +
              ' pro Monat',
          })),
          euros,
        ) +
        '<p class="hint">Vierteljährliche und jährliche Zahlungen sind auf die Monate verteilt.</p>'
      : '<p>Der Verlauf erscheint, sobald mehrere Monate bekannt sind.</p>') +
    '</section><section><h2>Teurer geworden</h2>' +
    (f.raised
      .map((r) =>
        btn(
          plan(r.contract),
          '<span>' +
            esc(shopTitle(r.contract)) +
            '<small>' +
            fmt(r.before) +
            ' → ' +
            fmt(r.after) +
            ' seit ' +
            date(r.since, { month: 'short', year: 'numeric' }) +
            '</small></span><b>' +
            fmt(r.yearly) +
            '<em class="more">mehr im Jahr</em></b>',
          'row compareRow',
        ),
      )
      .join('') ||
      '<p>Keiner deiner Verträge ist in den letzten zwölf Monaten teurer geworden.</p>') +
    '</section>'
  )
}

export function unusualPage() {
  lists = []
  const u = unusual(base())
  const none = (text) => '<p>' + text + '</p>'
  return (
    '<p class="lead">Buchungen seit dem ' +
    date(u.from, { day: 'numeric', month: 'long' }) +
    '. Nichts davon muss falsch sein.</p>' +
    '<section><h2>Mögliche Doppelabbuchungen</h2>' +
    (u.doubled.map((pair) => '<div class="pairList">' + rows(pair) + '</div>').join('') ||
      none('Keine gefunden.')) +
    (u.doubled.length
      ? '<p class="hint">Gleicher Betrag beim selben Empfänger innerhalb von drei Tagen.</p>'
      : '') +
    '</section><section><h2>Ungewöhnlich hoch</h2>' +
    (u.high
      .map(
        (h) =>
          rows([h.r]) +
          '<p class="hint">Üblich ' +
          (h.partner ? 'bei diesem Händler' : 'in dieser Kategorie') +
          ': etwa ' +
          fmt(h.typical) +
          '</p>',
      )
      .join('') || none('Keine gefunden.')) +
    '</section><section><h2>Neue Händler</h2>' +
    (!u.known
      ? none('Dafür braucht Piepen mindestens drei Monate an Buchungen.')
      : u.fresh
          .map((f) =>
            listButton(
              shopTitle(f.rows[0]),
              'neu',
              () => unusual(base()).fresh.find((x) => x.name === f.name)?.rows || [],
              '<span>' +
                esc(shopTitle(f.rows[0])) +
                '<small>' +
                plural(f.rows.length, 'Buchung', 'Buchungen') +
                '</small></span><b>' +
                fmt(f.total) +
                '</b>',
              'row compareRow',
            ),
          )
          .join('') || none('Keine neuen Händler.')) +
    '</section>'
  )
}

export function yearPage() {
  lists = []
  const now = +app.today.slice(0, 4)
  const year = Math.min(now, app.year || now)
  const y = yearReview(base(), year)
  const first = +base().history.all.slice(0, 4)
  const change = (value, previous) => {
    if (previous === null || !y.comparable) return ''
    const d = value - previous
    if (Math.abs(d) < Math.max(500, previous * 0.03)) return '<em>wie im Vorjahr</em>'
    return d > 0
      ? '<em class="more">' + fmt(d) + ' mehr</em>'
      : '<em class="less">' + fmt(-d) + ' weniger</em>'
  }
  const fact = (label, value) => '<div>' + label + '<strong>' + value + '</strong></div>'
  const find = (part, name) => () =>
    yearReview(base(), year)
      [part].find((g) => g.name === name)
      ?.entries.map((e) => e.r) || []
  const line = (part) => (g) =>
    listButton(
      part === 'categories' ? g.name : shopTitle(g.entries[0].r),
      String(year),
      find(part, g.name),
      (part === 'categories' ? dot(g.name) : '') +
        '<span>' +
        esc(part === 'categories' ? labelText(g.name) : shopTitle(g.entries[0].r)) +
        '<small>' +
        plural(g.entries.length, 'Buchung', 'Buchungen') +
        '</small></span><b>' +
        fmt(g.total) +
        (part === 'categories' ? change(g.total, g.previous) : '') +
        '</b>',
      'row compareRow',
    )
  const nothing = '<p>Keine Ausgaben in diesem Jahr.</p>'
  return (
    '<section>' +
    '<div class="flex calendarNav"><button type="button" data-act="year-' +
    (year - 1) +
    '" aria-label="Vorheriges Jahr"' +
    (year <= first ? ' disabled' : '') +
    '>‹</button><b>' +
    year +
    '</b><button type="button" data-act="year-' +
    (year + 1) +
    '" aria-label="Nächstes Jahr"' +
    (year >= now ? ' disabled' : '') +
    '>›</button></div>' +
    (y.from
      ? '<p>Buchungen erst ab dem ' +
        date(y.from, { day: 'numeric', month: 'long', year: 'numeric' }) +
        '</p>'
      : year === now
        ? '<p>Bis heute' +
          (y.comparable ? ', verglichen mit demselben Zeitraum im Vorjahr' : '') +
          '</p>'
        : '') +
    '<div class="yearFacts">' +
    fact('Einnahmen', fmt(y.income)) +
    fact('Ausgaben', fmt(y.spent)) +
    fact('Übrig', fmt(y.income - y.spent)) +
    fact('Sparpläne', fmt(y.saved)) +
    '</div>' +
    '<h3>Ausgaben je Monat</h3>' +
    (y.priciest
      ? columns(
          y.months.map((m) => ({
            value: m.total,
            label: short(m.start),
            detail: date(m.start, { month: 'long' }) + ': ' + fmt(m.total),
          })),
          euros,
          y.months.indexOf(y.priciest),
        ) +
        '<p>Teuerster Monat: ' +
        date(y.priciest.start, { month: 'long' }) +
        ' mit ' +
        fmt(y.priciest.total) +
        '</p>'
      : nothing) +
    '</section><section><h2>Kategorien</h2>' +
    (y.categories.map(line('categories')).join('') || nothing) +
    '</section><section><h2>Größte Ausgaben</h2>' +
    (y.largest.length ? rows(y.largest) : nothing) +
    '<p class="hint">Ohne Verträge</p></section><section><h2>Hier hast du am meisten gelassen</h2>' +
    (y.merchants.map(line('merchants')).join('') || nothing) +
    '<p class="hint">Ohne Verträge</p></section>'
  )
}
export function showYear(year) {
  app.year = +year
}

// Entry points on the analysis overview, each with its headline figure.
export function insightLinks() {
  const b = base()
  const fund = emergencyFund(b)
  const { rate } = savingsHistory(b)
  const comparison = categoryComparison(b)
  const delta = comparison.groups.reduce((n, g) => n + g.delta, 0)
  const budgets = budgetStatus(b)
  const over = budgets.filter((x) => x.spent > x.limit).length
  const u = unusual(b)
  const found = u.doubled.length + u.high.length
  const line = (page, symbol, title, text, value = '', extra = '') =>
    btn(
      'goto-' + page,
      '<span class="badge">' +
        icon(symbol) +
        '</span><span>' +
        title +
        '<small>' +
        text +
        '</small>' +
        extra +
        '</span><b>' +
        value +
        icon('right') +
        '</b>',
      'row',
    )
  return (
    '<section class="compact insightLinks">' +
    line(
      'savings',
      'shield',
      'Notgroschen',
      fund.target ? fmt(fund.saved) + ' von ' + fmt(fund.target) : 'Noch kein Einkommen erkannt',
      fund.target ? percent(fund.saved / fund.target) : '',
      fund.target ? gauge(fund.share, fund.share >= 1 ? 'full' : '') : '',
    ) +
    line(
      'spending',
      'sort',
      'Ausgaben im Vergleich',
      comparison.periods
        ? Math.abs(delta) < 500
          ? 'Bisher wie üblich'
          : 'Bisher ' + (delta > 0 ? 'mehr' : 'weniger') + ' als sonst'
        : 'Noch kein vollständiger Zeitraum',
      comparison.periods && Math.abs(delta) >= 500 ? fmt(Math.abs(delta)) : '',
    ) +
    line(
      'spending',
      'tag',
      'Budgets',
      !budgets.length
        ? 'Noch keins festgelegt'
        : over
          ? over + ' von ' + budgets.length + ' überschritten'
          : 'Alle eingehalten',
      budgets.length || '',
    ) +
    line('savings', 'in', 'Sparquote', 'Durchschnitt', rate === null ? '–' : percent(rate)) +
    line('fixed', 'repeat', 'Fixkosten', 'Pro Monat', fmt(fixedCosts(b).total)) +
    line(
      'unusual',
      'eye',
      'Auffälligkeiten',
      found ? 'In den letzten 30 Tagen' : 'Nichts gefunden',
      found || '',
    ) +
    line('year', 'calendar', 'Jahresrückblick', app.today.slice(0, 4)) +
    '</section>'
  )
}
