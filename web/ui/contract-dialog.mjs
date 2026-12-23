// The window of one contract: its next payment, everything that can be changed and its bookings.
import { contractName, recognitionInfo } from '../../shared/contracts.mjs'
import { distance } from '../../shared/dates.mjs'
import {
  category,
  cents,
  cycleKey,
  day,
  dropContract,
  partnerName,
  paymentContracts,
  paymentKey,
  rowKey,
  setContract,
  unnamed,
  withGroupCache,
} from '../../shared/engine.mjs'
import { findShop } from '../../shared/merchants.mjs'
import { matchesSearch } from '../../shared/search.mjs'
import { labelText, shopBadge, shopTitle } from './categories.mjs'
import { categoryField, setAutomatic } from './category-picker.mjs'
import { periods } from './contracts.mjs'
import {
  btn,
  date,
  dialog,
  esc,
  field,
  fmt,
  icon,
  modal,
  money,
  notice,
  options,
  pick,
  quick,
} from './dom.mjs'
import { account, app, bookingsOf } from './state.mjs'
import { save } from './sync.mjs'
import { edit, letters, longDate, offerSaving, signedAmount } from './transactions.mjs'

// What is special about the next date, if anything, and what the last day of a contract means.
export const dueState = (c) =>
  app.data.excludedPayments?.includes(paymentKey(c))
    ? 'Ausgeschlossen am '
    : c.next < app.today
      ? 'Überfällig seit '
      : ''
export const endState = (c) => (c.end < app.today ? 'Beendet am ' : 'Gekündigt zum ')

// The year only stands where the date would be ambiguous without it.
const nearDate = (d) =>
  date(d, {
    day: 'numeric',
    month: 'short',
    ...(Math.abs(distance(app.today, d)) > 330 && { year: 'numeric' }),
  })
function dueText(c) {
  if (c.next) return (dueState(c) || 'Nächste Zahlung ') + nearDate(c.next)
  return c.end ? endState(c) + nearDate(c.end) : 'Noch nicht eingeplant'
}

export function rejectContract(c) {
  if (!c || app.data.plans[c.id]?.source) return
  dropContract(app.data, c.id, bookingsOf(c.id))
  return save((c.manual ? 'Vertrag entfernt' : 'Kein Vertrag') + ' · Buchungen bleiben erhalten')
}
function deleteContract(c) {
  dropContract(app.data, c.id, bookingsOf(c.id))
  for (const r of app.data.rows) if (r.contractId === c.id) delete r.contractId
  if (!c.rows.length) delete app.data.cycles[c.id]
  return save('Vertrag gelöscht')
}
// Nothing brings the settings of a contract back, so this asks first.
function removeContract(c, form) {
  const [verb, remove] = app.data.plans[c.id]?.source
    ? ['löschen', deleteContract]
    : ['entfernen', rejectContract]
  const top = dialog.scrollTop
  modal(
    'Vertrag ' + verb + '?',
    btn('contractBack', icon('back') + 'Zurück zum Vertrag', 'link settingsBack') +
      '<p>Die Planung entfällt. Alle bisherigen Buchungen bleiben erhalten.</p>',
    () => remove(c),
    verb[0].toUpperCase() + verb.slice(1),
  )
  dialog.querySelector('[data-act=contractBack]').onclick = () => {
    dialog.replaceChildren(form)
    dialog.scrollTop = top
  }
}

