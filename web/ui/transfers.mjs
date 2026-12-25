// Suggested transfers between own accounts. The amount matches, the rest is for a person to judge.
import { setTransfer } from '../../shared/engine.mjs'
import { plural, t } from '../../shared/language.mjs'
import { accountBadge } from './bank-icons.mjs'
import { shopTitle } from './categories.mjs'
import { answer, btn, date, esc, fmt, icon } from './dom.mjs'
import { fold } from './figures.mjs'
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
  const [from, to] = [r, p].map((x) => esc(account(x.account).name))
  return (
    '<div class="pair" role="group" aria-label="' +
    t('From {from} to {to}', { from, to }) +
    '">' +
    side(r) +
    '<span class="pairArrow">' +
    icon('right') +
    '</span>' +
    side(p) +
    '<b>' +
    fmt(p.amount) +
    '</b><div class="pairActions">' +
    btn('rejectPair-' + i, t('Reject')) +
    btn('confirmPair-' + i, icon('check') + t('Confirm')) +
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
      t('Possible transfers'),
      '<p>' +
        t(
          'Same amount in two of your accounts. Once you confirm it, it no longer counts as income and expense.',
        ) +
        '</p>' +
        possible.map(suggestion).join(''),
      plural(possible.length, '{n} suggestion', '{n} suggestions'),
    ) +
    '</section>'
  )
}

export const confirmPair = (i) =>
  answer('confirmPair-' + i, () => {
    const { r, p } = app.data.possible[i]
    for (const x of [r, p]) setTransfer(x, true)
    return save(t('Transfer confirmed'))
  })
export const rejectPair = (i) =>
  answer('rejectPair-' + i, () => {
    const { r, p } = app.data.possible[i]
    // A side that leads to the owner can still belong to another booking, so only the other one goes.
    setTransfer(app.data.ownerMatch(r) ? p : r, false)
    return save(t('Suggestion rejected'))
  })
