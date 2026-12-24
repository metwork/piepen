// The pages behind the evaluation overview. Each one answers a single question.
import {
  budgetStatus,
  categoryComparison,
  categoryTrend,
  cents,
  emergencyFund,
  fixedCosts,
  insightBase,
  openAccounts,
  reserveMonths,
  savingsHistory,
  unusual,
  yearReview,
} from '../../shared/engine.mjs'
import { accountBadge } from './bank-icons.mjs'
import { categoryField } from './category-picker.mjs'
import { labelText, shopTitle } from './categories.mjs'
import { $, btn, date, dialog, esc, field, fmt, icon, modal } from './dom.mjs'
import {
  columns,
  dot,
  euros,
  fold,
  gauge,
  percent,
  periodStepper,
  periodTitle,
  plural,
  shortPeriod,
  stepper,
  usualBar,
} from './figures.mjs'
import { app } from './state.mjs'
import { save } from './sync.mjs'
import { openSelection, rows } from './transactions.mjs'

// Every render replaces app.active, so the shared data is read once per screen.
const bases = new WeakMap()
export function base() {
  if (!bases.has(app.active)) bases.set(app.active, insightBase(app.data, app.today, app.active))
  return bases.get(app.active)
}

// Buttons that open a list of bookings. The list is worked out again after every edit.
let lists = []
export function resetLists() {
  lists = []
}
export function listButton(title, note, find, content, style) {
  lists.push({ title, note, find, back: app.page })
  return btn('entries-' + (lists.length - 1), content, style)
}
export function openList(index) {
  if (!lists[index]) return
  dialog.close()
  openSelection(lists[index])
}

// Differences worth a word: at least 10 € and a tenth of the usual amount.
const notable = ({ delta, usual }) => Math.abs(delta) >= Math.max(1000, usual * 0.1)
export function difference(g) {
  if (!notable(g)) return ''
  const more = g.delta > 0
  return (
    '<em class="' +
    (more ? 'more' : 'less') +
    '">' +
    euros(Math.abs(g.delta)) +
    (more ? ' mehr' : ' weniger') +
    '</em>'
  )
}
// One sentence on the spending of a period. A single period before it is no measure.
export function verdict({ total, periods }) {
  if (periods < 2) return ''
  const past = app.monthOffset
  const text = notable(total)
    ? difference(total) + ' als sonst'
    : (past ? 'Etwa' : 'etwa') + ' so viel wie sonst'
  return '<p class="verdict">' + (past ? '' : 'Bis heute ') + text + '</p>'
}
const unevenNote =
  '<p>Einige Konten reichen weniger weit zurück als andere. Der übliche Wert kann deshalb zu niedrig sein.</p>'

export function spendingPage() {
  resetLists()
  const comparison = categoryComparison(base(), app.monthOffset)
  const { groups, total, periods, uneven } = comparison
  app.comparison = groups
  const known = periods > 1
  const spent = groups.filter((g) => g.amount)
  const most = Math.max(1, ...spent.map((g) => Math.max(g.amount, known ? g.pace : 0)))
  const line = (g) =>
    btn(
      'compareCategory-' + groups.indexOf(g),
      '<span class="flex"><span>' +
        dot(g.name) +
        esc(labelText(g.name)) +
        '</span><b>' +
        fmt(g.amount) +
        '</b></span>' +
        usualBar(g.name, g.amount / most, known && g.pace / most) +
        (known
          ? '<small>' +
            (g.pace ? 'Sonst ' + euros(g.pace) : 'Sonst meist nichts') +
            (notable(g) ? ' · ' + difference(g) : '') +
            '</small>'
          : ''),
      'figureRow',
    )
  const others = groups.filter((g) => !g.amount)
  return (
    '<section>' +
    periodStepper(base()) +
    '<div class="bigValue"><strong>' +
    fmt(total.amount) +
    '</strong></div>' +
    verdict(comparison) +
    (total.due
      ? '<p class="hint">Darin ' + euros(total.due) + ' für Verträge, die noch abgebucht werden</p>'
      : '') +
    (known && spent.length && !app.hidden
      ? '<p class="hint usualKey"><b></b>sonst' +
        (app.monthOffset ? '' : ' bis zum selben Tag') +
        '</p>'
      : '') +
    (spent.map(line).join('') || '<p>Keine Ausgaben im Zeitraum.</p>') +
    (known && others.length
      ? fold(
          'unused',
          'Diesmal ohne Ausgaben',
          others.map(line).join(''),
          others.map((g) => esc(g.name)).join(', '),
        )
      : '') +
    fold(
      'comparison',
      'Wie wird verglichen?',
      (known
        ? '<p>„Sonst“ ist der mittlere Wert aus ' +
          periods +
          ' Zeiträumen davor. Ein einzelner großer Einkauf verschiebt ihn nicht. Im laufenden Zeitraum zählt nur, was sonst bis zum selben Tag ausgegeben war. Verträge werden mit ihrem letzten Preis verglichen.</p>' +
          (uneven ? unevenNote : '')
        : '<p>Für einen Vergleich braucht Piepen mindestens zwei vollständige Zeiträume davor.</p>') +
        '<p>Verträge zählen schon vor der Abbuchung. Umbuchungen und Sparen gehören nicht zu den Ausgaben.</p>',
    ) +
    '</section>'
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
        (c.pace ? '<small>Sonst ' + euros(c.pace) + '</small>' : '') +
        '</span><b>' +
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
          (p.due
            ? ' · davon ' + fmt(p.due) + ' noch erwartet'
            : ' · ' + plural(p.entries.length, 'Buchung', 'Buchungen')),
      })),
      euros,
    ) +
      (g.children.length ? '<div>' + g.children.map(part).join('') + '</div>' : '') +
      (g.entries.length
        ? listButton(
            g.name,
            periodTitle(start),
            find(g.name),
            'Alle Buchungen anzeigen (' + g.entries.length + ')',
            'link',
          )
        : '') +
      btn(
        'budget-' + esc(g.name),
        budget ? 'Budget ändern (' + fmt(budget) + ')' : 'Budget festlegen',
        'link',
      ),
  )
}