// A contract entered by hand, for example before its first payment.
export function newContract() {
  if (!app.data.accounts.length) return notice('Bitte zuerst unter Konten eine Bank verbinden.')
  modal(
    'Vertrag hinzufügen',
    field('Empfänger oder Absender', 'partner', '', 'required maxlength="120"') +
      field('Anzeigename (optional)', 'title', '', 'maxlength="120"') +
      '<label>Konto' +
      pick('account', options(app.data.accounts)) +
      '</label><label>Richtung' +
      pick('direction', directions) +
      '</label>' +
      field('Betrag in €', 'planned', '', 'required inputmode="decimal"') +
      field('Erste Zahlung', 'start', day(app.today, 1), 'required type="date" ' + anyDay) +
      '<label>Turnus' +
      pick('interval', periods) +
      '</label><label>Kategorie' +
      categoryField('planCat', '', 'Automatisch') +
      '</label>' +
      field('Vertragsende (optional)', 'end', '', 'type="date" ' + anyDay) +
      '<small>Letzter Vertragstag einschließlich. Ohne Datum läuft der Vertrag weiter.</small>' +
      '<p>Buchungen mit gleichem Partner, Konto und gleicher Richtung zählen zu diesem Vertrag. Der Kontostand bleibt unverändert.</p>',
    (f) => {
      setContract(app.data, undefined, manualContract(f, f.title.trim()))
      return save('Vertrag gespeichert')
    },
  )
}
const partnerLabel = (income) => (income ? 'Absender' : 'Empfänger')
const anyDay = 'min="1900-01-01" max="9998-12-31"'
const directions = { out: 'Ausgabe', in: 'Einnahme' }
function manualContract(f, title) {
  if (!f.partner.trim())
    throw Error('Bitte den ' + partnerLabel(f.direction === 'in') + ' angeben.')
  const amount = f.planned.trim() && Math.abs(cents(f.planned))
  if (!amount) throw Error('Bitte einen Betrag größer als null angeben.')
  if (!f.start) throw Error('Bitte die erste Zahlung angeben.')
  return {
    name: f.partner,
    account: f.account,
    amount: f.direction === 'in' ? amount : -amount,
    start: f.start,
    end: f.end,
    interval: +f.interval,
    cat: f.planCat,
    title,
  }
}

const line = (label, value) => '<div class="txRow"><span>' + label + '</span>' + value + '</div>'
const choice = (label, control, hint = '') =>
  '<label class="txRow"><span>' +
  label +
  '</span>' +
  control +
  (hint && '<small>' + hint + '</small>') +
  '</label>'
// Something to type on a plain line. The pencil shows that it can be changed.
const typed = (name, value, extra) =>
  '<span class="pick"><input name="' +
  name +
  '" value="' +
  esc(value) +
  '" autocomplete="off" ' +
  extra +
  '>' +
  icon('pencil') +
  '</span>'
// Hidden amounts only show while somebody types.
const amountField = (value, extra = '') =>
  typed('planned', value, 'inputmode="decimal" ' + (app.hidden ? 'class="veiled" ' : '') + extra)

const badge = (c, name) => shopBadge(name, c.amount < 0 && findShop(c, app.data)?.brand)
// Tapping the name turns it into a field. Empty it stands for the automatic name. The pencil comes
// first and is placed at the end by the styles, otherwise Chrome may break the line before it.
function contractHeader(c, title, automatic) {
  const name = shopTitle(c)
  return (
    '<div class="txSummary contractHead">' +
    badge(c, name) +
    '<div><strong><button type="button" data-act="rename" title="Namen ändern"><span>' +
    icon('pencil') +
    esc(name) +
    '</span></button></strong><small aria-live="polite">' +
    dueText(c) +
    '</small></div><b class="' +
    (c.amount > 0 ? 'green' : '') +
    '">' +
    signedAmount(c) +
    '</b><input name="title" aria-label="Name des Vertrags" autocomplete="off" maxlength="200" value="' +
    esc(title) +
    '" placeholder="' +
    esc(automatic) +
    '" hidden></div>'
  )
}
function contractQuestion(c) {
  const reasons = [recognitionInfo(c).reason, c.recognition && c.recognition + '.'].filter(Boolean)
  return (
    '<div class="txBox contractAsk"><b>Ist das ein Vertrag?</b><p>' +
    esc(reasons.join(' ')) +
    '</p><div class="pairActions">' +
    btn('rejectPlan', 'Kein Vertrag') +
    btn('confirmPlan', icon('check') + 'Bestätigen') +
    '</div></div>'
  )
}
// Left empty it is the automatic amount, which stands in the header.
const amountLine = (plan, amount) =>
  choice('Betrag', amountField(amount, plan.source ? '' : 'placeholder="Automatisch"'))
