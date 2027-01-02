// Who follows when a booking gets another category: the others of its contract or of its partner. The
// user can look at them and leave out single ones.
import { needsReview } from '../../shared/classifier.mjs'
import { category, learn, special, unnamed } from '../../shared/engine.mjs'
import { t } from '../../shared/language.mjs'
import { payee } from '../../shared/payees.mjs'
import { automaticInfo, bookingCategory, longDate, shortPurpose } from './bookings.mjs'
import { labelText } from './category-look.mjs'
import { $, amountTag, btn, esc } from './dom.mjs'
import { shopTitle } from './shops.mjs'
import { app } from './state.mjs'

// What the switch says.
export function followers(r, reach, confirming) {
  if (reach === 'contract')
    return confirming
      ? t('Also confirm others of this contract')
      : t('Also for other transactions of this contract')
  const name = shopTitle(r)
  if (!payee(r, app.data)) {
    // For languages that make one word of it, as in "Muster-Pay-Buchungen".
    const joined = name.replace(' ', '-')
    return confirming
      ? t('Also confirm other {name} transactions without a merchant', { name, joined })
      : t('Also for other {name} transactions without a merchant', { name, joined })
  }
  if (r.name === unnamed)
    return confirming
      ? t('Also confirm others without a name')
      : t('Also for other transactions without a name')
  return confirming
    ? t('Also confirm others from {name}', { name })
    : t('Also for other transactions from {name}', { name })
}
// Which other bookings can follow a new category: those of the contract, or without one those of
// the partner. Transfers have none. Going back to the automatic category only reaches others if
// there is a rule for the partner to forget.
export function reachOf(r, cat, contractId) {
  if (cat === (r.cat || '') || [cat, r.cat].includes(special.transfer)) return ''
  const agreed = app.data.plans[contractId]?.cat
  if (contractId && cat) return cat === agreed ? '' : 'contract'
  // Confirming dues must not turn the donations to the same payee into dues, or vice versa.
  const info = automaticInfo(r, contractId)
  if (info.byWording && info.cat === cat) return ''
  return cat || info.learned ? 'partner' : ''
}
// Lets the others follow, in the data or in a copy of it.
export function spread(s, r, cat, contractId) {
  const reach = reachOf(r, cat, contractId)
  if (reach === 'contract') s.plans[contractId] = { ...s.plans[contractId], cat }
  else if (reach) learn(s, r, cat)
}
function withFollowers(r, cat, contractId) {
  const { tags, plans, refunds } = app.data
  // A copy has no links between refunds and purchases, because those are derived.
  const data = { ...app.data, refunds, tags: { __proto__: null, ...tags }, plans: { ...plans } }
  spread(data, r, cat, contractId)
  return data
}
// The category this booking gets without a choice of the user.
export function automaticCategory(r, others, contractId) {
  const data = others ? withFollowers(r, '', contractId) : app.data
  return category({ ...r, cat: '', transfer: false }, data, contractId)
}
// The other bookings that a choice changes: their category, or whether they still need a check.
export function othersReached(r, cat, contractId, contractOf) {
  const data = withFollowers(r, cat, contractId)
  const state = (x, s, contracts) => {
    const contractId = contracts.get(x)
    return category(x, s, contractId) + needsReview(x, s, contractId)
  }
  return app.data.rows.filter(
    (x) => x !== r && state(x, data, contractOf) !== state(x, app.data, app.contractOf),
  )
}
// One of them, with a tick to leave it out. What that means for it stands there once it is left out.
function followerRow(r, x, index, choice, left) {
  const name = shopTitle(x)
  const cat = bookingCategory(x)
  const about = [name !== shopTitle(r) && name, shortPurpose(x.note)].filter(Boolean)
  return (
    '<label class="check follower"><span>' +
    longDate(x.date) +
    '</span>' +
    amountTag(x.amount) +
    '<input type="checkbox" class="tick" value="' +
    index +
    '"' +
    (left ? '' : ' checked') +
    '>' +
    about.map((text) => '<small>' + esc(text) + '</small>').join('') +
    '<small class="stays">' +
    (cat === choice
      ? t('Still to review')
      : t('Stays in {category}', { category: esc(labelText(cat)) })) +
    '</small></label>'
  )
}
// Keeps the line below the switch and its list in step. The returned function gets the bookings that
// follow, whether later ones do as well, and the category they are about to get. "left" collects the
// ones without a tick, and "opened" runs something with the data the window was opened with.
export function followerList(r, left, opened) {
  const others = $('[name=remember]')
  const line = $('.txReach')
  const list = $('.followerList')
  let rows = []
  let later, choice
  let limit = 8
  const count = () => {
    const n = rows.filter((x) => !left.has(x)).length
    line.firstChild.textContent =
      !others.checked || !(n || later)
        ? t('Only this transaction')
        : !n
          ? t('All future ones')
          : later
            ? t('{n} more and all future ones', { n })
            : t('{n} more', { n })
  }
  const show = () => {
    list.hidden = line.disabled || line.ariaExpanded !== 'true'
    // A button for one or two would be no shorter than the lines themselves.
    const shown = rows.length > limit + 2 ? rows.slice(0, limit) : rows
    const older = rows.length - shown.length
    list.innerHTML = list.hidden
      ? ''
      : shown.map((x, i) => followerRow(r, x, i, choice, left.has(x))).join('') +
        (older ? btn('olderFollowers', t('{n} older', { n: older }), 'link') : '')
  }
  const draw = () => opened(show)
  line.ariaExpanded = false
  line.onclick = () => {
    line.ariaExpanded = line.ariaExpanded !== 'true'
    draw()
  }
  list.onchange = ({ target }) => {
    const x = rows[target.value]
    if (target.checked) left.delete(x)
    else left.add(x)
    count()
  }
  list.onclick = ({ target }) => {
    if (target.dataset.act !== 'olderFollowers') return
    limit += 50
    draw()
  }
  return (reached, next) => {
    rows = reached
    ;({ later, choice } = next)
    line.disabled = !others.checked || !rows.length
    count()
    draw()
  }
}
