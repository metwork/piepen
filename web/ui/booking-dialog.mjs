// The window of one booking: its category, its contract, its other side and what the bank says.
import { isTopUp } from '../../shared/contract-groups.mjs'
import {
  counterpart,
  looseId,
  otherSide,
  payeeName,
  pendingRows,
  rowKey,
  special,
} from '../../shared/engine.mjs'
import { t } from '../../shared/language.mjs'
import { cardDate } from '../../shared/purchases.mjs'
import { categoryProposal, categoryRow, wireCategory } from './booking-category.mjs'
import {
  choiceSaver,
  contractsAfter,
  createAssignment,
  writeBooking,
  writePending,
} from './booking-changes.mjs'
import { merchantHistory, wireChart } from './booking-chart.mjs'
import { itemHeader, longDate, shortPurpose } from './bookings.mjs'
import { dueState, periods } from './contract-lines.mjs'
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
  saveButton,
  signed,
  toggle,
} from './dom.mjs'
import { render } from './screens.mjs'
import { letters, shopTitle } from './shops.mjs'
import { account, app, contractIdOf, holdKey, keepData } from './state.mjs'
import { waitForSaving } from './sync.mjs'
import { clearFilters } from './transactions.mjs'
import { markSeen } from './unseen.mjs'

// Dates that say more than the one in the header.
function otherDates(r) {
  if (r.pending)
    return fact(
      t('Booking'),
      r.noBookingEstimate ? t('Still open') : t('Probably {day}', { day: longDate(r.date) }),
    )
  if (r.purchaseDate && r.purchaseDate !== r.date)
    return fact(t('Purchase date'), longDate(r.purchaseDate))
  if (r.reservedOn && r.reservedOn !== r.date)
    return fact(t('Reservation'), t('Since {day}', { day: longDate(r.reservedOn) }))
  return ''
}
// A very long purpose starts with its first words. The button shows the rest in place.
function purposeFact(note) {
  const text = shortPurpose(note)
  if (!text) return ''
  if (text.length <= 240) return fact(t('Reference|short'), '<span>' + esc(text) + '</span>')
  const start = text.slice(0, 160).replace(/\s\S*$/, '')
  return fact(
    t('Reference|short'),
    '<span>' +
      esc(start) +
      '<span hidden>' +
      esc(text.slice(start.length)) +
      '</span> ' +
      btn('wholePurpose', t('… more'), 'link') +
      '</span>',
  )
}
// Contracts this booking can be assigned to: same account, same direction, still running.
function contractChoices(r, c) {
  const assignments = {
    '': t('Automatic') + (c && !r.contractId ? ' · ' + shopTitle(c) : ''),
    none: t('Don’t assign'),
  }
  if (!c && !contractIdOf(r) && r.amount && !app.data.refunds?.has(r))
    assignments[createAssignment] = t('Create new contract')
  for (const x of app.active)
    if (x.account === r.account && Math.sign(x.amount) === Math.sign(r.amount) && x.next)
      assignments[x.id] = shopTitle(x) + ' · ' + fmt(x.amount) + ' · ' + date(x.next)
  if (r.contractId && !assignments[r.contractId])
    assignments[r.contractId] = t('Previous assignment')
  return assignments
}
const bookingHeader = (r) => itemHeader(r, longDate(r.pending ? cardDate(r) : r.date))
// Who paid whom. The account of the booking is always one of the two.
function parties(r) {
  const { account: id, name, iban } = otherSide(app.data, r)
  const number = iban && '<small>' + grouped(iban) + '</small>'
  const other =
    esc(id ? account(id).name : name) + number || '<i>' + t('Not stated by the bank') + '</i>'
  const own = esc(account(r.account).name)
  const [from, to] = r.amount < 0 ? [own, other] : [other, own]
  return fact(t('From'), from) + fact(t('To'), to)
}
const bankFacts = (r) => parties(r) + purposeFact(r.note) + otherDates(r)
// What the bank delivered beyond these lines: the untouched purpose and the merchant code.
function bankData(r) {
  const words = (r.note || '').split(/\s+/).join(' ').trim()
  const note = words === shortPurpose(r.note) ? '' : r.note
  if (!note && !r.mcc) return ''
  return (
    '<dl class="txBox txRaw">' +
    (note ? '<dt>' + t('Original reference') + '</dt><dd>' + esc(note) + '</dd>' : '') +
    (r.mcc ? '<dt>' + t('Merchant code (MCC)') + '</dt><dd>' + esc(r.mcc) + '</dd>' : '') +
    '</dl>'
  )
}
const foldedBox = (symbol, title, content) =>
  '<details class="txMore"><summary>' +
  icon(symbol) +
  title +
  icon('down') +
  '</summary>' +
  content +
  '</details>'
