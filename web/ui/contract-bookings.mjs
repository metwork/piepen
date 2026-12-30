// The bookings of a contract inside its window: which ones belong to it, which are left out and which
// could join.
import { cycleKey, partnerKey, rowKey } from '../../shared/engine.mjs'
import { t } from '../../shared/language.mjs'
import { serviceOf } from '../../shared/payment-services.mjs'
import { matchesSearch } from '../../shared/search.mjs'
import { longDate } from './bookings.mjs'
import { btn, date, esc, fmt, icon, nearDate } from './dom.mjs'
import { bookedName, shopTitle } from './shops.mjs'
import { account, app } from './state.mjs'

// A new contract has no id yet, so it brings its plan along.
export const planOf = (c) => c.plan || app.data.plans[c.id] || {}
// Whether Piepen assigns the booking to the contract on its own. Older contracts are known by the
// name of the bank, newer ones by the merchant.
function belongs(r, c) {
  const key = partnerKey(r, app.data)
  const { source } = planOf(c)
  if (source) return key === partnerKey(source, app.data)
  return [key, cycleKey(r)].some((id) => c.id.startsWith(id))
}
const partnerRow = (c) => c.rows.find((r) => belongs(r, c)) || planOf(c).source || c.rows[0]
export const partnerOf = (c) => partnerRow(c).name
// The partner as the bank calls them. Behind a payment service that is the shop.
const nameOf = (r) => (serviceOf(r.name) ? shopTitle(r) : bookedName(r))

export const bookingBox = (open) =>
  '<details class="contractBookings"' +
  (open ? ' open' : '') +
  '><summary class="txRow"><span>' +
  t('Transactions') +
  '</span><span class="contractCount"></span>' +
  icon('down') +
  '</summary><div class="contractList"></div><div class="contractLinks">' +
  btn('addBooking', icon('plus') + t('Add transaction'), 'link') +
  btn('olderBookings', '', 'link') +
  '</div><div class="contractAdd" hidden>' +
  '<input id="contractSearch" type="search" autocomplete="off" placeholder="' +
  t('Name, amount, date…') +
  '" aria-label="' +
  t('Search for transactions to add') +
  '">' +
  '<div class="contractList"></div></div></details>'