const automaticDay = (dom) => 'Automatisch' + (dom ? ' · ' + dom + '.' : '')
// The day of all payments. A contract entered by hand takes it from the first one.
function dayLine(c, plan, value) {
  if (plan.source)
    return choice(
      'Erste Zahlung',
      '<span class="pick"><input type="date" name="start" value="' +
        esc(value.start) +
        '" ' +
        anyDay +
        '></span>',
      'Weitere folgen am gleichen Tag.',
    )
  // With a fixed day the automatic one is unknown.
  const days = { 0: automaticDay(!plan.dom && c.dom) }
  for (let n = 1; n <= 31; n++) days[n] = n + '.'
  return choice('Tag im Monat', pick('dom', days, value.dom))
}
const endLine = (end) =>
  '<div class="txRow"><span>Vertragsende</span>' +
  btn('addEnd', 'Eintragen', 'link') +
  '<span class="contractEnd"><input type="date" name="end" aria-label="Vertragsende" value="' +
  esc(end) +
  '" ' +
  anyDay +
  '>' +
  quick('clearEnd', 'Vertragsende entfernen', 'close') +
  '<small>Danach plant Piepen keine Zahlung mehr ein.</small></span></div>'
// Whether Piepen assigns the booking to the contract on its own. Older contracts are known by the
// name of the bank, newer ones by the merchant.
function belongs(r, c) {
  const key = (x) => cycleKey({ ...x, name: partnerName(x, app.data) })
  const { source } = app.data.plans[c.id] || {}
  if (source) return key(r) === key(source)
  return [key(r), cycleKey(r)].some((id) => c.id.startsWith(id))
}
const partnerOf = (c) =>
  (app.data.plans[c.id]?.source || c.rows.find((r) => belongs(r, c)) || c.rows[0]).name
// Whose payments these are. For a detected contract the bookings say so.
function detectedParties(c) {
  const name = partnerOf(c)
  const [shown, given] = [shopTitle(c), name].map(letters)
  // The partner as the bank calls them, unless the name in the header says so already.
  const known = name === unnamed || shown.includes(given) || given.includes(shown)
  return (
    line('Konto', '<b>' + esc(account(c.account).name) + '</b>') +
    (known ? '' : line(partnerLabel(c.amount > 0), '<b>' + esc(name) + '</b>'))
  )
}
const chosenParties = (c, value) =>
  choice('Konto', pick('account', options(app.data.accounts), value.account)) +
  choice(
    partnerLabel(value.direction === 'in'),
    typed('partner', value.partner, 'maxlength="120"'),
    'So wie bei der Bank. Daran erkennt Piepen die Buchungen.',
  ) +
  // The bookings of a contract tell its direction.
  (c.rows.length
    ? '<input type="hidden" name="direction" value="' + value.direction + '">'
    : choice('Richtung', pick('direction', directions, value.direction)))
const bookingBox = (open) =>
  '<details class="contractBookings"' +
  (open ? ' open' : '') +
  '><summary class="txRow"><span>Buchungen</span><span class="contractCount"></span>' +
  icon('down') +
  '</summary><div class="contractList"></div><div class="contractLinks">' +
  btn('addBooking', icon('plus') + 'Buchung hinzufügen', 'link') +
  btn('olderBookings', '', 'link') +
  '</div><div class="contractAdd" hidden>' +
  '<input id="contractSearch" type="search" autocomplete="off" placeholder="Name, Betrag, Datum …" aria-label="Buchungen zum Hinzufügen suchen">' +
  '<div class="contractList"></div></div></details>'