// The other side of a transfer. The line leads there, and the switch below it decides whether
// that booking changes along with this one.
function pairRow(p) {
  const label = '<span>' + t('Matching transaction') + '</span>'
  if (!p)
    return (
      '<div class="txPair"><div class="txRow">' +
      label +
      '<span><i>' +
      t('None in your accounts') +
      '</i></span></div></div>'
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
        signed(p.amount) +
        '</small></span>' +
        icon('right'),
      'txRow',
    ) +
    toggle(
      'pairTransfer',
      true,
      '<span>' +
        t('Also for the matching transaction') +
        '<small aria-live="polite"></small></span>',
    ) +
    '</div>'
  )
}
// Name and amount of the contract only stand here when the header does not say them already.
function contractSummary(r, c) {
  if (!c)
    return (
      (contractIdOf(r)
        ? '<i>' + t('Currently not active') + '</i>'
        : '<i>' + t('None|contract') + '</i>') +
      (isTopUp(r) && r.contractId !== 'none' ? '<small>' + t('Top-up') + '</small>' : '')
    )
  const named = !letters(shopTitle(r)).includes(letters(shopTitle(c)))
  const rhythm = periods()[c.interval]
  const details = [
    named && rhythm,
    c.next && dueState(c, { named: true }),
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
    '<details class="txContractBox"><summary class="txRow"><span>' +
    t('Contract') +
    '</span><span>' +
    contractSummary(r, c) +
    '</span>' +
    icon('down') +
    '</summary><div class="txContractFields"><label class="txRow"><span>' +
    t('Assignment') +
    '</span>' +
    pick('assignment', contractChoices(r, c), r.contractId || '') +
    '</label>' +
    cycleField(c, k) +
    '</div></details>'
  )
}
// Rarely used switches and what else the bank delivered.
const moreOptions = (r) =>
  foldedBox(
    'settings',
    t('More options'),
    '<div class="txBox">' + toggle('transfer', r.transfer, t('Transfer')) + '</div>' + bankData(r),
  )
