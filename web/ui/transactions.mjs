import { bankNotice, isTopUp } from '../../shared/contracts.mjs'
import { budgetDate } from '../../shared/purchases.mjs'
import { special } from '../../shared/engine.mjs'
import { needsReview } from '../../shared/classifier.mjs'
import {
  category,
  categoryInfo,
  counterpart,
  cycleKey,
  month,
  partnerName,
  day,
  dayGroups,
  learn,
  parentOf,
  payments,
  pendingRows,
  setPaymentExcluded,
  sum,
} from '../../shared/engine.mjs'
import { findShop } from '../../shared/merchants.mjs'
import { matchesSearch } from '../../shared/search.mjs'
import { byKind, kindKey } from './account-order.mjs'
export { byKind, kindKey }
import { categoryField } from './category-picker.mjs'
import { labelText, paint, shopBadge, shopLine, shopTitle } from './categories.mjs'
import { periods } from './contracts.mjs'
import { $, btn, date, dialog, esc, fmt, icon, modal, pick, signed } from './dom.mjs'
import { plural } from './figures.mjs'
import { account, app } from './state.mjs'
import { render } from './render.mjs'
import { save } from './sync.mjs'
import { isNew, markSeen, newDot, showList } from './unseen.mjs'

export function clearFilters() {
  app.merchantFilter = ''
  app.reviewOnly = app.newOnly = false
  app.filtersOpen = null
  app.rowLimit = 50
  app.accountFilter = app.query = app.filter = app.expenseSelection = ''
}