const removal = (label) =>
  '<div class="txBox"><div class="contractRemove">' +
  btn('removePlan', label, 'link') +
  '<small>Piepen plant die Zahlung nicht mehr ein. Die Buchungen bleiben erhalten.</small></div></div>'

// The fields of the window with what is saved, in the form they have there.
const savedChoices = (c, plan) => ({
  title: shopTitle(c),
  planCat: plan.cat || '',
  planned: plan.amount ? money(plan.amount) : '',
  interval: String(c.interval),
  end: plan.end || '',
  ...(plan.source
    ? {
        partner: plan.source.name,
        account: plan.source.account,
        direction: plan.source.amount > 0 ? 'in' : 'out',
        start: plan.start,
      }
    : { dom: String(plan.dom || 0) }),
})

const newestFirst = (a, b) => b.date.localeCompare(a.date)
// One booking. The date opens it, the button beside it changes whether it belongs here.
function bookingLine(r, state, details) {
  const i = app.data.rows.indexOf(r)
  const [act, label, symbol, note] = {
    kept: ['drop', 'Aus dem Vertrag entfernen', 'close'],
    added: ['drop', 'Doch nicht hinzufügen', 'close', 'Wird hinzugefügt'],
    removed: ['restore', 'Doch behalten', 'plus', 'Wird entfernt'],
    candidate: ['take', 'Zum Vertrag hinzufügen', 'plus'],
  }[state]
  const text = details.filter(Boolean).join(' · ')
  return (
    '<div class="contractPayment" data-state="' +
    state +
    '"><button type="button" data-pay="open-' +
    i +
    '"><span>' +
    longDate(r.date) +
    (text && '<small>' + esc(text) + '</small>') +
    (note ? '<small class="paymentNote">' + note + '</small>' : '') +
    '</span><b>' +
    fmt(r.amount) +
    '</b></button><button type="button" class="gear" data-pay="' +
    act +
    '-' +
    i +
    '" aria-label="' +
    label +
    '" title="' +
    label +
    '">' +
    icon(symbol) +
    '</button></div>'
  )
}
// Bookings that could join the contract: same direction, not yet part of it.
function bookingCandidates(c, income, taken, query) {
  const owners = new Map()
  for (const x of [...app.active, ...app.suggestions])
    if (x.id !== c.id) for (const r of x.rows) owners.set(r, shopTitle(x))
  const partner = partnerOf(c).toLowerCase()
  const list = app.data.rows.filter(
    (r) =>
      r.amount &&
      r.amount > 0 === income &&
      !r.transfer &&
      r.date <= app.today &&
      !taken.has(r) &&
      (!query || matchesSearch(r, [r.name, r.note || '', r.memo || ''].join(' '), query)),
  )
  // Without a search the closest amounts of the same partner come first.
  const score = (r) =>
    (r.name.toLowerCase() === partner ? 0 : 1) * 1e9 +
    Math.abs(Math.abs(r.amount) - Math.abs(c.amount))
  list.sort(query ? newestFirst : (a, b) => score(a) - score(b))
  // Partner, account and the contract a booking belongs to so far stand on one line.
  return list.slice(0, query ? 20 : 6).map((r) => {
    const owner = owners.get(r)
    const details = [
      owner !== r.name && r.name,
      account(r.account).name,
      owner && 'Vertrag ' + owner,
    ]
    return bookingLine(r, 'candidate', details)
  })
}
function bookingSummary(rows) {
  if (!rows.length) return '<i>Keine</i>'
  const last = nearDate(rows[0].date)
  if (rows.length === 1) return '<b>Eine</b><small>Am ' + last + '</small>'
  const first = date(rows.at(-1).date, { month: 'short', year: 'numeric' })
  return '<b>' + rows.length + ' seit ' + first + '</b><small>Zuletzt ' + last + '</small>'
}

