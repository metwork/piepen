// Offers partners of earlier bookings while the partner of a new contract is typed.
import { cycleKey, partnerKey, partnerName, payeeName, unnamed } from '../../shared/engine.mjs'
import { t } from '../../shared/language.mjs'
import { shopTitle } from './categories.mjs'
import { esc, fmt, money, nearDate } from './dom.mjs'
import { account, app } from './state.mjs'

export const partnerOffers = () =>
  '<div class="knownPartners" role="group" aria-label="' +
  t('From your transactions') +
  '" hidden></div>'

// The latest booking of every partner that fits and has no contract yet. Names that begin with
// what has been typed come first.
function knownPartners(text) {
  const term = text.trim().toLowerCase()
  if (term.length < 2) return []
  const found = new Map()
  for (const r of app.data.rows) {
    if (!r.amount || r.transfer || app.contractOf.has(r)) continue
    if (r.name === unnamed || !account(r.account)) continue
    const names = [shopTitle(r), r.name].map((name) => name.toLowerCase())
    if (!names.some((name) => name.includes(term))) continue
    const key = cycleKey({ ...r, name: payeeName(r, app.data) })
    if (!found.has(key)) found.set(key, { r, first: names.some((name) => name.startsWith(term)) })
  }
  return [...found.values()]
    .sort((a, b) => b.first - a.first)
    .slice(0, 3)
    .map(({ r }) => r)
}
// The name under which a contract finds the booking again. Behind a payment service that is the
// merchant, who only stands in the purpose.
function partnerFor(r) {
  const { name, account, amount } = r
  const known = partnerKey({ name, account, amount }, app.data) === partnerKey(r, app.data)
  return known ? name : partnerName(r, app.data)
}
const offer = (r, i) =>
  '<div class="contractPayment"><button type="button" data-partner="' +
  i +
  '"><span>' +
  esc(shopTitle(r)) +
  '<small>' +
  t('Latest on {day}', { day: nearDate(r.date) }) +
  ' · ' +
  esc(account(r.account).name) +
  '</small></span><b>' +
  fmt(r.amount) +
  '</b></button></div>'

// A booking knows everything about its contract but the interval. A closed account pays nothing any
// more, so then the chosen one stays.
function fillIn({ partner, account: paying, direction, planned, start }, r) {
  partner.value = partnerFor(r)
  if (!account(r.account).closed) paying.value = r.account
  direction.value = r.amount > 0 ? 'in' : 'out'
  planned.value = money(Math.abs(r.amount))
  start.value = r.date
}
// Fills in what the chosen booking knows and hands it to "take". Whoever goes on elsewhere does not
// need the offers any more. They go with the click and not before, so nothing moves under the
// pointer.
export function offerPartners(form, take) {
  const list = form.querySelector('.knownPartners')
  const { partner } = form.elements
  let offered = []
  const show = (text) => {
    offered = knownPartners(text)
    list.innerHTML = offered.map(offer).join('')
    list.hidden = !offered.length
  }
  form.addEventListener('input', ({ target }) => show(target === partner ? partner.value : ''))
  form.addEventListener('click', ({ target }) => {
    if (target === partner) return
    const r = offered[target.closest('[data-partner]')?.dataset.partner]
    show('')
    if (!r) return
    fillIn(form.elements, r)
    take(r)
    // On touch devices the keyboard would cover what has just been filled in.
    if (matchMedia('(pointer: fine)').matches) partner.focus()
  })
}
