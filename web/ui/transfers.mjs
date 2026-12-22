// Suggested transfers between own accounts. The amount matches, the rest is for a person to judge.
import { special } from '../../shared/engine.mjs'
import { accountBadge } from './bank-icons.mjs'
import { shopTitle } from './categories.mjs'
import { $, btn, date, esc, fmt, icon } from './dom.mjs'
import { fold, plural } from './figures.mjs'
import { account, app } from './state.mjs'
import { save } from './sync.mjs'

// One of the two bookings. It opens like in the list below, with everything the bank has sent.
function side(r) {
  const thisYear = r.date.slice(0, 4) === app.today.slice(0, 4)
  return btn(
    'edit-' + app.data.rows.indexOf(r),
    (accountBadge(r.account) || '<span class="badge">' + icon('accounts') + '</span>') +
      '<span><strong>' +
      esc(account(r.account).name) +
      '</strong><small>' +
      date(r.date, {
        day: 'numeric',
        month: 'short',
        ...(thisYear ? {} : { year: 'numeric' }),
      }) +
      ' · ' +
      esc(shopTitle(r)) +
      '</small></span>',
    'pairSide',
  )
}
function suggestion({ r, p }, i) {
  const [from, to] = [r, p].map((t) => esc(account(t.account).name))
  return (
    '<div class="pair" role="group" aria-label="Von ' +
    from +
    ' an ' +
    to +
    '">' +
    side(r) +
    '<span class="pairArrow">' +
    icon('right') +
    '</span>' +
    side(p) +
    '<b>' +
    fmt(p.amount) +
    '</b><div class="pairActions">' +
    btn('rejectPair-' + i, 'Ablehnen') +
    btn('confirmPair-' + i, icon('check') + 'Bestätigen') +
    '</div></div>'
  )
}
export function transferPanel() {
  const { possible } = app.data
  if (!possible.length) return ''
  return (
    '<section class="folds">' +
    fold(
      'transfers',
      'Mögliche Umbuchungen',
      '<p>Gleicher Betrag auf zwei deiner Konten. Bestätigst du, zählt er nicht mehr als Einnahme und Ausgabe.</p>' +
        possible.map(suggestion).join(''),
      plural(possible.length, 'Vorschlag', 'Vorschläge'),
    ) +
    '</section>'
  )
}

let readyAt = 0
// The next suggestion takes the place of the one that is done. A double click must not decide
// that one as well.
async function decide(i, action, change, message) {
  if (performance.now() < readyAt) return
  readyAt = Infinity
  try {
    change(app.data.possible[i])
    await save(message)
  } finally {
    readyAt = performance.now() + 500
  }
  $('[data-act="' + action + '-' + i + '"]')?.focus({ preventScroll: true })
}
const confirm = ({ r, p }) => {
  for (const t of [r, p]) {
    t.cat = special.transfer
    t.noTransfer = false
    delete t.contractId
  }
}
// A side that leads to the owner can still belong to another booking, so only the other one goes.
const reject = ({ r, p }) => {
  const wrong = app.data.ownerMatch(r) ? p : r
  wrong.noTransfer = true
}
export const confirmPair = (i) => decide(i, 'confirmPair', confirm, 'Umbuchung bestätigt')
export const rejectPair = (i) => decide(i, 'rejectPair', reject, 'Vorschlag abgelehnt')