// Shows the bookings an evaluation is made of. "find" returns them anew after each edit.
export function openSelection(selection) {
  clearFilters()
  app.expenseSelection = selection
  location.hash = 'transactions'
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
          (r.pending ? ' · Vorgemerkt' : '') +
          (app.page === 'transactions' ? ' · ' + esc(account(r.account).name) : '') +
          (up && r.increase && app.page === 'contracts' ? ' · Erhöhung um ' + fmt(r.increase) : '')
        return btn(
          r.pending
            ? pendingAction(r)
            : up
              ? 'plan-' + app.active.findIndex((item) => item.id === r.id)
              : 'edit-' + app.data.rows.indexOf(r),
          shopLine(r, up || r.pending ? '' : newDot(r)) +
            (c ? icon('repeat') : '') +
            '<small>' +
            sub +
            '</small></span>' +
            (showDate
              ? '<time>' +
                (!up && r.date === app.today
                  ? 'Heute'
                  : date(
                      up && app.page !== 'calendar' ? r.next : r.pending ? budgetDate(r) : r.date,
                    )) +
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
        t.cat = special.transfer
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

// Names what is new in the list and shows it on its own. New bookings can be days old.
function newLine(fresh, all) {
  if (!app.newOnly && (!fresh || fresh === all)) return ''
  return (
    '<div class="expenseFilter"><span>' +
    (fresh ? plural(fresh, 'neue Buchung', 'neue Buchungen') : 'Keine neuen Buchungen') +
    '</span>' +
    btn('newOnly', app.newOnly ? 'Alle zeigen' : 'Nur neue zeigen', 'link') +
    '</div>'
  )
}

export function filtered() {
  const selection = app.expenseSelection
  const selected = selection ? new Set(selection.find()) : null
  // Reservations are copied on every read, so they are compared by content.
  const holdKey = (r) => JSON.stringify([r.account, r.name, r.amount, r.originalDate || r.date])
  const heldKeys = new Set([...(selected || [])].filter((r) => r.pending).map(holdKey))
  const matches = [...pendingRows(app.data, app.today), ...app.data.rows].filter(
    (r) =>
      (app.data.showNotices || !bankNotice(r)) &&
      (!app.merchantFilter || partnerName(r, app.data) === app.merchantFilter) &&
      (!app.reviewOnly || (!r.pending && needsReview(r, app.data))) &&
      (!app.accountFilter ||
        r.account === app.accountFilter ||
        app.accountFilter === kindKey(account(r.account))) &&
      (selected
        ? selected.has(r) || (r.pending && heldKeys.has(holdKey(r)))
        : !app.filter ||
          category(r, app.data) === app.filter ||
          parentOf(app.data, category(r, app.data)) === app.filter) &&
      matchesSearch(r, [shopTitle(r), r.name, r.note || '', r.memo || ''].join(' '), app.query),
  )
  const narrowed = app.merchantFilter || app.reviewOnly || selected
  const fresh = narrowed ? [] : matches.filter((r) => !r.pending && isNew(r))
  const summary = app.merchantFilter
    ? '<div class="expenseFilter"><span>' +
      esc(app.merchantFilter) +
      ' · ' +
      matches.length +
      '</span>' +
      btn('clearFilters', 'Filter zurücksetzen', 'link') +
      '</div>'
    : app.reviewOnly
      ? '<div class="expenseFilter"><span>Zu prüfen · ' +
        matches.length +
        '</span>' +
        btn('clearFilters', 'Filter zurücksetzen', 'link') +
        '</div>'
      : selected
        ? '<div class="expenseFilter"><span>' +
          esc(selection.title) +
          ' · ' +
          esc(selection.note) +
          ' · ' +
          fmt(Math.abs(sum(matches))) +
          '</span>' +
          btn('goto-' + selection.back, icon('back') + 'Zurück', 'link') +
          btn('clearFilters', 'Filter zurücksetzen', 'link') +
          '</div>'
        : newLine(fresh.length, matches.length)
  const shown = app.newOnly ? fresh : matches
  const holds = shown.filter((r) => r.pending)
  const booked = shown.filter((r) => !r.pending)
  showList(booked)
  return (
    summary +
    (holds.length ? '<h3 class="dayHead">Vorgemerkt</h3>' + rows(holds) : '') +
    (booked.length || !holds.length ? ledger(booked) : '')
  )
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

function paymentDates(r) {
  const field = (label, d) =>
    '<dt>' + label + '</dt><dd>' + date(d, { dateStyle: 'medium' }) + '</dd>'
  const purchase = r.purchaseDate
    ? field('Kaufdatum', r.purchaseDate)
    : r.reservedOn
      ? field('Im Budget seit', r.reservedOn)
      : ''
  return (
    '<dl class="pendingFacts paymentDates">' +
    purchase +
    (r.pending
      ? r.noBookingEstimate
        ? '<dt>Voraussichtliche Buchung</dt><dd>Noch offen</dd>'
        : field('Voraussichtliche Buchung', r.date)
      : field('Buchungsdatum', r.date)) +
    '</dl>'
  )
}
const purposeText = (note) =>
  note
    ?.replace(/^(?:mandatereference:.*?,\s*creditorid:.*?,\s*)?remittanceinformation:\s*/is, '')
    .trim()
function paymentPurpose(note) {
  const purpose = purposeText(note)
  return purpose
    ? '<div class="txPurpose"><small>Verwendungszweck</small>' + esc(purpose) + '</div>'
    : ''
}

// The purpose without the reference number some banks put in front, such as
// "1234567890123/PP.1234.PP/."; dates, invoice and customer numbers after the text stay.
function shortPurpose(note) {
  const words = (purposeText(note) || '').split(/\s+/).filter(Boolean)
  while (words.length && /\d/.test(words[0])) words.shift()
  return words.length ? '<p class="txPurpose txShort">„' + esc(words.join(' ')) + '“</p>' : ''
}
// The booking date already stands in the header; other dates only show when they add something.
const extraDates = (r) => (r.pending || r.purchaseDate || r.reservedOn ? paymentDates(r) : '')
// What a month's bar is made of, for example "2 Buchungen: 4,50 € + 4,50 € = 9,00 €".
function monthDetail({ d, items, total }) {
  const when = date(d, { month: 'long', year: 'numeric' })
  if (!items.length) return when + ': keine Buchung'
  if (items.length === 1) return when + ': 1 Buchung · ' + fmt(total)
  const parts =
    items.length <= 4 ? items.map((item) => fmt(-item.amount)).join(' + ') + ' = ' : 'zusammen '
  return when + ': ' + items.length + ' Buchungen · ' + parts + fmt(total)
}
function spendingChart(data, first, selected) {
  const average = data.reduce((n, m) => n + m.total, 0) / (data.length - first)
  const max = Math.max(...data.map((m) => m.total))
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(max / 4)))
  const step = [1, 2, 2.5, 5, 10]
    .map((n) => unit * n)
    .find((n) => Number.isInteger(n) && n * 4 >= max)
  const ticks = Math.ceil(max / step)
  const height = (n) => (100 * n) / (ticks * step) + '%'
  const grid = Array.from(
    { length: ticks + 1 },
    (_, i) =>
      '<div style="bottom:' +
      height(i * step) +
      '"><span>' +
      ((i * step) / 100).toLocaleString('de-DE', { maximumFractionDigits: 2 }) +
      ' €</span></div>',
  ).join('')
  const columns = data
    .map((m, i) => {
      const { d, total } = m
      const detail = esc(monthDetail(m))
      return (
        '<span role="button" tabindex="0" aria-pressed="' +
        (i === selected) +
        '" aria-label="' +
        detail +
        '" data-detail="' +
        detail +
        '"><i style="height:' +
        height(total) +
        '"></i><small>' +
        date(d, { month: 'short' }).slice(0, 1) +
        (d.slice(5, 7) === '01' ? '<br>' + d.slice(0, 4) : '') +
        '</small></span>'
      )
    })
    .join('')
  return (
    '<div class="txBars' +
    (selected >= 0 ? ' chosen' : '') +
    '">' +
    grid +
    '<div class="txAverage" style="bottom:' +
    height(average) +
    '"></div>' +
    columns +
    '</div><p class="txMonth" aria-live="polite">' +
    esc(
      selected >= 0 ? monthDetail(data[selected]) : 'Tippe auf einen Monat für seine Buchungen.',
    ) +
    '</p><p>Ø ' +
    fmt(Math.round(average)) +
    ' pro Monat seit der ersten Ausgabe im Diagramm</p>'
  )
}

function merchantHistory(r) {
  const name = partnerName(r, app.data)
  const matches = app.data.rows.filter(
    (item) => !item.transfer && partnerName(item, app.data) === name,
  )
  const data = Array.from({ length: 12 }, (_, i) => {
    const d = month(app.today, i - 11, 1)
    const items = matches.filter((item) => item.date.startsWith(d.slice(0, 7)) && item.amount < 0)
    return { d, items, total: -sum(items) }
  })
  const first = data.findIndex((m) => m.total)
  // The month of the opened booking is selected, so its bar explains itself.
  const selected = data.findIndex((m) => m.items.includes(r))
  const bars = first < 0 || app.hidden ? '' : spendingChart(data, first, selected)
  return (
    '<div class="merchantTrend"><b>' +
    esc(name) +
    '</b>' +
    (bars ? '<small>Summe aller Ausgaben pro Monat</small>' : '') +
    bars +
    btn('merchantHistory', 'Alle Buchungen anzeigen (' + matches.length + ')', 'link') +
    '</div>'
  )
}
// Contracts this booking can be assigned to: same account, same direction, still running.
function contractChoices(r, c) {
  const assignments = {
    '': 'Automatisch' + (c && !r.contractId ? ' · ' + shopTitle(c) : ''),
    none: 'Nicht zuordnen',
  }
  for (const x of app.active)
    if (x.account === r.account && Math.sign(x.amount) === Math.sign(r.amount) && x.next)
      assignments[x.id] = shopTitle(x) + ' · ' + fmt(x.amount) + ' · ' + date(x.next)
  if (r.contractId && !assignments[r.contractId]) assignments[r.contractId] = 'Bisherige Zuordnung'
  return assignments
}
function bookingHeader(r) {
  const title = shopTitle(r)
  const brand = r.amount < 0 && !r.transfer && findShop(r, app.data)?.brand
  return (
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
  )
}
function bankDetails(r) {
  return (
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
  )
}
// The category to show and whether to offer confirming the automatic choice.
function categoryProposal(r) {
  const info = categoryInfo(r, app.data)
  const proposal = info.suggestion || info.cat
  return {
    automatic: r.cat ? category({ ...r, cat: '' }, app.data) : info.cat,
    proposal,
    suggested: !!info.suggestion,
    confirm:
      !r.cat &&
      !r.transfer &&
      app.data.mlEnabled !== false &&
      ![special.other, special.income, special.salary, special.refunds].includes(proposal),
  }
}
function categoryPanel(r, { automatic, suggested, confirm }) {
  return (
    '<div class="txCategory"><label><span>Zugeordnete Kategorie</span>' +
    categoryField('cat', r.cat || '', labelText(automatic) + ' (automatisch)', {
      transfer: true,
      auto: automatic,
    }) +
    '</label>' +
    '<div class="txHint"><small id="txSource" aria-live="polite">' +
    categoryHint(r) +
    '</small>' +
    (confirm
      ? btn(
          'acceptCategory',
          suggested ? 'Vorschlag übernehmen' : 'Kategorie stimmt',
          'acceptCategory',
        )
      : '') +
    '</div></div>'
  )
}
const toggle = (name, on, text) =>
  '<label class="check txToggle">' +
  text +
  '<input type="checkbox" name="' +
  name +
  '" ' +
  (on ? 'checked' : '') +
  '></label>'
function contractSummary(r, c) {
  if (r.contractId === 'none') return 'Keinem Vertrag zugeordnet'
  if (!c)
    return isTopUp(r) ? 'Guthabenaufladung · kein automatischer Vertrag' : 'Kein Vertrag erkannt'
  return (
    '<b>' +
    esc(shopTitle(c)) +
    '</b> · ' +
    (periods[c.interval] ? periods[c.interval] + ' · ' : '') +
    fmt(Math.abs(c.amount)) +
    (c.next
      ? '<small>Nächste Zahlung ' + date(c.next, { day: 'numeric', month: 'short' }) + '</small>'
      : '')
  )
}
// One line names the contract; "Ändern" opens the assignment and the interval.
function contractSection(r, c, k) {
  return (
    '<details class="txContractBox"><summary><span><small>Vertrag</small><span class="txContractLine">' +
    icon('repeat') +
    '<span>' +
    contractSummary(r, c) +
    '</span></span></span><span class="txChange">Ändern</span></summary><div class="txContractFields">' +
    '<label>Vertrag zuordnen' +
    pick('assignment', contractChoices(r, c), r.contractId || '') +
    '</label>' +
    cycleField(c, k) +
    '</div></details>'
  )
}
// Rarely used switches; they open by themselves when one is not in its usual state.
function moreOptions(r) {
  return (
    '<details class="txBank txMore"' +
    (r.transfer || r.noTraining ? ' open' : '') +
    '><summary>' +
    icon('settings') +
    'Weitere Optionen' +
    icon('down') +
    '</summary>' +
    toggle('remember', !r.noTraining, 'Für diesen Zahlungspartner lernen') +
    toggle('transfer', r.transfer, 'Umbuchung') +
    pairField(r) +
    '</details>'
  )
}
// The mirrored booking on another own account, changed together with this one.
// Shown while the switch is on, or when turning it off would leave the other side marked.
function pairField(r) {
  const p = counterpart(app.data, r)
  const info = p
    ? esc(account(p.account).name) + ' · ' + date(p.date) + ' · ' + signed(p.amount)
    : ''
  return (
    '<div class="txPair" data-paired="' +
    !!p?.transfer +
    '"' +
    (r.transfer ? '' : ' hidden') +
    '>' +
    (p
      ? '<small>Gegenbuchung · ' +
        info +
        '</small><label class="check"><input type="checkbox" name="pairTransfer" checked><span>Ebenfalls als Umbuchung markieren</span></label>'
      : '<small>Keine Gegenbuchung in deinen Konten gefunden. Das Geld kam von einem Konto außerhalb von Piepen oder ging dorthin.</small>') +
    '</div>'
  )
}
function memoField(r) {
  return (
    (r.memo ? '' : btn('addMemo', icon('plus') + 'Notiz hinzufügen', 'link txAddMemo')) +
    '<label class="txMemo"' +
    (r.memo ? '' : ' hidden') +
    '>Notiz<textarea name="memo" rows="2" maxlength="1000" placeholder="Eigene Notiz …">' +
    esc(r.memo || '') +
    '</textarea></label>'
  )
}
// A contract with a manual schedule is edited in its own dialog; otherwise the interval is here.
function cycleField(c, k) {
  if (c && app.data.plans[k]?.source)
    return btn('plan-' + app.active.indexOf(c), icon('contracts') + 'Vertrag bearbeiten')
  return (
    '<label class="txContract"><span>' +
    icon('contracts') +
    'Turnus</span>' +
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
  )
}
function saveBooking(i, r, k, f) {
  const item = { ...r }
  item.memo = f.memo.trim()
  if (f.assignment) item.contractId = f.assignment
  else delete item.contractId
  if (f.transfer && !r.transfer) f.cat = special.transfer
  if (!f.transfer && f.cat === special.transfer) f.cat = ''
  item.cat = f.cat
  item.noTransfer = !f.transfer && (r.noTransfer || r.transfer || !!f.cat)
  if (f.transfer) delete item.contractId
  const p = f.pairTransfer && counterpart(app.data, r)
  if (p && f.transfer) {
    p.cat = special.transfer
    p.noTransfer = false
    delete p.contractId
  } else if (p && r.transfer && p.transfer) {
    if (p.cat === special.transfer) p.cat = ''
    p.noTransfer = true
  }
  if (f.cat !== (r.cat || '')) {
    item.noTraining = !f.remember
    delete item.ml
    if (f.remember && f.cat !== special.transfer && r.cat !== special.transfer)
      learn(app.data, item, f.cat)
    if (app.demo && f.remember && f.cat !== special.transfer) {
      app.data.mlStats ??= {}
      app.data.mlStats.pending = (app.data.mlStats.pending || 0) + 1
    }
  }
  // The interval belongs to the contract, so it only changes with an unchanged assignment.
  if (
    f.assignment === (r.contractId || '') &&
    f.cycle !== undefined &&
    f.cycle !== String(app.data.cycles[k] ?? '') &&
    !app.data.plans[k]?.source
  ) {
    if (f.cycle === '' || f.cycle === '0') delete app.data.plans[k]
    if (f.cycle === '') delete app.data.cycles[k]
    else app.data.cycles[k] = +f.cycle
  }
  app.data.rows[i] = item
  return save('Buchung gespeichert')
}
// Keeps the transfer switch, category field and hint in step while the dialog is open.
function wireBookingDialog(r, { proposal, confirm }) {
  const transfer = $('input[name=transfer]')
  const pair = $('.txPair')
  // Turning the switch off offers to reset the other side only while it counts as a transfer.
  const showPair = () => {
    const off = !transfer.checked
    pair.hidden = off && (!r.transfer || pair.dataset.paired !== 'true')
    const text = pair.querySelector('label span')
    if (text)
      text.textContent = off
        ? 'Gegenbuchung ebenfalls zurücksetzen'
        : 'Ebenfalls als Umbuchung markieren'
  }
  transfer.onchange = () => {
    if (!transfer.checked && $('#cat').value === special.transfer) $('#cat').value = ''
    showPair()
  }
  showPair()
  const bars = dialog.querySelector('.txBars')
  const choose = (bar) => {
    if (!bar?.dataset.detail) return
    for (const other of bars.children)
      if (other.dataset.detail) other.setAttribute('aria-pressed', other === bar)
    bars.classList.add('chosen')
    dialog.querySelector('.txMonth').textContent = bar.dataset.detail
  }
  if (bars) {
    bars.onclick = (e) => choose(e.target.closest('[data-detail]'))
    bars.onkeydown = (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      e.preventDefault()
      choose(e.target.closest('[data-detail]'))
    }
  }
  const addMemo = $('[data-act=addMemo]')
  if (addMemo)
    addMemo.onclick = () => {
      addMemo.remove()
      $('.txMemo').hidden = false
      $('textarea[name=memo]').focus()
    }
  $('[data-act=merchantHistory]').onclick = () => {
    dialog.close()
    clearFilters()
    app.merchantFilter = partnerName(r, app.data)
    if (app.page === 'transactions') render()
    else location.hash = 'transactions'
    window.scrollTo(0, 0)
  }
  $('#cat').onchange = ({ target }) => {
    transfer.checked = target.value === special.transfer
    showPair()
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
// With back, the dialog was opened from another one and leads there again, also after saving.
export function edit(i, back) {
  const r = app.data.rows[i]
  if (!r) return
  const c = app.active.find((x) => x.rows.includes(r))
  const k = c?.id || cycleKey({ ...r, name: partnerName(r, app.data) })
  const proposal = categoryProposal(r)
  modal(
    'Buchung bearbeiten',
    (back ? btn('bookingBack', icon('back') + back.label, 'link settingsBack') : '') +
      bookingHeader(r) +
      shortPurpose(r.note) +
      extraDates(r) +
      categoryPanel(r, proposal) +
      contractSection(r, c, k) +
      memoField(r) +
      merchantHistory(r) +
      moreOptions(r) +
      bankDetails(r),
    async (f) => {
      await saveBooking(i, r, k, f)
      back?.open()
    },
  )
  if (back) $('[data-act="bookingBack"]').onclick = back.open
  wireBookingDialog(r, proposal)
  markSeen(r)
}

// A skipped occurrence is reversible and never edits the underlying contract.
function pendingAction(r) {
  return (
    'hold-' +
    pendingRows(app.data, app.today).findIndex(
      (p) =>
        p.account === r.account &&
        p.bankId === r.bankId &&
        p.date === (r.originalDate || r.date) &&
        p.amount === r.amount &&
        p.name === r.name &&
        p.note === r.note,
    )
  )
}
// Pending entries cannot be edited yet, so the dialog only shows what the bank reported.
// It reuses the layout of the transaction dialog, which also wraps long references.
export function pendingDialog(index) {
  const r = pendingRows(app.data, app.today)[index]
  if (!r) return
  const title = shopTitle(r)
  const brand = r.amount < 0 && findShop(r, app.data)?.brand
  modal(
    'Vorgemerkt',
    '<div class="txSummary">' +
      shopBadge(title, brand) +
      '<div><strong>' +
      esc(title) +
      '</strong><small>' +
      date(budgetDate(r), { day: 'numeric', month: 'short', year: 'numeric' }) +
      ' · ' +
      esc(account(r.account).name) +
      '</small></div><b class="' +
      (r.amount > 0 ? 'green' : '') +
      '">' +
      (app.hidden ? fmt(r.amount) : signed(r.amount)) +
      '</b></div>' +
      paymentPurpose(r.note) +
      paymentDates(r) +
      '<p class="pendingNote">' +
      icon('clock') +
      '<span>Die Bank meldet diesen Umsatz vorläufig. Betrag und Datum können sich noch ändern. Bearbeiten kannst du ihn, sobald er gebucht ist.</span></p>' +
      '<dl class="pendingFacts"><dt>Kategorie</dt><dd>' +
      esc(labelText(category(r, app.data))) +
      '</dd></dl>' +
      '<details class="txBank"><summary>' +
      icon('list') +
      'Bankdaten & Verwendungszweck' +
      icon('down') +
      '</summary><dl><dt>Originalname</dt><dd>' +
      esc(r.name) +
      '</dd>' +
      (r.note ? '<dt>Verwendungszweck</dt><dd>' + esc(r.note) + '</dd>' : '') +
      '</dl></details>',
  )
}
export function paymentRows(items, showDate = true) {
  return items
    .map((r) => {
      const index = app.active.findIndex((c) => c.id === r.id)
      const status = r.pending
        ? 'Vorgemerkt'
        : r.excluded
          ? 'Ausgeschlossen'
          : r.overdue
            ? 'Überfällig'
            : r.date === app.today
              ? 'Heute fällig'
              : 'Ausstehend'
      return (
        '<div class="paymentItem">' +
        btn(
          r.pending ? pendingAction(r) : 'payment-' + index + '-' + r.date,
          shopLine(r) +
            '<small class="' +
            (r.overdue && !r.excluded ? 'latePayment' : '') +
            '">' +
            status +
            (showDate ? ' · ' + date(r.pending ? budgetDate(r) : r.date) : '') +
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
      '<p>' +
      esc(c.reason) +
      ' · ' +
      periods[c.interval] +
      ' · ' +
      c.rows.length +
      ' Buchungen' +
      (c.uncertainty ? ' · Betrag unsicher' : '') +
      (c.direction ? ' · Bankarbeitstage berücksichtigt' : '') +
      '</p>' +
      btn('plan-' + index, icon('contracts') + 'Vertrag bearbeiten') +
      '<p>Die Änderung gilt nur für diesen Termin in der Verfügbarkeitsrechnung, der Prognose und dem Vertragskalender. Gebuchte Umsätze bleiben erhalten.</p>',
    () => {
      setPaymentExcluded(app.data, event, !event.excluded)
      return save(event.excluded ? 'Termin wieder berücksichtigt' : 'Termin ausgeschlossen')
    },
    action,
  )
}