function memoRow(memo) {
  return (
    '<label class="txRow txMemo"><span>' +
    t('Note') +
    '</span>' +
    (memo ? '' : btn('addMemo', t('Add'), 'link')) +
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
      '<div class="txRow"><span>' +
      t('Interval') +
      '</span>' +
      btn('plan-' + app.active.indexOf(c), t('Edit contract')) +
      '</div>'
    )
  return (
    '<label class="txRow"><span>' +
    t('Interval') +
    '</span>' +
    pick(
      'cycle',
      {
        '': t('Automatic') + (c && !c.manual ? ' · ' + periods()[c.interval] : ''),
        0: t('Not a contract'),
        ...periods(),
      },
      String(app.data.cycles[k] ?? ''),
    ) +
    '</label>'
  )
}
// A new contract needs an explicit interval. Switching back restores the original choices.
function wireNewContract({ assignment, cycle, transfer }) {
  if (!cycle || ![...assignment.options].some((o) => o.value === createAssignment)) return () => {}
  const summary = $('.txContractBox summary span:nth-child(2)')
  const original = summary.innerHTML
  const options = [...cycle.options]
  const initial = cycle.value
  const previous = assignment.value
  cycle.oninvalid = () => {
    $('.txContractBox').open = true
  }
  return () => {
    if (transfer.checked && assignment.value === createAssignment) assignment.value = previous
    const creating = assignment.value === createAssignment
    if (creating !== cycle.required) {
      cycle.required = creating
      if (creating) {
        const selected = cycle.value
        cycle.replaceChildren(
          new Option(t('Choose interval'), ''),
          ...options.filter((o) => +o.value > 0),
        )
        cycle.value = +selected > 0 ? selected : ''
      } else {
        cycle.replaceChildren(...options)
        cycle.value = initial
        summary.innerHTML = original
      }
    }
    if (creating)
      summary.textContent = [t('New contract'), periods()[cycle.value]].filter(Boolean).join(' · ')
  }
}
// The line of the contract once the choices are saved, because it can be another one then. The link
// below it still leads to the one the window was opened with, as long as there is one.
function showContract(r, k) {
  if (!r) return dialog.close()
  const c = app.active.find((x) => x.rows.includes(r))
  $('.txContractBox summary span:nth-child(2)').innerHTML = contractSummary(r, c)
  const link = $('.txContractFields [data-act^=plan-]')
  if (!link) return
  const place = app.active.findIndex((x) => x.id === k)
  link.dataset.act = 'plan-' + place
  link.hidden = place < 0
}
// What the window says at the moment it is saved. The button waits for the next change then.
function choicesIn(form) {
  saveButton(form).hidden = true
  return Object.fromEntries(new FormData(form))
}
// Each choice in the window of a booking is saved right away. Only the note and the contract wait for
// the button, which appears with their first change.
function saveAtOnce(form, r, store) {
  saveButton(form).hidden = true
  form.oninput = form.onchange = ({ type, target }) => {
    if (
      target.closest('.txMemo, .txContractFields') ||
      form.elements.assignment?.value === createAssignment
    )
      return offerSaving(target)
    // Before another category is chosen, who follows only matters for the button that confirms it.
    const chosen = form.elements.cat.value !== (r.cat || '')
    if (type === 'change' && (chosen || !target.closest('.txOthers'))) store()
  }
  waitForSaving(form, '[data-act=bookingBack], [data-act=openPair], [data-act^=plan-]')
}
// Keeps all lines in step with the choices while the dialog is open.
function wireBookingDialog(form, r, p, k, proposal, { left, opened }) {
  const memo = $('textarea[name=memo]')
  const cat = $('#cat')
  const transfer = $('input[name=transfer]')
  const both = $('input[name=pairTransfer]')
  const { assignment, cycle } = form.elements
  const showInterval = wireNewContract(form.elements)
  // A click into the note counts as a change, so the window does not jump while somebody types.
  memo.onclick = form.onchange
  const situation = () => {
    const choices = {
      transfer: transfer.checked,
      assignment: assignment.value,
      cycle: cycle?.value,
    }
    const contractOf = contractsAfter(r, k, choices)
    return {
      transfer: transfer.checked,
      contractOf,
      contractId: contractOf.get(r),
      ends: cycle?.value === '0',
    }
  }
  const showCategory = wireCategory(r, proposal, { left, opened, situation })
  const update = () => {
    showInterval()
    showCategory()
    const off = !transfer.checked
    // Transfers belong to no contract.
    $('.txContractBox').hidden = !off
    // A former transfer still names its other side, because that one would change along.
    $('.txPair').hidden = off && !(r.transfer && p)
    if (!p) return
    $('.txPair .txToggle').hidden = !off && p.transfer
    $('.txPair .txToggle small').textContent = !both.checked
      ? t('Only this transaction')
      : off
        ? t('Both are no longer a transfer')
        : t('Both are a transfer')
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
  wireChart()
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
}
// Where a booking stands by now, because saving replaces all of them. "before" are the ones it comes
// from. Of several that look the same, the second is still the second.
function placeNow(r, before) {
  const key = rowKey(r)
  const places = (rows) => [...rows.keys()].filter((i) => rowKey(rows[i]) === key)
  return places(app.data.rows)[places(before).indexOf(before.indexOf(r))]
}
// With back, the dialog was opened from another one and leads there again, also after saving.
// The note can differ from the saved one if it was typed before looking at another booking.
export function edit(i, back, memo) {
  const { rows } = app.data
  const r = rows[i]
  if (!r) return dialog.close()
  const saved = r.memo || ''
  memo ??= saved
  const c = app.active.find((x) => x.rows.includes(r))
  const k = c?.id || contractIdOf(r) || looseId(app.data, r, app.active)
  const p = counterpart(app.data, r)
  const proposal = categoryProposal(r)
  const { chart = '', others } = merchantHistory(r)
  const left = new Set()
  const opened = keepData()
  const store = choiceSaver({
    opened,
    write: (s) => writeBooking(s, r, k, choicesIn(form), left),
    redraw: () => edit(placeNow(r, rows), back, form.elements.memo.value),
  })
  // First what can be changed, then what the bank says.
  const form = modal(
    t('Transaction'),
    (back ? backLink('bookingBack', back.label) : '') +
      bookingHeader(r) +
      '<div class="txBox">' +
      categoryRow(r, proposal) +
      pairRow(p) +
      contractRow(r, c, k) +
      memoRow(memo) +
      '</div><dl class="txBox txFacts">' +
      bankFacts(r) +
      (others ? fact(t('History'), others) : '') +
      '</dl>' +
      chart +
      moreOptions(r),
    () => store(back?.open),
  )
  if (back) $('[data-act="bookingBack"]').onclick = () => back.open()
  saveAtOnce(form, r, () => store(() => showContract(app.data.rows[placeNow(r, rows)], k)))
  wireBookingDialog(form, r, p, k, proposal, { left, opened })
  if (memo !== saved) saveButton(form).hidden = false
  if (p) $('[data-act="openPair"]').onclick = () => openPair(r, p, rows, back)
  markSeen(r)
}
// The way back finds this window as it was left. After something was saved for the other side it is
// built anew, because the choices in it may no longer fit. Only the typed note stays.
function openPair(r, p, rows, back) {
  // Each side leads to the other one, so they would pile up.
  if (back?.row && rowKey(back.row) === rowKey(p)) return back.open()
  const form = dialog.querySelector('form')
  const before = app.data
  edit(placeNow(p, rows), {
    label: t('Back to transaction'),
    row: r,
    open: () =>
      app.data === before
        ? dialog.replaceChildren(form)
        : edit(placeNow(r, rows), back, form.elements.memo.value),
  })
}
// What the bank has reserved. Everything but the category is only settled once it is booked.
export function pendingDialog(index, back) {
  const r = pendingRows(app.data, app.today)[index]
  if (!r) return dialog.close()
  const contractId = contractIdOf(r)
  const proposal = categoryProposal(r)
  const left = new Set()
  const more = bankData(r)
  const opened = keepData()
  const store = choiceSaver({
    opened,
    write: (s) => writePending(s, index, choicesIn(form), left),
    redraw() {
      const now = pendingRows(app.data, app.today).map(holdKey)
      pendingDialog(now.indexOf(holdKey(r)), back)
    },
  })
  const form = modal(
    t('Pending'),
    (back ? backLink('bookingBack', back.label) : '') +
      bookingHeader(r) +
      '<div class="txBox">' +
      categoryRow(r, proposal) +
      '</div><dl class="txBox txFacts">' +
      bankFacts(r) +
      '</dl><p class="pendingNote">' +
      icon('clock') +
      '<span>' +
      t(
        'The bank has reported this transaction provisionally. Amount and date can still change. Apart from the category, you can edit it once it is booked.',
      ) +
      '</span></p>' +
      (more && foldedBox('list', t('Bank data'), more)),
    () => store(back?.open),
  )
  if (back) $('[data-act="bookingBack"]').onclick = () => back.open()
  saveAtOnce(form, r, () => store(() => {}))
  const situation = () => ({ transfer: false, contractId, contractOf: app.contractOf })
  const showCategory = wireCategory(r, proposal, { left, opened, situation })
  $('#cat').onchange = showCategory
  showCategory()
}
