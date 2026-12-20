import { needsReview } from '../../shared/classifier.mjs'
import {
  category,
  categoryInfo,
  cycleKey,
  day,
  dayGroups,
  expenseGroups,
  learn,
  parentOf,
  payments,
  setPaymentExcluded,
  sum,
} from '../../shared/engine.mjs'
import { findShop } from '../../shared/merchants.mjs'
import { account } from './accounts.mjs'
import { categoryField } from './category-picker.mjs'
import { labelText, paint, shopBadge, shopLine, shopTitle } from './categories.mjs'
import { periodsShown } from './chart.mjs'
import { periods } from './contracts.mjs'
import { $, btn, date, dialog, esc, fmt, icon, modal, pick, signed } from './dom.mjs'
import { app } from './state.mjs'
import { save } from './sync.mjs'

export function clearFilters() {
  app.reviewOnly = false
  app.filtersOpen = null
  app.rowLimit = 50
  app.accountFilter = app.query = app.filter = app.expenseSelection = ''
}

export function openExpenses(index) {
  const group = app.expenseList[index]
  if (!group) return
  clearFilters()
  app.expenseSelection = group.name
  app.filter = group.name
  location.hash = 'buchungen'
  window.scrollTo(0, 0)
}

export function rows(list, up = false, showDate = true) {
  return (
    list
      .map((r) => {
        const c = app.active.find((c) => c.rows.includes(r))
        const sub =
          (up
            ? periods[r.interval]
            : '<i class="catdot" style="background:' +
              paint(category(r, app.data)) +
              '"></i>' +
              esc(labelText(category(r, app.data)))) +
          (app.page === 'Buchungen' ? ' · ' + esc(account(r.account).name) : '') +
          (up && r.increase && app.page === 'Verträge' ? ' · Erhöhung um ' + fmt(r.increase) : '')
        return btn(
          up
            ? 'plan-' + app.active.findIndex((item) => item.id === r.id)
            : 'edit-' + app.data.rows.indexOf(r),
          shopLine(r) +
            (c ? icon('repeat') : '') +
            '<small>' +
            sub +
            '</small></span>' +
            (showDate
              ? '<time>' +
                (!up && r.date === app.today
                  ? 'Heute'
                  : date(up && app.page !== 'Kalender' ? r.next : r.date)) +
                '</time>'
              : '') +
            '<b class="' +
            (r.amount > 0 ? 'green' : '') +
            '">' +
            (app.hidden ? fmt(0) : signed(r.amount)) +
            '</b>',
          'row' + (up ? ' upcoming' : ''),
        )
      })
      .join('') || '<p>Keine passenden Buchungen.</p>'
  )
}

function dayTitle(value) {
  if (value === app.today) return 'Heute'
  if (value === day(app.today, -1)) return 'Gestern'
  const year = value.slice(0, 4) === app.today.slice(0, 4) ? {} : { year: 'numeric' }
  return date(value, { weekday: 'short', day: 'numeric', month: 'long', ...year })
}

function ledger(list) {
  if (!list.length) return rows(list)
  const { groups, remaining } = dayGroups(list, app.rowLimit)
  return (
    groups
      .map(
        (g) =>
          '<h3 class="dayHead"><span>' +
          dayTitle(g.date) +
          '</span>' +
          (g.total === null || g.rows.length === 1
            ? ''
            : '<span title="Tagessumme ohne Umbuchungen">' +
              (app.hidden ? fmt(0) : signed(g.total)) +
              '</span>') +
          '</h3>' +
          rows(g.rows, false, false),
      )
      .join('') +
    (remaining ? btn('moreRows', 'Weitere Buchungen anzeigen (' + remaining + ')', 'moreRows') : '')
  )
}