// Saving a booking replaces its row, so the ones chosen before are looked up again.
function currentRows(chosen = []) {
  const left = chosen.map(rowKey)
  return app.data.rows.filter((r) => {
    const i = left.length ? left.indexOf(rowKey(r)) : -1
    return i >= 0 && left.splice(i, 1)
  })
}

// The bookings of the contract. Changes to them only apply when the window is saved.
function bookingEditor(box, c, draft, { income, changed, open }) {
  const removed = new Set(currentRows(draft.removed).filter((r) => c.rows.includes(r)))
  const added = new Set(currentRows(draft.added).filter((r) => !c.rows.includes(r) && !r.transfer))
  // Remembered here, because a contract with another partner loses them while it is saved.
  const assigned = c.rows.filter((r) => r.contractId === c.id)
  const kept = () => c.rows.filter((r) => !removed.has(r))
  // Those of the contract after saving. Another partner or account can change them as well.
  let rows = [...kept(), ...added]
  let { all } = draft
  const [bookings, candidates] = box.querySelectorAll('.contractList')
  const search = box.querySelector('#contractSearch')
  const add = box.querySelector('[data-act=addBooking]')
  const older = box.querySelector('[data-act=olderBookings]')
  const partner = partnerOf(c)
  const other = (r) => r.name !== partner && !belongs(r, c) && r.name
  const draw = () => {
    const list = [...new Set([...c.rows, ...rows])].sort(newestFirst)
    // Whatever was added or removed stays in sight, however old it is.
    const latest = list.filter((r) => !added.has(r)).slice(0, 6)
    const shown = list.filter((r) => all || latest.includes(r) || added.has(r) || removed.has(r))
    const mixed = list.some((r) => r.account !== c.account)
    const state = (r) => (!rows.includes(r) ? 'removed' : c.rows.includes(r) ? 'kept' : 'added')
    bookings.innerHTML = shown
      .map((r) => bookingLine(r, state(r), [other(r), mixed && account(r.account).name]))
      .join('')
    box.querySelector('.contractCount').innerHTML = bookingSummary(
      list.filter((r) => rows.includes(r)),
    )
    older.hidden = shown.length === list.length
    older.textContent = list.length - shown.length + ' ältere'
    if (search.parentElement.hidden) return
    candidates.innerHTML =
      bookingCandidates(c, income(), new Set(list), search.value.trim()).join('') ||
      '<p>Keine passende Buchung gefunden.</p>'
  }
  box.onclick = (e) => {
    const target = e.target.closest('[data-pay]')
    if (!target) return
    const [act, index] = target.dataset.pay.split('-')
    if (act === 'open') return open(+index)
    const r = app.data.rows[index]
    const [undone, chosen] = act === 'drop' ? [added, removed] : [removed, added]
    if (!undone.delete(r)) chosen.add(r)
    changed(target)
    // The button that was used is gone, so its successor keeps the focus.
    box.querySelector('.gear[data-pay$="-' + index + '"]')?.focus({ preventScroll: true })
  }
  older.onclick = () => {
    all = true
    draw()
  }
  add.onclick = () => {
    const { hidden } = search.parentElement
    search.parentElement.hidden = !hidden
    add.ariaExpanded = hidden
    if (!hidden) return
    draw()
    // On touch devices the keyboard would cover the bookings to choose from.
    if (matchMedia('(pointer: fine)').matches) search.focus()
  }
  search.oninput = draw
  // Enter would save the contract.
  search.onkeydown = (e) => {
    if (e.key === 'Enter') e.preventDefault()
  }
  draw()
  return {
    show(after = [...kept(), ...added]) {
      rows = after
      draw()
    },
    // Merged contracts list the bookings of the other one last, whatever their date.
    newest: () =>
      [...kept().slice(0, 1), ...added].sort(
        (a, b) => app.data.rows.indexOf(a) - app.data.rows.indexOf(b),
      )[0],
    draft: () => ({ removed: [...removed], added: [...added], all }),
    touches: (r) => removed.has(r) || added.has(r),
    // Both also take a copy of the data with its rows in the same order.
    release(s) {
      for (const r of removed) {
        const row = s.rows[app.data.rows.indexOf(r)]
        // A booking taken from another partner goes back there, any other one leaves the series.
        if (assigned.includes(r) && !belongs(r, c)) delete row.contractId
        else row.contractId = 'none'
      }
    },
    assign(s, id) {
      for (const r of [...added, ...assigned])
        if (!removed.has(r) && r.amount > 0 === income())
          s.rows[app.data.rows.indexOf(r)].contractId = id
    },
  }
}

