import { isTopUp } from '../../shared/contract-groups.mjs'
import { bankNotice } from '../../shared/contracts.mjs'
import { budgetDate } from '../../shared/purchases.mjs'
import { special } from '../../shared/engine.mjs'
import { isExample, needsReview } from '../../shared/classifier.mjs'
import {
  beginContract,
  bookingContracts,
  category,
  categoryInfo,
  counterpart,
  looseId,
  month,
  otherSide,
  payeeName,
  day,
  dayGroups,
  dropContract,
  learn,
  parentOf,
  paymentContracts,
  payments,
  pendingRows,
  setPaymentExcluded,
  setTransfer,
  sum,
  unnamed,
  withGroupCache,
} from '../../shared/engine.mjs'
import { payee } from '../../shared/payment-services.mjs'
import { matchesSearch } from '../../shared/search.mjs'
import { accountChoices, byKind, kindKey } from './account-order.mjs'
export { accountChoices, byKind, kindKey }
import { categoryField, setAutomatic } from './category-picker.mjs'
import { bookingBadge, labelText, paint, shopLine, shopTitle } from './categories.mjs'
import { dueState } from './contract-dialog.mjs'
import { periods } from './contracts.mjs'
import {
  $,
  backLink,
  btn,
  date,
  dialog,
  esc,
  fact,
  fmt,
  grouped,
  icon,
  modal,
  offerSaving,
  pick,
  signed,
} from './dom.mjs'
import { plural } from './figures.mjs'
import { account, app, contractIdOf, holdKey } from './state.mjs'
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

// What Piepen knows about the category of a booking, including the one of its contract.
const bookingInfo = (r) => categoryInfo(r, app.data, contractIdOf(r))
const bookingCategory = (r) => bookingInfo(r).cat

