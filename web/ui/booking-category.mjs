// The category of a booking in its window: the line that shows and changes it, and what a change means
// for others.
import { categoryName } from '../../shared/category-names.mjs'
import { isExample, needsReview } from '../../shared/classifier.mjs'
import { leaveOut, special } from '../../shared/engine.mjs'
import { locale, t } from '../../shared/language.mjs'
import { payee } from '../../shared/payees.mjs'
import { automaticInfo, bookingInfo, longDate } from './bookings.mjs'
import { categoryField, setAutomatic } from './category-picker.mjs'
import { $, btn, dialog, esc, icon, toggle } from './dom.mjs'
import {
  automaticCategory,
  followerList,
  followers,
  othersReached,
  reachOf,
  spread,
} from './followers.mjs'
import { shopTitle } from './shops.mjs'
import { app, contractIdOf } from './state.mjs'

function categoryHint(r, contractId) {
  const purchase = app.data.refunds?.get(r)
  if (purchase)
    return t('Refund for the purchase on {date}', { date: esc(longDate(purchase.date)) })
  const info = automaticInfo(r, contractId)
  if (info.contract) return t('Category of the contract')
  if (info.file) return t('From Finanzguru')
  if (info.shop)
    return t('Merchant recognized') + (info.match === shopTitle(r) ? '' : ' · ' + esc(info.match))
  if (info.mcc) return t('Merchant code of the bank')
  const score = { percent: info.score?.toLocaleString(locale, { style: 'percent' }) }
  if (info.model) return t('Local model · Score {percent}', score)
  if (info.suggestion)
    return t('Model suggestion · {category} ({percent})', {
      category: esc(categoryName(info.suggestion)),
      ...score,
    })
  if (info.confirmed) return t('Confirmed by you')
  if (info.learned) return t('Learned from your correction')
  if (!info.match) return r.noRule ? t('Left out by you') : t('No matching rule found')
  const term =
    info.term && info.term.toLowerCase() !== info.match.toLowerCase() ? ' → ' + esc(info.term) : ''
  return t('Recognized by “{match}”', { match: esc(info.match) }) + term
}

// The category to show and whether to offer confirming the automatic choice. That goes for every
// booking to check, and for the others if the model can learn from them.
export function categoryProposal(r) {
  const info = bookingInfo(r)
  const proposal = info.suggestion || info.cat
  const automatic = !r.cat && !r.transfer && !info.contract && app.data.mlEnabled !== false
  return {
    proposal,
    suggested: !!info.suggestion,
    confirm: automatic && (isExample(proposal) || needsReview(r, app.data, contractIdOf(r))),
  }
}
// The reason and the reach of a new category are filled in once the line is wired.
export function categoryRow(r, { suggested, confirm }) {
  return (
    '<div class="txCategory"><label class="txRow"><span>' +
    t('Category') +
    '</span>' +
    categoryField('cat', r.cat || '', '', { transfer: !r.pending, plain: true }) +
    '</label><div class="txHint"><small id="txSource" aria-live="polite"></small>' +
    (confirm
      ? btn('acceptCategory', suggested ? t('Accept') : t('Confirm|category'), 'acceptCategory')
      : '') +
    '</div><div class="txOthers">' +
    toggle('remember', true, '<span>' + esc(followers(r)) + '</span>', 'txReach') +
    btn(
      'showFollowers',
      '<small id="txReach" aria-live="polite"></small>' + icon('down'),
      'txReach',
    ) +
    '<div class="followerList" hidden></div></div></div>'
  )
}
// Keeps the line in step with the window, so it always shows what the choices there lead to.
// "situation" tells what the others mean: whether this is a transfer, the contract of each booking,
// that of this one and whether it ends. "left" collects the bookings that do not follow, and "opened"
// runs something with the data the window was opened with. The returned function shows everything
// anew.
export function wireCategory(r, { proposal, confirm }, { left, opened, situation }) {
  const cat = $('#cat')
  const others = $('input[name=remember]')
  const accept = $('[data-act=acceptCategory]')
  const showFollowers = followerList(r, left, opened)
  let decided = false
  const show = () => {
    const { transfer, contractOf, contractId, ends } = situation()
    const changed = cat.value !== (r.cat || '') || transfer !== !!r.transfer
    const agreed = !!app.data.plans[contractId]?.cat
    // Without a choice, the switch belongs to the button that confirms the automatic category.
    const confirming = confirm && !agreed && !changed
    const choice = confirming ? proposal : cat.value
    const reach = reachOf(r, choice, contractId)
    // Bookings that name no shop can be anything, so they only follow when the user says so. The
    // same goes for the others of one that was left out itself.
    if (!decided)
      others.checked = !r.noTraining && !r.noRule && (reach !== 'partner' || !!payee(r, app.data))
    const found = transfer && !cat.value
    setAutomatic('cat', found ? special.transfer : automaticCategory(r, others.checked, contractId))
    // A choice of the user and a transfer speak for themselves.
    const reason = changed && !agreed ? t('Automatic categorization') : categoryHint(r, contractId)
    const hint = transfer || cat.value ? '' : reason
    $('#txSource').innerHTML = hint
    $('.txHint').hidden = !hint
    if (accept) accept.hidden = agreed
    const reached = reach ? othersReached(r, choice, contractId, contractOf) : []
    const later = reach && !(reach === 'contract' && ends)
    $('.txOthers').hidden = !reached.length && !(later && changed)
    $('.txOthers span').textContent = followers(r, reach, confirming && !isExample(proposal))
    showFollowers(reached, { later, choice })
  }
  const update = () => opened(show)
  others.onchange = () => {
    decided = true
    update()
  }
  if (accept)
    accept.onclick = () => {
      cat.value = proposal
      dialog.querySelector('form').requestSubmit()
    }
  return update
}
// Hands a new category on to the others, in a copy of the data. Returns the one that this booking
// keeps for itself: none if it follows its contract like them, also when that one gets another
// category later.
export function passOn(s, r, { cat, remember }, left, contractId, contractOf) {
  if (remember) {
    if (left.size)
      for (const x of othersReached(r, cat, contractId, contractOf))
        if (left.has(x)) leaveOut(s.rows[app.data.rows.indexOf(x)], s, contractIdOf(x))
    spread(s, r, cat, contractId)
  }
  if (cat && cat === s.plans[contractId]?.cat) return ''
  if (app.demo && remember && (!cat || isExample(cat))) {
    s.mlStats ??= {}
    s.mlStats.pending = (s.mlStats.pending || 0) + 1
  }
  return cat
}
