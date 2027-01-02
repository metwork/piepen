// The parts of the monthly statement: a line for each of them, and the window with its bookings.
import { special } from '../../shared/category-names.mjs'
import { groupCategories, parentOf, periodStatement, sum } from '../../shared/engine.mjs'
import { plural, t } from '../../shared/language.mjs'
import { edit, pendingDialog } from './booking-dialog.mjs'
import { rows } from './bookings.mjs'
import { dot, labelText } from './category-look.mjs'
import { $, btn, dialog, esc, fmt, icon, modal } from './dom.mjs'
import { base } from './evaluations.mjs'
import { foldState, periodTitle } from './figures.mjs'
import { expectedRows, paymentDialog } from './payments.mjs'
import { shopTitle } from './shops.mjs'
import { app, contractIdOf } from './state.mjs'

const all = ({ booked, pending, expected }) => [...expected, ...pending, ...booked]
const count = (list) => plural(list.length, '{n} transaction', '{n} transactions')
const statement = () => periodStatement(base(), app.monthOffset)

// The parts on screen. Each finds its bookings anew, because a window can change them.
let parts = []
function partLine(part, content, style) {
  parts.push(part)
  return btn('part-' + (parts.length - 1), content + icon('right'), style)
}

// The groups that unfold, each with the name under which the screen remembers it. Savings have no
// subcategories from the start. So what the user has not put into one stands under its payee.
const unfolding = { savings: 'savedMoney', other: 'otherSpending' }
const isOwnSaving = (cat) => parentOf(app.data, cat) === special.savings
const payee = (r) => shopTitle(app.active.find((c) => c.id === contractIdOf(r)) || r)
const savedAs = (cat, r) => (isOwnSaving(cat) ? cat : payee(r))
const split = (id, group = statement().groups[id]) =>
  groupCategories(base(), group, id === 'savings' ? savedAs : undefined)

function splitLine(id, { name, ...bookings }) {
  const cat = id === 'other' || isOwnSaving(name) ? name : special.savings
  const title = esc(name === cat ? labelText(cat) : name)
  return partLine(
    { title, find: () => split(id).find((part) => part.name === name) },
    dot(cat) +
      '<span>' +
      title +
      '<small>' +
      count(all(bookings)) +
      '</small></span><b>' +
      fmt(sum(all(bookings))) +
      '</b>',
    'row compareRow',
  )
}

function groupLine(id, group) {
  const list = all(group)
  const total = id === 'ignored' ? list.length : fmt(sum(list))
  const line = '<span>' + group.name + '</span><b>' + total + '</b>'
  if (!list.length) return '<div class="periodEmpty">' + line + '</div>'
  if (!unfolding[id])
    return partLine(
      { title: group.name, ignored: id === 'ignored', find: () => statement().groups[id] },
      line,
      'periodLine',
    )
  return (
    '<details class="periodBreakdown"' +
    foldState(unfolding[id]) +
    '><summary>' +
    line +
    icon('down') +
    '</summary>' +
    split(id, group)
      .map((part) => splitLine(id, part))
      .join('') +
    '</details>'
  )
}
export function statementParts(groups) {
  parts = []
  return Object.entries(groups)
    .map(([id, group]) => groupLine(id, group))
    .join('')
}

// The windows that a line of the list opens.
const openers = {
  edit: (index, back) => edit(+index, back),
  hold: pendingDialog,
  payment: paymentDialog,
}
// The window with the bookings of a part: first what is still to come, then what is booked.
function showPart(part, top = 0) {
  // The session can have ended while a booking was saved.
  if (app.locked) return
  const found = part.find()
  const list = found ? all(found) : []
  // The last booking can have moved to another category.
  if (!list.length) return dialog.close()
  const { booked, pending, expected } = found
  const section = (label, items, lines) =>
    items.length
      ? '<h3 class="dayHead"><span>' +
        label +
        '</span><span>' +
        fmt(sum(items)) +
        '</span></h3>' +
        lines(items)
      : ''
  modal(
    part.title,
    '<p class="partNote">' +
      periodTitle(statement()) +
      ' · ' +
      count(list) +
      '</p><div class="partList">' +
      section(part.ignored ? t('Excluded dates') : t('Still expected'), expected, expectedRows) +
      section(t('Pending'), pending, rows) +
      section(part.ignored ? t('Internal transfers') : t('Already booked'), booked, rows) +
      '</div>',
  )
  dialog.scrollTop = top
  // The way back from a booking leads to the same place in the list.
  $('.partList').onclick = (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act || ''
    const split = act.indexOf('-')
    const open = openers[act.slice(0, split)]
    if (!open) return
    e.stopPropagation()
    const { scrollTop } = dialog
    open(act.slice(split + 1), { label: part.title, open: () => showPart(part, scrollTop) })
  }
}
export function openPart(index) {
  if (parts[index]) showPart(parts[index])
}