export function rows(list, showDate = true) {
  return (
    list
      .map((r) => {
        const cat = bookingCategory(r)
        return btn(
          r.pending ? pendingAction(r) : 'edit-' + app.data.rows.indexOf(r),
          shopLine(r, r.pending ? '' : newDot(r)) +
            (app.active.some((c) => c.rows.includes(r)) ? icon('repeat') : '') +
            '<small><i class="catdot" style="background:' +
            paint(cat) +
            '"></i>' +
            esc(labelText(cat)) +
            (r.pending ? ' · Vorgemerkt' : '') +
            (app.page === 'transactions' ? ' · ' + esc(account(r.account).name) : '') +
            '</small></span>' +
            (showDate
              ? '<time>' +
                (r.date === app.today ? 'Heute' : date(r.pending ? budgetDate(r) : r.date)) +
                '</time>'
              : '') +
            '<b class="' +
            (r.amount > 0 ? 'green' : '') +
            '">' +
            signedAmount(r) +
            '</b>',
          'row',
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
          rows(g.rows, false),
      )
      .join('') +
    (remaining ? btn('moreRows', 'Weitere Buchungen anzeigen (' + remaining + ')', 'moreRows') : '')
  )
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

const ofPartner = (name) => (r) => payeeName(r, app.data) === name
function partnerTitle(name) {
  const r = app.data.rows.find(ofPartner(name))
  return r ? shopTitle(r) : name
}
export function filtered() {
  const selection = app.expenseSelection
  const selected = selection ? new Set(selection.find()) : null
  const heldKeys = new Set([...(selected || [])].filter((r) => r.pending).map(holdKey))
  const matches = [...pendingRows(app.data, app.today), ...app.data.rows].filter(
    (r) =>
      (app.data.showNotices || !bankNotice(r)) &&
      (!app.merchantFilter || ofPartner(app.merchantFilter)(r)) &&
      (!app.reviewOnly || (!r.pending && needsReview(r, app.data, contractIdOf(r)))) &&
      (!app.accountFilter ||
        r.account === app.accountFilter ||
        app.accountFilter === kindKey(account(r.account))) &&
      (selected
        ? selected.has(r) || (r.pending && heldKeys.has(holdKey(r)))
        : !app.filter ||
          bookingCategory(r) === app.filter ||
          parentOf(app.data, bookingCategory(r)) === app.filter) &&
      matchesSearch(r, [shopTitle(r), r.name, r.note || '', r.memo || ''].join(' '), app.query),
  )
  const narrowed = app.merchantFilter || app.reviewOnly || selected
  const fresh = narrowed ? [] : matches.filter((r) => !r.pending && isNew(r))
  const summary = app.merchantFilter
    ? '<div class="expenseFilter"><span>' +
      esc(partnerTitle(app.merchantFilter)) +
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

// Where the category comes from without a choice for this booking.
const automaticInfo = (r, contractId) =>
  categoryInfo({ ...r, cat: '', transfer: false }, app.data, contractId)
function categoryHint(r, contractId) {
  const info = automaticInfo(r, contractId)
  if (info.contract) return 'Kategorie des Vertrags'
  if (info.file) return 'Aus Finanzguru'
  if (info.shop)
    return 'Händler erkannt' + (info.match === shopTitle(r) ? '' : ' · ' + esc(info.match))
  if (info.mcc) return 'Händlercode der Bank'
  if (info.model) return 'Lokales Modell · Modellwert ' + Math.round(100 * info.score) + ' %'
  if (info.suggestion)
    return 'Modellvorschlag · ' + esc(info.suggestion) + ' (' + Math.round(100 * info.score) + ' %)'
  if (info.confirmed) return 'Von dir bestätigt'
  if (info.learned) return 'Aus deiner Korrektur gelernt'
  if (!info.match) return 'Keine passende Regel gefunden'
  const term =
    info.term && info.term.toLowerCase() !== info.match.toLowerCase() ? ' → ' + esc(info.term) : ''
  return 'Erkannt an „' + esc(info.match) + '“' + term
}

export const longDate = (d) => date(d, { day: 'numeric', month: 'short', year: 'numeric' })
export const signedAmount = (r) => (app.hidden ? fmt(0) : signed(r.amount))

// Dates that say more than the one in the header.
function otherDates(r) {
  if (r.pending)
    return fact(
      'Buchung',
      r.noBookingEstimate ? 'Noch offen' : 'Voraussichtlich ' + longDate(r.date),
    )
  if (r.purchaseDate && r.purchaseDate !== r.date)
    return fact('Kaufdatum', longDate(r.purchaseDate))
  if (r.reservedOn && r.reservedOn !== r.date)
    return fact('Im Budget', 'Seit ' + longDate(r.reservedOn))
  return ''
}
// The purpose without the long reference number some banks put in front, such as
// "1234567890123/PP.1234.PP/.". Dates, invoice and customer numbers stay.
function shortPurpose(note) {
  const words = (note || '')
    .replace(/^(?:mandatereference:.*?,\s*creditorid:.*?,\s*)?remittanceinformation:\s*/is, '')
    .trim()
    .split(/\s+/)
  const first = words.findIndex((word) => !/\d{12}/.test(word))
  const text = words.slice(Math.max(first, 0)).join(' ')
  // PayPal can leave out the shop. The words around it say nothing alone.
  return /[^\s\p{P}]/u.test(text.replace(/\bihr einkauf bei\b|\bpp\.\d+\.pp\b/gi, '')) ? text : ''
}
// A very long purpose starts with its first words. The button shows the rest in place.
function purposeFact(note) {
  const text = shortPurpose(note)
  if (!text) return ''
  if (text.length <= 240) return fact('Zweck', '<span>' + esc(text) + '</span>')
  const start = text.slice(0, 160).replace(/\s\S*$/, '')
  return fact(
    'Zweck',
    '<span>' +
      esc(start) +
      '<span hidden>' +
      esc(text.slice(start.length)) +
      '</span> ' +
      btn('wholePurpose', '… mehr', 'link') +
      '</span>',
  )
}
// What a month's bar is made of, for example "Dezember: 4,50 € + 4,50 € = 9,00 €".
function monthDetail({ d, items, total }) {
  const parts =
    items.length > 4
      ? items.length + ' Buchungen · '
      : items.length > 1
        ? items.map((item) => fmt(Math.abs(item.amount))).join(' + ') + ' = '
        : ''
  return date(d, { month: 'long' }) + ': ' + (items.length ? parts + fmt(total) : 'keine Buchung')
}
function monthChart(data, { income, first, selected, others }) {
  // Income mostly comes once a month. Until then the current month would only lower the average.
  const waiting = income && !data.at(-1).total
  // The average of a single month would only repeat its bar.
  const months = data.length - first - (waiting ? 1 : 0)
  const average = months > 1 && data.reduce((n, m) => n + m.total, 0) / months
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
    '<div class="txBox merchantTrend"><div class="trendLine"><b>' +
    (income ? 'Einnahmen' : 'Ausgaben') +
    ' pro Monat</b>' +
    (average
      ? '<small>Ø ' +
        fmt(Math.round(average)) +
        ' seit ' +
        date(data[first].d, { month: 'long' }) +
        '</small>'
      : '') +
    '</div><div class="txBars' +
    (selected >= 0 ? ' chosen' : '') +
    '">' +
    grid +
    (average ? '<div class="txAverage" style="bottom:' + height(average) + '"></div>' : '') +
    columns +
    '</div><div class="trendLine"><b class="txMonth" aria-live="polite">' +
    esc(
      selected >= 0 ? monthDetail(data[selected]) : 'Tippe auf einen Monat für seine Buchungen.',
    ) +
    '</b>' +
    others +
    '</div></div>'
  )
}

// What this partner paid or got over twelve months, in the direction of this booking. Without
// anything to draw only the way to the other bookings is left, and transfers have neither.
function merchantHistory(r) {
  if (r.transfer) return {}
  const same = ofPartner(payeeName(r, app.data))
  const income = r.amount > 0
  const matches = app.data.rows.filter((item) => !item.transfer && same(item))
  const data = Array.from({ length: 12 }, (_, i) => {
    const d = month(app.today, i - 11, 1)
    const items = matches.filter(
      (item) => item.date.startsWith(d.slice(0, 7)) && (income ? item.amount > 0 : item.amount < 0),
    )
    return { d, items, total: Math.abs(sum(items)) }
  })
  const first = data.findIndex((m) => m.total)
  // The month of the opened booking is selected, so its bar explains itself.
  const selected = data.findIndex((m) => m.items.includes(r))
  const others =
    matches.length > 1
      ? btn('merchantHistory', 'Alle ' + matches.length + ' Buchungen', 'link')
      : '<small>Einzige Buchung</small>'
  return first < 0 || app.hidden
    ? { others }
    : { chart: monthChart(data, { income, first, selected, others }) }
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
// The top of a window about one booking, payment or contract.
export function itemHeader(r, note, title = shopTitle(r)) {
  return (
    '<div class="txSummary">' +
    bookingBadge(r, title) +
    '<div><strong>' +
    esc(title) +
    '</strong><small>' +
    note +
    '</small></div>' +
    '<b class="' +
    (r.amount > 0 ? 'green' : '') +
    '">' +
    signedAmount(r) +
    '</b></div>'
  )
}
const bookingHeader = (r) => itemHeader(r, longDate(r.pending ? budgetDate(r) : r.date))
// Who paid whom. The account of the booking is always one of the two.
function parties(r) {
  const { account: id, name, iban } = otherSide(app.data, r)
  const number = iban && '<small>' + grouped(iban) + '</small>'
  const other = esc(id ? account(id).name : name) + number || '<i>Keine Angabe der Bank</i>'
  const own = esc(account(r.account).name)
  const [from, to] = r.amount < 0 ? [own, other] : [other, own]
  return fact('Von', from) + fact('An', to)
}
const bankFacts = (r) => parties(r) + purposeFact(r.note) + otherDates(r)
// What the bank delivered beyond these lines: the untouched purpose and the merchant code.
function bankData(r) {
  const words = (r.note || '').split(/\s+/).join(' ').trim()
  const note = words === shortPurpose(r.note) ? '' : r.note
  if (!note && !r.mcc) return ''
  return (
    '<dl class="txBox txRaw">' +
    (note ? '<dt>Verwendungszweck im Original</dt><dd>' + esc(note) + '</dd>' : '') +
    (r.mcc ? '<dt>Händlercode (MCC)</dt><dd>' + esc(r.mcc) + '</dd>' : '') +
    '</dl>'
  )
}
const fold = (symbol, title, content) =>
  '<details class="txMore"><summary>' +
  icon(symbol) +
  title +
  icon('down') +
  '</summary>' +
  content +
  '</details>'
// The category to show and whether to offer confirming the automatic choice. That goes for every
// booking to check, and for the others if the model can learn from them.
function categoryProposal(r) {
  const info = bookingInfo(r)
  const proposal = info.suggestion || info.cat
  const automatic = !r.cat && !r.transfer && !info.contract && app.data.mlEnabled !== false
  return {
    proposal,
    suggested: !!info.suggestion,
    confirm: automatic && (isExample(proposal) || needsReview(r, app.data, contractIdOf(r))),
  }
}
const toggle = (name, on, text) =>
  '<label class="check txToggle">' +
  text +
  '<input type="checkbox" name="' +
  name +
  '" ' +
  (on ? 'checked' : '') +
  '></label>'
// The dialog fills in the reason and the reach of a new category once it is wired.
function categoryRow(r, { suggested, confirm }) {
  return (
    '<div class="txCategory"><label class="txRow"><span>Kategorie</span>' +
    categoryField('cat', r.cat || '', '', { transfer: true, plain: true }) +
    '</label><div class="txHint"><small id="txSource" aria-live="polite"></small>' +
    (confirm ? btn('acceptCategory', suggested ? 'Übernehmen' : 'Stimmt', 'acceptCategory') : '') +
    '</div><div class="txOthers">' +
    toggle(
      'remember',
      true,
      '<span>' + esc(followers(r)) + '<small aria-live="polite"></small></span>',
    ) +
    '</div></div>'
  )
}
function followers(r, reach, confirming) {
  if (reach !== 'contract' && !payee(r, app.data)) {
    const others = 'andere ' + shopTitle(r).replace(' ', '-') + '-Buchungen ohne Händler'
    return confirming ? 'Auch ' + others + ' bestätigen' : 'Auch für ' + others
  }
  const group =
    reach === 'contract'
      ? 'dieses Vertrags'
      : r.name === unnamed
        ? 'ohne Namen'
        : 'von ' + shopTitle(r)
  return confirming ? 'Auch andere ' + group + ' bestätigen' : 'Auch für andere Buchungen ' + group
}
// Which other bookings can follow a new category: those of the contract, or without one those of
// the partner. Transfers have none. Going back to the automatic category only reaches others if
// there is a rule for the partner to forget.
function reachOf(r, cat, contractId) {
  if (cat === (r.cat || '') || [cat, r.cat].includes(special.transfer)) return ''
  const agreed = app.data.plans[contractId]?.cat
  if (contractId && cat) return cat === agreed ? '' : 'contract'
  // Confirming dues must not turn the donations to the same payee into dues, or vice versa.
  const info = automaticInfo(r, contractId)
  if (info.byWording && info.cat === cat) return ''
  return cat || info.learned ? 'partner' : ''
}
// Lets the others follow, in the data or in a copy of it.
function spread(s, r, cat, contractId) {
  const reach = reachOf(r, cat, contractId)
  if (reach === 'contract') s.plans[contractId] = { ...s.plans[contractId], cat }
  else if (reach) learn(s, r, cat)
}
function withFollowers(r, cat, contractId) {
  const { tags, plans } = app.data
  const data = { ...app.data, tags: { __proto__: null, ...tags }, plans: { ...plans } }
  spread(data, r, cat, contractId)
  return data
}
// The category this booking gets without a choice of the user.
function automaticCategory(r, others, contractId) {
  const data = others ? withFollowers(r, '', contractId) : app.data
  return category({ ...r, cat: '', transfer: false }, data, contractId)
}
// How many other bookings a choice changes: their category, or whether they still need a check.
function othersReached(r, cat, contractOf) {
  const data = withFollowers(r, cat, contractOf.get(r))
  const state = (x, s, contracts) => {
    const contractId = contracts.get(x)
    return category(x, s, contractId) + needsReview(x, s, contractId)
  }
  return app.data.rows.filter(
    (x) => x !== r && state(x, data, contractOf) !== state(x, app.data, app.contractOf),
  ).length
}
// The other side of a transfer. The line leads there, and the switch below it decides whether
// that booking changes along with this one.
function pairRow(p) {
  const label = '<span>Gegenbuchung</span>'
  if (!p)
    return (
      '<div class="txPair"><div class="txRow">' +
      label +
      '<span><i>Keine in deinen Konten</i></span></div></div>'
    )
  return (
    '<div class="txPair">' +
    btn(
      'openPair',
      label +
        '<span><b>' +
        esc(account(p.account).name) +
        '</b><small>' +
        date(p.date) +
        ' · ' +
        signedAmount(p) +
        '</small></span>' +
        icon('right'),
      'txRow',
    ) +
    toggle(
      'pairTransfer',
      true,
      '<span>Auch für die Gegenbuchung<small aria-live="polite"></small></span>',
    ) +
    '</div>'
  )
}
// Names are compared without spaces, signs and capitals.
export const letters = (name) => name.toLowerCase().replace(/[^\p{L}\d]/gu, '')
// Name and amount of the contract only stand here when the header does not say them already.
function contractSummary(r, c) {
  if (!c)
    return (
      (contractIdOf(r) ? '<i>Zurzeit nicht aktiv</i>' : '<i>Keiner</i>') +
      (isTopUp(r) && r.contractId !== 'none' ? '<small>Guthabenaufladung</small>' : '')
    )
  const named = !letters(shopTitle(r)).includes(letters(shopTitle(c)))
  const rhythm = periods[c.interval]
  const details = [
    named && rhythm,
    c.next && dueState(c, { usual: 'Nächste Zahlung ' }),
    c.next && Math.abs(c.amount) !== Math.abs(r.amount) && fmt(Math.abs(c.amount)),
  ].filter(Boolean)
  return (
    '<b>' +
    esc(named || !rhythm ? shopTitle(c) : rhythm) +
    '</b>' +
    (details.length ? '<small>' + details.join(' · ') + '</small>' : '')
  )
}
// One line names the contract and opens the assignment and the interval.
function contractRow(r, c, k) {
  return (
    '<details class="txContractBox"><summary class="txRow"><span>Vertrag</span><span>' +
    contractSummary(r, c) +
    '</span>' +
    icon('down') +
    '</summary><div class="txContractFields"><label class="txRow"><span>Zuordnung</span>' +
    pick('assignment', contractChoices(r, c), r.contractId || '') +
    '</label>' +
    cycleField(c, k) +
    '</div></details>'
  )
}
// Rarely used switches and what else the bank delivered.
const moreOptions = (r) =>
  fold(
    'settings',
    'Weitere Optionen',
    '<div class="txBox">' + toggle('transfer', r.transfer, 'Umbuchung') + '</div>' + bankData(r),
  )
function memoRow(memo) {
  return (
    '<label class="txRow txMemo"><span>Notiz</span>' +
    (memo ? '' : btn('addMemo', 'Hinzufügen', 'link')) +
    '<textarea name="memo" rows="2" maxlength="1000"' +
    (memo ? '' : ' hidden') +
    '>' +
    esc(memo) +
    '</textarea></label>'
  )
}
// A contract with a manual schedule is edited in its own dialog; otherwise the interval is here.
function cycleField(c, k) {
  if (c && app.data.plans[k]?.source)
    return (
      '<div class="txRow"><span>Turnus</span>' +
      btn('plan-' + app.active.indexOf(c), 'Vertrag bearbeiten') +
      '</div>'
    )
  return (
    '<label class="txRow"><span>Turnus</span>' +
    pick(
      'cycle',
      {
        '': 'Automatisch' + (c && !c.manual ? ' · ' + periods[c.interval] : ''),
        0: 'Kein Vertrag',
        ...periods,
      },
      String(app.data.cycles[k] ?? ''),
    ) +
    '</label>'
  )
}
const sameAssignment = (r, f) => f.assignment === (r.contractId || '')
// The interval belongs to the contract, so it only changes with an unchanged assignment.
const newInterval = (r, k, f) =>
  sameAssignment(r, f) &&
  f.cycle !== undefined &&
  f.cycle !== String(app.data.cycles[k] ?? '') &&
  !app.data.plans[k]?.source
// Puts assignment and interval into the data or into a copy of it.
function writeContract(s, item, r, k, f) {
  if (f.assignment && !f.transfer) item.contractId = f.assignment
  else delete item.contractId
  if (!newInterval(r, k, f)) return
  if (f.cycle === '0')
    dropContract(
      s,
      k,
      s.rows.filter((x) => app.contractOf.get(x === item ? r : x) === k),
      app.today,
    )
  else if (f.cycle && (contractIdOf(r) || app.active.some((c) => c.id === k)))
    s.cycles[k] = +f.cycle
  else if (f.cycle) beginContract(s, k, item, +f.cycle, app.today)
  else {
    // Piepen finds the interval itself again. Only the category stays.
    const { cat } = s.plans[k] || {}
    delete s.cycles[k]
    delete s.plans[k]
    if (cat) s.plans[k] = { cat }
  }
}
// The contract of each booking once this one is saved. Payments that become no contract any more
// keep their category, so they still count as one here.
function contractsAfter(r, k, { cycle, ...f }) {
  if (cycle !== '0') f.cycle = cycle
  const item = { ...r, transfer: !!f.transfer, cat: r.transfer ? '' : r.cat }
  const moved = item.transfer !== !!r.transfer || !sameAssignment(r, f)
  if (!moved && !newInterval(r, k, f)) return app.contractOf
  const { cycles, plans, rows } = app.data
  const s = { ...app.data, cycles: { ...cycles }, plans: { ...plans } }
  s.rows = rows.map((x) => (x === r ? item : x))
  writeContract(s, item, r, k, f)
  const contractOf = withGroupCache(() =>
    bookingContracts(s, app.today, paymentContracts(s, app.today)),
  )
  return contractOf.set(r, contractOf.get(item))
}
function saveBooking(i, r, k, f) {
  const item = { ...r }
  item.memo = f.memo.trim()
  if (f.transfer && !r.transfer) f.cat = special.transfer
  if (!f.transfer && f.cat === special.transfer) f.cat = ''
  item.cat = f.cat
  item.noTransfer = !f.transfer && (r.noTransfer || r.transfer || !!f.cat)
  const contractId = contractsAfter(r, k, f).get(r)
  // Both answers are kept. Otherwise Piepen would pair or part the two again on its own.
  const p = counterpart(app.data, r)
  if (p && (f.transfer ? !p.transfer : r.transfer))
    setTransfer(p, f.pairTransfer ? f.transfer : p.transfer)
  if (f.cat !== (r.cat || '')) {
    item.noTraining = !f.remember
    delete item.ml
    if (f.remember) spread(app.data, r, f.cat, contractId)
    // It follows the contract like the others, also when that one gets another category later.
    if (f.cat && f.cat === app.data.plans[contractId]?.cat) item.cat = ''
    else if (app.demo && f.remember && (!f.cat || isExample(f.cat))) {
      app.data.mlStats ??= {}
      app.data.mlStats.pending = (app.data.mlStats.pending || 0) + 1
    }
  }
  app.data.rows[i] = item
  writeContract(app.data, item, r, k, f)
  return save('Buchung gespeichert')
}
// Keeps all lines in step with the choices while the dialog is open.
function wireBookingDialog(r, p, k, { proposal, confirm }) {
  const form = dialog.querySelector('form')
  const memo = $('textarea[name=memo]')
  const cat = $('#cat')
  const others = $('input[name=remember]')
  const transfer = $('input[name=transfer]')
  const both = $('input[name=pairTransfer]')
  const { assignment, cycle } = form.elements
  form.querySelector(':scope > .primary').hidden = true
  // A click into the note counts as a change, so the window does not jump while somebody types.
  // Which others follow is no change by itself.
  const used = ({ target }) => {
    if (target !== others) offerSaving(target)
  }
  form.oninput = form.onchange = memo.onclick = used
  let decided = false
  // The category line always shows what saving leads to.
  const update = () => {
    const off = !transfer.checked
    const changed = cat.value !== (r.cat || '') || off === !!r.transfer
    const found = !off && !cat.value
    const contractOf = contractsAfter(r, k, {
      transfer: !off,
      assignment: assignment.value,
      cycle: cycle?.value,
    })
    const contractId = contractOf.get(r)
    const agreed = !!app.data.plans[contractId]?.cat
    // Without a choice, the switch belongs to the button that confirms the automatic category.
    const confirming = confirm && !agreed && !changed
    const choice = confirming ? proposal : cat.value
    const reach = reachOf(r, choice, contractId)
    // Bookings that name no shop can be anything, so they only follow when the user says so.
    if (!decided) others.checked = !r.noTraining && (reach !== 'partner' || !!payee(r, app.data))
    setAutomatic('cat', found ? special.transfer : automaticCategory(r, others.checked, contractId))
    // A choice of the user and a transfer speak for themselves.
    const reason = changed && !agreed ? 'Automatische Zuordnung' : categoryHint(r, contractId)
    const hint = off && !cat.value ? reason : ''
    $('#txSource').innerHTML = hint
    $('.txHint').hidden = !hint
    if (confirm) $('[data-act=acceptCategory]').hidden = agreed
    const count = reach ? othersReached(r, choice, contractOf) : 0
    const later = reach && (reach !== 'contract' || cycle?.value !== '0')
    $('.txOthers').hidden = !count && !(later && changed)
    $('.txOthers span').firstChild.data = followers(r, reach, confirming && !isExample(proposal))
    $('.txOthers small').textContent = !others.checked
      ? 'Nur diese Buchung'
      : !count
        ? 'Alle künftigen'
        : count + ' weitere' + (later ? ' und alle künftigen' : '')
    // Transfers belong to no contract.
    $('.txContractBox').hidden = !off
    // A former transfer still names its other side, because that one would change along.
    $('.txPair').hidden = off && !(r.transfer && p)
    if (!p) return
    $('.txPair .txToggle').hidden = !off && p.transfer
    $('.txPair .txToggle small').textContent = !both.checked
      ? 'Nur diese Buchung'
      : off
        ? 'Beide sind keine Umbuchung mehr'
        : 'Beide sind eine Umbuchung'
  }
  others.onchange = () => {
    decided = true
    update()
  }
  assignment.onchange = update
  if (cycle) cycle.onchange = update
  if (p) both.onchange = update
  transfer.onchange = () => {
    // Back in its first position the switch also brings back the first category.
    if (transfer.checked === !!r.transfer) cat.value = r.cat || ''
    else cat.value = transfer.checked ? special.transfer : ''
    update()
    // The switch is at the end of the window and what it changes at the top.
    $('.txCategory').scrollIntoView({ block: 'nearest' })
  }
  cat.onchange = () => {
    transfer.checked = cat.value === special.transfer
    update()
  }
  update()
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
      memo.hidden = false
      memo.focus()
      offerSaving(memo)
    }
  const link = $('[data-act=merchantHistory]')
  if (link)
    link.onclick = () => {
      dialog.close()
      clearFilters()
      app.merchantFilter = payeeName(r, app.data)
      if (app.page === 'transactions') render()
      else location.hash = 'transactions'
      window.scrollTo(0, 0)
    }
  if (confirm)
    $('[data-act=acceptCategory]').onclick = () => {
      cat.value = proposal
      form.requestSubmit()
    }
}
// With back, the dialog was opened from another one and leads there again, also after saving.
// The note can differ from the saved one if it was typed before looking at another booking.
export function edit(i, back, memo) {
  const r = app.data.rows[i]
  if (!r) return
  const saved = r.memo || ''
  memo ??= saved
  const c = app.active.find((x) => x.rows.includes(r))
  const k = c?.id || contractIdOf(r) || looseId(app.data, r, app.active)
  const p = counterpart(app.data, r)
  const proposal = categoryProposal(r)
  const { chart = '', others } = merchantHistory(r)
  // First what can be changed, then what the bank says.
  modal(
    'Buchung',
    (back ? backLink('bookingBack', back.label) : '') +
      bookingHeader(r) +
      '<div class="txBox">' +
      categoryRow(r, proposal) +
      pairRow(p) +
      contractRow(r, c, k) +
      memoRow(memo) +
      '</div><dl class="txBox txFacts">' +
      bankFacts(r) +
      (others ? fact('Verlauf', others) : '') +
      '</dl>' +
      chart +
      moreOptions(r),
    async (f) => {
      await saveBooking(i, r, k, f)
      back?.open(true)
    },
  )
  if (back) $('[data-act="bookingBack"]').onclick = () => back.open()
  wireBookingDialog(r, p, k, proposal)
  if (memo !== saved) dialog.querySelector('form > .primary').hidden = false
  if (p) $('[data-act="openPair"]').onclick = () => openPair(r, p, back)
  markSeen(r)
}
// The way back finds this window as it was left. After saving the other side it is built anew,
// because the choices in it may no longer fit. Only the typed note stays.
function openPair(r, p, back) {
  // Each side leads to the other one, so they would pile up.
  if (back?.row === p) return back.open()
  const form = dialog.querySelector('form')
  edit(app.data.rows.indexOf(p), {
    label: 'Zurück zur Buchung',
    row: r,
    open: (saved) =>
      saved
        ? edit(app.data.rows.indexOf(r), back, form.elements.memo.value)
        : dialog.replaceChildren(form),
  })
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
  const cat = bookingCategory(r)
  const more = bankData(r)
  modal(
    'Vorgemerkt',
    bookingHeader(r) +
      '<dl class="txBox txFacts">' +
      fact(
        'Kategorie',
        '<i class="catdot" style="background:' + paint(cat) + '"></i>' + esc(labelText(cat)),
      ) +
      bankFacts(r) +
      '</dl><p class="pendingNote">' +
      icon('clock') +
      '<span>Die Bank meldet diesen Umsatz vorläufig. Betrag und Datum können sich noch ändern. Bearbeiten kannst du ihn, sobald er gebucht ist.</span></p>' +
      (more && fold('list', 'Bankdaten', more)),
  )
}
// Only what is special about a payment is named. The day of the week helps where the list is a
// calendar.
export function paymentRows(items, { weekday = false } = {}) {
  const format = { ...(weekday && { weekday: 'short' }), day: 'numeric', month: 'short' }
  return items
    .map((r) => {
      const index = app.active.findIndex((c) => c.id === r.id)
      const due = r.pending ? budgetDate(r) : r.date
      const state = r.pending
        ? 'Vorgemerkt'
        : r.excluded
          ? 'Ausgeschlossen'
          : r.overdue && 'Überfällig'
      return (
        '<div class="paymentItem">' +
        btn(
          r.pending ? pendingAction(r) : 'payment-' + index + '-' + r.date,
          shopLine(r) +
            '<small class="' +
            (r.overdue && !r.excluded ? 'latePayment' : '') +
            '">' +
            (state ? state + ' · ' : '') +
            (due === app.today ? 'Heute' : date(due, format)) +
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
  const effect = (planned) =>
    planned ? 'Zählt in „Verfügbar“ und Prognose mit' : 'Zählt nicht mit. Der Vertrag läuft weiter.'
  const last = c.rows[0]
  const form = modal(
    event.overdue && !event.excluded ? 'Überfällige Zahlung' : 'Erwartete Zahlung',
    itemHeader(c, date(due, { weekday: 'long', day: 'numeric', month: 'long' })) +
      '<div class="txBox"><div class="txRow"><span>Konto</span><b>' +
      esc(account(c.account).name) +
      '</b></div><div class="txPair">' +
      btn(
        'plan-' + index,
        '<span>Vertrag</span><span><b>' +
          periods[c.interval] +
          '</b><small>' +
          (last ? 'Zuletzt am ' + date(last.date) : 'Noch keine Buchung') +
          '</small></span>' +
          icon('right'),
        'txRow',
      ) +
      '</div>' +
      toggle(
        'planned',
        !event.excluded,
        '<span>Diesen Termin einplanen<small aria-live="polite">' +
          effect(!event.excluded) +
          '</small></span>',
      ) +
      '</div>',
    ({ planned }) => {
      setPaymentExcluded(app.data, event, !planned)
      return save(planned ? 'Termin eingeplant' : 'Termin ausgelassen')
    },
  )
  form.querySelector(':scope > .primary').hidden = true
  form.elements.planned.onchange = ({ target }) => {
    form.querySelector('.txToggle small').textContent = effect(target.checked)
    offerSaving(target)
  }
}