// With a draft the window takes up the choices it had before a booking was saved.
export function planForm(c, draft = {}) {
  const plan = app.data.plans[c.id] || {}
  const { source } = plan
  const saved = savedChoices(c, plan)
  const value = { ...saved, ...draft.values }
  // The name of the contract as long as nobody types another one.
  const nameBy = (r) => shopTitle({ ...r, name: contractName(r, plan, app.data) })
  const automatic = category(c.rows[0] || source, app.data)
  modal(
    'Vertrag',
    contractHeader(c, value.title, nameBy(c.rows[0] || source)) +
      (c.manual ? '' : contractQuestion(c)) +
      '<div class="txBox txPlain">' +
      choice(
        'Kategorie',
        categoryField('planCat', value.planCat, labelText(automatic) + ' (automatisch)', {
          auto: automatic,
          plain: true,
        }),
      ) +
      amountLine(plan, value.planned) +
      choice('Turnus', pick('interval', periods, value.interval)) +
      dayLine(c, plan, value) +
      endLine(value.end) +
      '</div><div class="txBox txPlain">' +
      (source ? chosenParties(c, value) : detectedParties(c)) +
      bookingBox(!!draft.values) +
      '</div>' +
      (c.manual ? removal(source ? 'Vertrag löschen' : 'Vertrag entfernen') : ''),
    (f) => {
      // On a copy first, so a mistake changes nothing.
      write(copy(), f)
      write(app.data, f)
      return save('Vertrag gespeichert')
    },
    c.manual ? 'Speichern' : 'Speichern und bestätigen',
  )

  const form = dialog.querySelector('form')
  const find = (act) => form.querySelector('[data-act=' + act + ']')
  const { title, planned, dom, end, direction } = form.elements
  const choices = () => Object.fromEntries(new FormData(form))
  const changes = () =>
    Object.fromEntries(Object.entries(choices()).filter(([name, v]) => v !== saved[name]))

  const income = () => (direction ? direction.value === 'in' : c.amount > 0)
  const bookings = bookingEditor(form.querySelector('.contractBookings'), c, draft, {
    income,
    changed: update,
    open: openBooking,
  })
  const copy = () => ({
    ...app.data,
    plans: { ...app.data.plans },
    cycles: { ...app.data.cycles },
    rows: app.data.rows.map((r) => (r.contractId === c.id || bookings.touches(r) ? { ...r } : r)),
  })
  // Puts the choices into the data or into a copy of it and returns the id of the contract.
  function write(s, f) {
    let { id } = c
    const own = f.title.trim()
    // Only a name that differs is kept, so a booking of another partner renames nothing.
    const titleBy = (r) => (own === nameBy(r) ? '' : own)
    bookings.release(s)
    if (source) id = setContract(s, id, manualContract(f, titleBy(source)))
    else {
      const newest = bookings.newest()
      const amount = f.planned.trim() && Math.abs(cents(f.planned))
      if (amount === 0)
        throw Error('Bitte einen Betrag größer als null angeben oder das Feld leeren.')
      if (!newest)
        throw Error(
          'Ein Vertrag braucht mindestens eine Buchung. ' +
            (c.manual
              ? 'Mit „Vertrag entfernen“ nimmst du ihn aus der Planung.'
              : 'Mit „Kein Vertrag“ lehnst du ihn ab.'),
        )
      s.plans[id] = {
        amount: amount || 0,
        end: f.end,
        dom: +f.dom,
        title: titleBy(newest),
        cat: f.planCat,
      }
      s.cycles[id] = +f.interval
    }
    bookings.assign(s, id)
    return id
  }
  // The header, the bookings and what is automatic always show what saving leads to.
  function showOutcome() {
    const s = copy()
    let id
    try {
      id = write(s, choices())
    } catch {
      return bookings.show() // Something is still missing.
    }
    const next = withGroupCache(() => paymentContracts(s, app.today)).find((x) => x.id === id)
    if (!next) return bookings.show()
    bookings.show(next.rows.map((r) => app.data.rows[s.rows.indexOf(r)]))
    const { title: own, source: partner } = s.plans[id]
    const name = own || shopTitle(next)
    find('rename').querySelector('span').lastChild.data = name
    form.querySelector('.contractHead > .logo').outerHTML = badge(next, name)
    form.querySelector('.contractHead small').textContent = dueText(next)
    setAutomatic('planCat', category(next.rows[0] || partner, s))
    if (dom?.value === '0') dom.options[0].text = automaticDay(next.dom)
    const amount = form.querySelector('.contractHead > b')
    amount.textContent = signedAmount(next)
    amount.className = next.amount > 0 ? 'green' : ''
  }
  function update(used) {
    offerSaving(used)
    // Shows how the amount was understood.
    try {
      planned.value &&= money(Math.abs(cents(planned.value)))
    } catch {}
    if (source)
      form.elements.partner.closest('label').firstChild.textContent = partnerLabel(income())
    showOutcome()
  }
  form.oninput = (e) => {
    if (e.target.name) offerSaving(e.target)
  }
  // A click into a field counts as a change, so the window does not jump while somebody types.
  form.onclick = (e) => {
    if (e.target.matches('input[name]')) offerSaving(e.target)
  }
  form.onchange = (e) => {
    if (e.target.name) update(e.target)
  }

  const showEnd = (shown) => {
    find('addEnd').hidden = shown
    end.parentElement.hidden = !shown
  }
  find('addEnd').onclick = () => {
    showEnd(true)
    end.focus()
    // Not every browser opens the calendar on its own.
    try {
      end.showPicker()
    } catch {}
    offerSaving(end)
  }
  find('clearEnd').onclick = () => {
    end.value = ''
    showEnd(false)
    find('addEnd').focus({ preventScroll: true })
    update(find('addEnd'))
  }
  const rename = () => {
    find('rename').hidden = true
    title.hidden = false
  }
  find('rename').onclick = () => {
    rename()
    title.value = find('rename').textContent
    title.focus()
    title.select()
    offerSaving(title)
  }
  if (!c.manual) {
    find('rejectPlan').onclick = () => rejectContract(c)
    find('confirmPlan').onclick = () => form.requestSubmit()
  } else find('removePlan').onclick = () => removeContract(c, form)

  // Leads back to this window as it was left. After something was saved the bookings are others,
  // so it is built anew and only takes over what was changed.
  function openBooking(index) {
    const before = app.active
    const top = dialog.scrollTop
    edit(index, {
      label: 'Zurück zum Vertrag',
      open() {
        if (app.active === before) dialog.replaceChildren(form)
        else {
          const known = [...app.active, ...app.suggestions, ...app.missing]
          const now = known.find((x) => x.id === c.id)
          if (!now) return dialog.close()
          planForm(now, { values: changes(), ...bookings.draft() })
        }
        dialog.scrollTop = top
      },
    })
  }

  showEnd(!!value.end)
  if (value.title !== saved.title) rename()
  form.querySelector(':scope > .primary').hidden = true
  const { removed, added } = bookings.draft()
  if (Object.keys(changes()).length || removed.length || added.length) update()
}