// The days the budgets count, which follow the setting for the available income.
function budgetPeriod() {
  const { at, now } = base()
  const { start, end } = at(0)
  const remaining =
    now && (now.days ? 'noch ' + plural(now.days, 'Tag', 'Tage') : 'Gehalt ausstehend')
  return (
    '<div class="flex budgetPeriod"><b>' +
    date(start) +
    ' – ' +
    date(end) +
    '</b><span>' +
    (remaining || '') +
    '</span></div>'
  )
}
export function budgetsPage() {
  const line = (b) => {
    const left = b.limit - b.spent
    const state = left < 0 ? 'over' : b.until ? 'tight' : ''
    return btn(
      'budget-' + esc(b.name),
      '<span class="flex"><span>' +
        dot(b.name) +
        esc(labelText(b.name)) +
        '</span><b>' +
        (left < 0 ? fmt(-left) + ' zu viel' : 'Noch ' + fmt(left)) +
        '</b></span>' +
        gauge(b.spent / b.limit, state) +
        '<small>' +
        euros(b.spent) +
        ' von ' +
        euros(b.limit) +
        (b.until ? ' · reicht bei diesem Tempo bis ' + date(b.until) : '') +
        '</small>',
      'figureRow',
    )
  }
  const list = budgetStatus(base())
  return (
    '<section>' +
    (list.length ? budgetPeriod() : '') +
    (list.map(line).join('') ||
      '<p>Ein Budget ist eine Obergrenze für eine Kategorie. Piepen zeigt, wie viel davon noch übrig ist und ob es bis zum Ende des Zeitraums reicht.</p>') +
    btn('newBudget', icon('plus') + 'Budget festlegen', list.length ? 'link' : 'primary') +
    (list.length
      ? fold(
          'budgets',
          'Wie wird gerechnet?',
          '<p>Unterkategorien zählen mit. Verträge, die noch abgebucht werden, sind schon abgezogen. Das Tempo schätzt Piepen ab dem fünften Tag aus deinen übrigen Ausgaben.</p>',
        )
      : '') +
    '</section>'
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
      ? 'Bisher gibst du hier im Schnitt ' + euros(average) + ' aus. '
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

export function reservePage() {
  const fund = emergencyFund(base())
  const { income, target, saved, missing, monthly, monthsLeft } = fund
  if (!target)
    return '<section><p>Der Notgroschen richtet sich nach deinem Monatseinkommen. Noch ist keines erkannt. Ordne deinem Gehaltseingang die Kategorie Gehalt zu.</p></section>'
  const text = missing
    ? 'Es fehlen noch ' +
      euros(missing) +
      '.' +
      (monthsLeft
        ? ' Üblicherweise kommen ' +
          euros(monthly) +
          ' im Monat dazu. So ist das Ziel in etwa ' +
          plural(monthsLeft, 'Monat', 'Monaten') +
          ' erreicht.'
        : '')
    : 'Ziel erreicht.' + (saved > target ? ' Du hast ' + euros(saved - target) + ' mehr.' : '')
  const line = (a) =>
    '<div class="row">' +
    (accountBadge(a.id) || '<span class="badge">' + icon('accounts') + '</span>') +
    '<span>' +
    esc(a.name) +
    '</span><b>' +
    fmt(a.balance || 0) +
    '</b></div>'
  return (
    '<section><div class="bigValue"><strong>' +
    euros(saved) +
    '</strong><span>von ' +
    euros(target) +
    '</span></div>' +
    gauge(fund.share, missing ? '' : 'full') +
    '<p>' +
    text +
    '</p>' +
    fold(
      'reserve',
      'Wie wird das Ziel berechnet?',
      '<p>' +
        reserveMonths +
        ' × ' +
        fmt(income) +
        ' übliches Monatseinkommen sind ' +
        fmt(income * reserveMonths) +
        ', aufgerundet auf ' +
        euros(target) +
        '. Einmalige Einnahmen wie ein Bonus zählen nicht mit.</p>',
    ) +
    '</section><section><div class="flex"><h2>' +
    (fund.selected ? 'Gewählte Konten' : 'Alle Konten zählen mit') +
    '</h2>' +
    btn('reserve', 'Ändern', 'link') +
    '</div>' +
    fund.accounts.map(line).join('') +
    (fund.selected
      ? ''
      : '<p class="hint">Auch das Geld für den laufenden Monat ist darin enthalten. Liegt dein Notgroschen auf einem eigenen Konto, wähle nur dieses aus.</p>') +
    '</section>'
  )
}
export function reserveForm() {
  const open = openAccounts(app.data)
  const used = new Set(emergencyFund(base()).accounts.map((a) => a.id))
  modal(
    'Notgroschen',
    '<p>Welche Konten gehören zum Notgroschen?</p>' +
      open
        .map(
          (a) =>
            '<label class="check accountCheck"><input type="checkbox" name="account-' +
            esc(a.id) +
            '"' +
            (used.has(a.id) ? ' checked' : '') +
            '><span>' +
            esc(a.name) +
            '</span><b>' +
            fmt(a.balance || 0) +
            '</b></label>',
        )
        .join(''),
    (values) => {
      const accounts = open.map((a) => a.id).filter((id) => values['account-' + id])
      if (!accounts.length) throw Error('Bitte wähle mindestens ein Konto.')
      // Without a selection accounts added later count as well.
      app.data.reserve = accounts.length < open.length ? { accounts } : {}
      return save('Notgroschen gespeichert')
    },
  )
}

export function savingsPage() {
  const { periods, rate, uneven } = savingsHistory(base())
  if (rate === null)
    return '<section><p>Die Sparquote braucht mindestens einen vollständigen Zeitraum mit Einnahmen.</p></section>'
  return (
    '<section><div class="bigValue"><strong>' +
    percent(rate) +
    '</strong><span>der Einnahmen bleiben üblicherweise übrig</span></div>' +
    columns(
      periods
        .filter((p) => p.rate !== null)
        .map((p) => ({
          value: 100 * p.rate,
          label: shortPeriod(p.start),
          detail:
            periodTitle(p.start) +
            ': ' +
            percent(p.rate) +
            ' · ' +
            fmt(p.kept) +
            ' von ' +
            fmt(p.income),
        })),
      (v) => Math.round(v) + ' %',
    ) +
    fold(
      'savings',
      'Wie wird gerechnet?',
      '<p>Die Quote ist der Teil der Einnahmen, den du nicht ausgegeben hast. Sparpläne und Überweisungen auf eigene Konten gelten als gespart.</p>' +
        '<p>Oben steht der mittlere Wert aus ' +
        plural(periods.length, 'Zeitraum', 'Zeiträumen') +
        '. Ein einzelner großer Einkauf oder ein Bonus verschiebt ihn nicht.</p>' +
        (uneven ? unevenNote : ''),
    ) +
    '</section>'
  )
}

export function fixedPage() {
  const f = fixedCosts(base())
  const plan = (c) => 'plan-' + app.active.findIndex((x) => x.id === c.id)
  const raised = (r) =>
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
        euros(r.yearly) +
        '<em class="more">mehr im Jahr</em></b>',
      'row compareRow',
    )
  return (
    '<section><div class="bigValue"><strong>' +
    fmt(f.total) +
    '</strong><span>pro Monat für ' +
    plural(f.count, 'Vertrag', 'Verträge') +
    '</span></div>' +
    (f.share === null
      ? ''
      : gauge(f.share) +
        '<p>' +
        percent(f.share) +
        ' deines üblichen Einkommens' +
        (f.savings ? ', davon ' + euros(f.savings) + ' für Sparpläne' : '') +
        '</p>') +
    (f.months.length > 1
      ? columns(
          f.months.map((m) => ({
            value: m.total,
            label: date(m.start, { month: 'short' }).slice(0, 3),
            detail:
              date(m.start, { month: 'long', year: 'numeric' }) +
              ': ' +
              fmt(m.total) +
              ' pro Monat',
          })),
          euros,
        )
      : '') +
    '<p class="hint">Im Jahr sind es ' +
    euros(f.yearly) +
    '. Vierteljährliche und jährliche Zahlungen sind auf die Monate verteilt.</p>' +
    btn('goto-contracts', 'Verträge ansehen ' + icon('right'), 'link') +
    '</section><section><h2>Teurer geworden</h2>' +
    (f.raised.map(raised).join('') || '<p>In den letzten zwölf Monaten kein Vertrag.</p>') +
    '</section>'
  )
}

export function unusualPage() {
  resetLists()
  const u = unusual(base())
  const fresh = (f) =>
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
    )
  const nothing = !u.doubled.length && !u.high.length
  return (
    (nothing
      ? '<section><h2>Nichts Auffälliges</h2><p>Seit dem ' +
        date(u.from, { day: 'numeric', month: 'long' }) +
        ' gab es weder mögliche Doppelabbuchungen noch ungewöhnlich hohe Beträge.</p></section>'
      : '') +
    (u.doubled.length
      ? '<section><h2>Möglicherweise doppelt</h2><p>Gleicher Betrag beim selben Empfänger innerhalb von drei Tagen</p>' +
        u.doubled.map((pair) => '<div class="pairList">' + rows(pair) + '</div>').join('') +
        '</section>'
      : '') +
    (u.high.length
      ? '<section><h2>Ungewöhnlich hoch</h2>' +
        u.high
          .map(
            (h) =>
              '<div class="highEntry">' +
              rows([h.r]) +
              '<p class="hint">Sonst etwa ' +
              euros(h.typical) +
              (h.partner ? ' bei diesem Händler' : ' in dieser Kategorie') +
              '</p></div>',
          )
          .join('') +
        '</section>'
      : '') +
    (u.fresh.length
      ? '<section class="folds">' +
        fold(
          'fresh',
          'Neue Händler',
          u.fresh.map(fresh).join(''),
          plural(u.fresh.length, 'Händler', 'Händler') + ' ab 20 € zum ersten Mal dabei',
        ) +
        '</section>'
      : '')
  )
}