export function transferPanel() {
  if (!app.data.possible.length) return ''
  return (
    '<section><details><summary>Mögliche Umbuchungen (' +
    app.data.possible.length +
    ')</summary><p>Gleicher Betrag auf zwei Konten innerhalb von vier Tagen. Erst nach Bestätigung aus Einnahmen und Ausgaben ausgenommen.</p>' +
    app.data.possible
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

export function inspectPair(i) {
  const { r, p } = app.data.possible[i]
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

export const byKind = { '@daily': 'Tägliche Konten', '@saving': 'Sparkonten' }
export const kindKey = (a) => (a.kind === 'Sparkonto' ? '@saving' : '@daily')
export function filtered() {
  const selected = app.expenseSelection
    ? new Set(
        expenseGroups(app.data, app.today, [30, 90, 365][app.period]).find(
          (g) => g.name === app.expenseSelection,
        )?.rows,
      )
    : null
  const matches = app.data.rows.filter(
    (r) =>
      (!app.reviewOnly || needsReview(r, app.data)) &&
      (!app.accountFilter ||
        r.account === app.accountFilter ||
        app.accountFilter === kindKey(account(r.account))) &&
      (selected
        ? selected.has(r)
        : !app.filter ||
          category(r, app.data) === app.filter ||
          parentOf(app.data, category(r, app.data)) === app.filter) &&
      (shopTitle(r) + ' ' + r.name + ' ' + (r.note || ''))
        .toLowerCase()
        .includes(app.query.toLowerCase()),
  )
  const summary = app.reviewOnly
    ? '<div class="expenseFilter"><span>Zu prüfen · ' +
      matches.length +
      '</span>' +
      btn('clearFilters', 'Filter zurücksetzen', 'link') +
      '</div>'
    : selected
      ? '<div class="expenseFilter"><span>' +
        esc(app.expenseSelection) +
        ' · ' +
        periodsShown[app.period] +
        ' · ' +
        fmt(Math.abs(sum(matches))) +
        '</span>' +
        btn('clearFilters', 'Filter zurücksetzen', 'link') +
        '</div>'
      : ''
  return summary + ledger(matches)
}

function categoryHint(r) {
  const info = categoryInfo(r, app.data)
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

export function edit(i) {
  const r = app.data.rows[i]
  if (!r) return
  const k = cycleKey(r),
    c = app.active.find((c) => c.id === k)
  const info = categoryInfo(r, app.data)
  const automatic = r.cat ? category({ ...r, cat: '' }, app.data) : info.cat
  const proposal = info.suggestion || info.cat
  const confirm =
    !r.cat &&
    !r.transfer &&
    app.data.mlEnabled !== false &&
    !['Sonstiges', 'Einnahmen', 'Gehalt', 'Erstattungen'].includes(proposal)
  const title = shopTitle(r)
  const brand = r.amount < 0 && !r.transfer && findShop(r, app.data)?.brand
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
    (app.hidden ? fmt(r.amount) : signed(r.amount)) +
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
    '<div class="txCategory"><label><span>Zugeordnete Kategorie</span>' +
    categoryField('cat', r.cat || '', labelText(automatic) + ' (automatisch)', { transfer: true }) +
    '</label>' +
    '<div class="txHint"><small id="txSource" aria-live="polite">' +
    categoryHint(r) +
    '</small>' +
    (confirm
      ? btn(
          'acceptCategory',
          info.suggestion ? 'Vorschlag übernehmen' : 'Kategorie stimmt',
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
  const contract = app.data.plans[k]?.source
    ? btn('plan-' + app.active.indexOf(c), icon('Verträge') + 'Vertrag bearbeiten')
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
        app.data.cycles[k] ?? '',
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
        if (f.remember) learn(app.data, item, f.cat)
        if (app.demo && f.remember) {
          app.data.mlStats ??= {}
          app.data.mlStats.pending = (app.data.mlStats.pending || 0) + 1
        }
      }
      const id = cycleKey(item)
      if (f.cycle !== undefined && !app.data.plans[id]?.source) {
        if (f.cycle === '' || f.cycle === '0') delete app.data.plans[id]
        if (f.cycle === '') delete app.data.cycles[id]
        else app.data.cycles[id] = +f.cycle
      }
      app.data.rows[i] = item
      save('Buchung gespeichert')
    },
  )
  $('#cat').onchange = ({ target }) => {
    const changed = target.value !== (r.cat || '')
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

// A skipped occurrence is reversible and never edits the underlying contract.
export function paymentRows(items, showDate = true) {
  return items
    .map((r) => {
      const index = app.active.findIndex((c) => c.id === r.id)
      const status = r.excluded
        ? 'Ausgeschlossen'
        : r.overdue
          ? 'Überfällig'
          : r.date === app.today
            ? 'Heute fällig'
            : 'Ausstehend'
      return (
        '<div class="paymentItem">' +
        btn(
          'payment-' + index + '-' + r.date,
          shopLine(r) +
            '<small class="' +
            (r.overdue && !r.excluded ? 'latePayment' : '') +
            '">' +
            status +
            (showDate ? ' · ' + date(r.date) : '') +
            '</small></span><b class="' +
            (r.amount > 0 ? 'green' : '') +
            '">' +
            (app.hidden ? fmt(0) : signed(r.amount)) +
            '</b>' +
            icon('right'),
          'row paymentLink',
        ) +
        '</div>'
      )
    })
    .join('')
}
export function paymentDialog(arg) {
  const split = arg.indexOf('-'),
    index = Number(arg.slice(0, split)),
    due = arg.slice(split + 1)
  const c = app.active[index]
  if (!c) return
  const event = payments(app.data, app.today, due, [c]).find((r) => r.date === due)
  if (!event) return
  const action = event.excluded ? 'Wieder berücksichtigen' : 'Nur diesen Termin ausschließen'
  modal(
    event.excluded
      ? 'Ausgeschlossene Zahlung'
      : event.overdue
        ? 'Überfällige Zahlung'
        : 'Erwartete Zahlung',
    '<div class="flex paymentHeading"><b>' +
      esc(c.name) +
      '</b><strong>' +
      fmt(c.amount) +
      '</strong></div><p>' +
      date(due, { dateStyle: 'long' }) +
      ' · ' +
      esc(account(c.account).name) +
      '</p>' +
      btn('plan-' + index, icon('Verträge') + 'Vertrag bearbeiten') +
      '<p>Die Änderung gilt nur für diesen Termin in der Verfügbarkeitsrechnung, der Prognose und dem Vertragskalender. Gebuchte Umsätze bleiben erhalten.</p>',
    () => {
      setPaymentExcluded(app.data, event, !event.excluded)
      return save(event.excluded ? 'Termin wieder berücksichtigt' : 'Termin ausgeschlossen')
    },
    action,
  )
}