const newestFirst = (a, b) => b.date.localeCompare(a.date)
// One booking. The date opens it, the button beside it changes whether it belongs here.
function bookingLine(r, state, details) {
  const i = app.data.rows.indexOf(r)
  const [act, label, symbol, note] = {
    kept: ['drop', t('Remove from contract'), 'close'],
    added: ['drop', t('Don’t add after all'), 'close', t('Will be added')],
    removed: ['restore', t('Keep after all'), 'plus', t('Will be removed')],
    candidate: ['take', t('Add to contract'), 'plus'],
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
  const partner = nameOf(partnerRow(c)).toLowerCase()
  const list = app.data.rows.filter(
    (r) =>
      r.amount &&
      r.amount > 0 === income &&
      !r.transfer &&
      !taken.has(r) &&
      (!query || matchesSearch(r, [r.name, r.note || '', r.memo || ''].join(' '), query)),
  )
  // Without a search the closest amounts of the same partner come first. As long as a new contract
  // has no amount the latest ones do.
  const amount = c.id ? c.amount : c.plan.amount
  const score = (r) =>
    (nameOf(r).toLowerCase() === partner ? 0 : 1) * 1e9 +
    (amount ? Math.abs(Math.abs(r.amount) - Math.abs(amount)) : 0)
  const scores = query ? null : new Map(list.map((r) => [r, score(r)]))
  list.sort(query ? newestFirst : (a, b) => scores.get(a) - scores.get(b))
  // Partner, account and the contract a booking belongs to so far stand on one line.
  return list.slice(0, query ? 20 : 6).map((r) => {
    const owner = owners.get(r)
    const name = nameOf(r)
    const details = [
      owner !== name && name,
      account(r.account).name,
      owner && t('Contract {name}', { name: owner }),
    ]
    return bookingLine(r, 'candidate', details)
  })
}
function bookingSummary(rows) {
  if (!rows.length) return '<i>' + t('None') + '</i>'
  const last = nearDate(rows[0].date)
  if (rows.length === 1)
    return '<b>' + t('One') + '</b><small>' + t('On {day}', { day: last }) + '</small>'
  const month = date(rows.at(-1).date, { month: 'short', year: 'numeric' })
  return (
    '<b>' +
    t('{n} since {month}', { n: rows.length, month }) +
    '</b><small>' +
    t('Latest on {day}', { day: last }) +
    '</small>'
  )
}

// Saving a booking replaces its row, so the ones chosen before are looked up again.
function currentRows(chosen = []) {
  const left = chosen.map(rowKey)
  return app.data.rows.filter((r) => {
    const i = left.length ? left.indexOf(rowKey(r)) : -1
    return i >= 0 && left.splice(i, 1)
  })
}

// The bookings of the contract. Changes to them only apply when the window is saved. A new contract
// is what "current" returns: the one that has been typed so far.
export function bookingEditor(box, c, draft, { income, changed, open, current = () => c }) {
  const fresh = !c.id
  const removed = new Set(currentRows(draft.removed).filter((r) => fresh || c.rows.includes(r)))
  const added = new Set(currentRows(draft.added).filter((r) => !c.rows.includes(r) && !r.transfer))
  // Remembered here, because a contract with another partner loses them while it is saved.
  const assigned = c.rows.filter((r) => r.contractId === c.id)
  const kept = () => c.rows.filter((r) => !removed.has(r))
  // What was taken out of a new contract only counts while its partner is the one of the booking. The
  // same goes for the booking the partner was taken from.
  let origin
  const left = () => [...removed].filter((r) => !fresh || belongs(r, current()))
  const joined = () => [...added].filter((r) => r !== origin || belongs(r, current()))
  // Those of the contract after saving. Another partner or account can change them as well.
  let rows = [...kept(), ...added]
  let { all } = draft
  let drawn
  const [bookings, candidates] = box.querySelectorAll('.contractList')
  const search = box.querySelector('#contractSearch')
  const add = box.querySelector('[data-act=addBooking]')
  const older = box.querySelector('[data-act=olderBookings]')
  const draw = () => {
    // The partner is the one of the latest booking after saving, as in the header.
    const now = { ...current(), rows: [...rows, ...c.rows] }
    const partner = nameOf(partnerRow(now))
    // The same payment service can stand for different shops.
    const other = (r) =>
      nameOf(r) !== partner && (serviceOf(r.name) || !belongs(r, now)) && nameOf(r)
    const list = [...new Set([...c.rows, ...rows, ...left()])].sort(newestFirst)
    // Whatever was added or removed stays in sight, however old it is.
    const latest = list.filter((r) => !added.has(r)).slice(0, 6)
    const shown = list.filter((r) => all || latest.includes(r) || added.has(r) || removed.has(r))
    const mixed = list.some((r) => r.account !== now.account)
    // What a new contract finds on its own belongs to it from the start.
    const own = (r) => (fresh ? !added.has(r) : c.rows.includes(r))
    const state = (r) => (!rows.includes(r) ? 'removed' : own(r) ? 'kept' : 'added')
    const lines = shown
      .map((r) => bookingLine(r, state(r), [other(r), mixed && account(r.account).name]))
      .join('')
    // As long as nothing changes the lines stay, because somebody can be using one of them.
    if (lines !== drawn) bookings.innerHTML = drawn = lines
    box.querySelector('.contractCount').innerHTML = bookingSummary(
      list.filter((r) => rows.includes(r)),
    )
    older.hidden = shown.length === list.length
    older.textContent = t('{n} older', { n: list.length - shown.length })
    if (search.parentElement.hidden) return
    candidates.innerHTML =
      bookingCandidates(now, income(), new Set(list), search.value.trim()).join('') ||
      '<p>' + t('No matching transaction found.') + '</p>'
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
    show(after = [...kept(), ...joined()]) {
      rows = after
      draw()
    },
    // The partner of a new contract was taken from this booking. If it once left a contract, it only
    // joins this one when it is added.
    startFrom(r) {
      added.delete(origin)
      origin = r
      removed.delete(r)
      if (r.contractId) added.add(r)
    },
    // Merged contracts list the bookings of the other one last, whatever their date.
    newest: () =>
      [...kept().slice(0, 1), ...added].sort(
        (a, b) => app.data.rows.indexOf(a) - app.data.rows.indexOf(b),
      )[0],
    draft: () => ({ removed: [...removed], added: joined(), all }),
    touches: (r) => removed.has(r) || added.has(r),
    // All of these also take a copy of the data with its rows in the same order.
    kept: (s) => kept().map((r) => s.rows[app.data.rows.indexOf(r)]),
    release(s) {
      for (const r of left()) {
        const row = s.rows[app.data.rows.indexOf(r)]
        // A booking taken from another partner goes back there, any other one leaves the series.
        if (assigned.includes(r) && !belongs(r, c)) delete row.contractId
        else row.contractId = 'none'
      }
    },
    assign(s, id) {
      for (const r of [...joined(), ...assigned])
        if (!removed.has(r) && r.amount > 0 === income())
          s.rows[app.data.rows.indexOf(r)].contractId = id
    },
  }
}