export function yearPage() {
  resetLists()
  const now = +app.today.slice(0, 4)
  const year = Math.min(now, app.year || now)
  const y = yearReview(base(), year)
  const first = +base().history.all.slice(0, 4)
  const change = (value, previous) => {
    if (previous === null || !y.comparable) return ''
    return difference({ delta: value - previous, usual: previous })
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
  const categories = y.categories.map(line('categories'))
  const months = y.months.filter((m) => !y.from || m.end >= y.from)
  return (
    '<section>' +
    stepper(
      year,
      ['year-' + (year - 1), 'Vorheriges Jahr', year <= first],
      ['year-' + (year + 1), 'Nächstes Jahr', year >= now],
    ) +
    (y.from
      ? '<p>Buchungen erst ab dem ' +
        date(y.from, { day: 'numeric', month: 'long', year: 'numeric' }) +
        '</p>'
      : y.comparable
        ? '<p>Verglichen mit ' +
          (year === now ? 'demselben Zeitraum im Vorjahr' : year - 1) +
          '</p>'
        : '') +
    '<div class="yearFacts">' +
    fact('Einnahmen', euros(y.income)) +
    fact('Ausgaben', euros(y.spent)) +
    fact('Gespart', euros(y.saved)) +
    fact('Übrig', euros(y.income - y.spent - y.saved)) +
    '</div>' +
    (y.priciest
      ? '<h3>Ausgaben je Monat</h3>' +
        columns(
          months.map((m) => ({
            value: m.total,
            label: date(m.start, { month: 'short' }).slice(0, 3),
            detail:
              date(m.start, { month: 'long' }) +
              ': ' +
              fmt(m.total) +
              (m === y.priciest ? ' · teuerster Monat' : ''),
          })),
          euros,
          months.indexOf(y.priciest),
        )
      : '') +
    '</section><section><h2>Kategorien</h2>' +
    (categories.slice(0, 5).join('') || nothing) +
    (categories.length > 5
      ? fold(
          'yearCategories',
          plural(categories.length - 5, 'weitere Kategorie', 'weitere Kategorien'),
          categories.slice(5).join(''),
        )
      : '') +
    '</section>' +
    (y.largest.length
      ? '<section><h2>Größte Ausgaben</h2><p>Ohne Verträge</p>' +
        rows(y.largest) +
        '</section><section><h2>Hier hast du am meisten gelassen</h2><p>Ohne Verträge</p>' +
        y.merchants.map(line('merchants')).join('') +
        '</section>'
      : '')
  )
}
export function showYear(year) {
  app.year = +year
}
