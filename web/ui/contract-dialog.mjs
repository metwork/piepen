// The window of one contract: its next payment and everything that can be changed.
import { contractName, recognitionReason } from '../../shared/contracts.mjs'
import {
  category,
  cents,
  confirmContract,
  day,
  dropContract,
  openAccounts,
  paymentContracts,
  reservedPayments,
  setContract,
  unnamed,
  withGroupCache,
} from '../../shared/engine.mjs'
import { listed, ordinal, t } from '../../shared/language.mjs'
import { accountChoices } from './account-order.mjs'
import { edit } from './booking-dialog.mjs'
import { automaticText, categoryField, setAutomatic } from './category-picker.mjs'
import { bookingBox, bookingEditor, partnerOf, planOf } from './contract-bookings.mjs'
import { dueState, endState, periods } from './contract-lines.mjs'
import {
  amountTag,
  backLink,
  boxAction,
  btn,
  dialog,
  esc,
  icon,
  modal,
  money,
  nameHeader,
  nearDate,
  notice,
  offerRenaming,
  offerSaving,
  pick,
  quick,
  saveButton,
  segments,
  signed,
} from './dom.mjs'
import { offerPartners, partnerOffers } from './known-partners.mjs'
import { bookingBadge, letters, shopTitle } from './shops.mjs'
import { account, app, bookingsOf } from './state.mjs'
import { inTurn, save, waitForSaving } from './sync.mjs'

function dueText(c, reserved) {
  if (c.next) return dueState(c, { named: true, format: nearDate, reserved })
  return c.end ? endState(c, nearDate) : t('Not planned yet')
}

export function rejectContract(c) {
  if (!c || app.data.plans[c.id]?.source) return
  dropContract(app.data, c.id, bookingsOf(c.id), app.today)
  return save(
    c.manual
      ? t('Contract removed · Transactions are kept')
      : t('Not a contract · Transactions are kept'),
  )
}
function deleteContract(c) {
  dropContract(app.data, c.id, bookingsOf(c.id), app.today)
  for (const r of app.data.rows) if (r.contractId === c.id) delete r.contractId
  if (!c.rows.length) delete app.data.cycles[c.id]
  return save(t('Contract deleted'))
}
// Nothing brings the settings of a contract back, so this asks first.
function removeContract(c, form) {
  const [title, label, remove] = app.data.plans[c.id]?.source
    ? [t('Delete contract?'), t('Delete'), deleteContract]
    : [t('Remove contract?'), t('Remove'), rejectContract]
  const top = dialog.scrollTop
  modal(
    title,
    backLink('contractBack', t('Back to contract')) +
      '<p>' +
      t('It will no longer be planned. All previous transactions are kept.') +
      '</p>',
    () => remove(c),
    label,
  )
  dialog.querySelector('[data-act=contractBack]').onclick = () => {
    dialog.replaceChildren(form)
    dialog.scrollTop = top
  }
}

// A contract entered by hand, for example before its first payment. Its window is the one of every
// contract, only still empty.
export function newContract() {
  const [first] = openAccounts(app.data)
  if (!first) return notice(t('Please connect a bank under Accounts first.'))
  const source = { name: '', account: first.id, amount: -1 }
  const plan = { source, start: day(app.today, 1) }
  planForm({ ...source, manual: true, interval: 1, rows: [], plan })
  // On touch devices the keyboard would cover the window.
  if (matchMedia('(pointer: fine)').matches) dialog.querySelector('[name=partner]').focus()
}
// A new contract as far as it has been typed. A missing amount only has the sign of the direction.
function typedContract(f) {
  let amount = 0
  try {
    amount = Math.abs(cents(f.planned))
  } catch {}
  const sign = f.direction === 'in' ? 1 : -1
  const source = { name: f.partner.trim(), account: f.account, amount: sign * (amount || 1) }
  return { ...source, rows: [], plan: { source, amount } }
}
const partnerLabel = (income) => (income ? t('Sender') : t('Recipient'))
const anyDay = 'min="1900-01-01" max="9998-12-31"'
const directions = () => ({ out: t('Expense'), in: t('Income|one payment') })
function manualContract(f, title) {
  if (!f.partner.trim())
    throw Error(
      f.direction === 'in' ? t('Please enter the sender.') : t('Please enter the recipient.'),
    )
  const amount = f.planned.trim() && Math.abs(cents(f.planned))
  if (!amount) throw Error(t('Please enter an amount greater than zero.'))
  if (!f.start) throw Error(t('Please enter the first payment.'))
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

const box = (...lines) => '<div class="txBox txPlain">' + lines.join('') + '</div>'
const line = (label, value) => '<div class="txRow"><span>' + label + '</span>' + value + '</div>'
export const choice = (label, control, hint = '') =>
  '<label class="txRow"><span>' +
  label +
  '</span>' +
  control +
  (hint && '<small>' + hint + '</small>') +
  '</label>'
// Something to type on a plain line. The pencil shows that it can be changed.
export const typed = (name, value, extra) =>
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
const amountLine = (value, placeholder) =>
  choice(
    t('Amount'),
    typed(
      'planned',
      value,
      'inputmode="decimal" placeholder="' +
        placeholder +
        '"' +
        (app.hidden ? ' class="veiled"' : ''),
    ),
  )

const nameless = () => t('New contract')
function contractHeader(c, title, automatic) {
  const name = shopTitle(c) || nameless()
  return nameHeader({
    badge: bookingBadge(c, name),
    name,
    note: dueText(c),
    end: amountTag(c.amount),
    label: t('Name of the contract'),
    value: title,
    automatic,
  })
}
// A new contract has no name before its partner is typed.
function changeHeader(form, c, name, note, amount) {
  const button = form.querySelector('[data-act=rename]')
  button.querySelector('span').lastChild.data = name || nameless()
  button.disabled = !name
  form.querySelector('.nameHead > .logo').outerHTML = name
    ? bookingBadge(c, name)
    : '<span class="logo">' + icon('contracts') + '</span>'
  const about = form.querySelector('.nameHead small')
  // A screen reader would read out the same text once more.
  if (note && about.textContent !== note) about.textContent = note
  const end = form.querySelector('.nameHead > b')
  end.textContent = amount
  end.className = c.amount > 0 ? 'green' : ''
}
function contractQuestion(c) {
  const reasons = [recognitionReason(c), c.recognition && c.recognition + '.'].filter(Boolean)
  return (
    '<div class="txBox contractAsk"><b>' +
    t('Is this a contract?') +
    '</b><p>' +
    esc(reasons.join(' ')) +
    '</p><div class="pairActions">' +
    btn('rejectPlan', t('Not a contract')) +
    btn('confirmPlan', icon('check') + t('Confirm')) +
    '</div></div>'
  )
}
const automaticDay = (dom) => t('Automatic') + (dom ? ' · ' + ordinal(dom) : '')
// The day of all payments. A contract entered by hand takes it from the first one.
function dayLine(c, plan, value) {
  if (plan.source)
    return choice(
      t('First payment'),
      '<span class="pick"><input type="date" name="start" value="' +
        esc(value.start) +
        '" ' +
        anyDay +
        '></span>',
      t('More follow on the same day.'),
    )
  // With a fixed day the automatic one is unknown.
  const days = { 0: automaticDay(!plan.dom && c.dom) }
  for (let n = 1; n <= 31; n++) days[n] = ordinal(n)
  return choice(t('Day of the month'), pick('dom', days, value.dom))
}
const endLine = (end) =>
  '<div class="txRow"><span>' +
  t('End of contract') +
  '</span>' +
  btn('addEnd', t('Set date'), 'link') +
  '<span class="contractEnd"><input type="date" name="end" aria-label="' +
  t('End of contract') +
  '" value="' +
  esc(end) +
  '" ' +
  anyDay +
  '>' +
  quick('clearEnd', t('Remove end of contract'), 'close') +
  '<small>' +
  t('Piepen will not plan any payments after that.') +
  '</small></span></div>'
// Whose payments these are. For a detected contract the bookings say so.
function detectedParties(c) {
  const name = partnerOf(c)
  const [shown, given] = [shopTitle(c), name].map(letters)
  // The partner as the bank calls them, unless the name in the header says so already.
  const known = name === unnamed || shown.includes(given) || given.includes(shown)
  return (
    line(t('Account'), '<b>' + esc(account(c.account).name) + '</b>') +
    (known ? '' : line(partnerLabel(c.amount > 0), '<b>' + esc(name) + '</b>'))
  )
}
// A closed account is only offered to the contract that has it already.
const accountLine = (value) =>
  choice(
    t('Account'),
    pick(
      'account',
      accountChoices(app.data.accounts.filter((a) => !a.closed || a.id === value.account)),
      value.account,
    ),
  )
const partnerLine = (value, extra, hint) =>
  choice(
    partnerLabel(value.direction === 'in'),
    typed('partner', value.partner, 'maxlength="120"' + extra),
    hint,
  )
// Both directions are in sight, because everything else follows from them.
const directionSwitch = (value) =>
  segments('direction', t('Direction'), directions(), value.direction)
const chosenParties = (c, value) =>
  accountLine(value) +
  partnerLine(value, '', t('As the bank writes it. Piepen recognizes the transactions by it.')) +
  // The bookings of a contract tell its direction.
  (c.rows.length
    ? '<input type="hidden" name="direction" value="' + value.direction + '">'
    : choice(t('Direction'), pick('direction', directions(), value.direction)))
const removal = (label) =>
  boxAction(
    btn('removePlan', label, 'link danger'),
    t('Piepen will no longer plan the payment. The transactions are kept.'),
  )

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

// With a draft the window takes up the choices it had before something else was saved. A contract
// without an id is a new one.
export function planForm(c, draft = {}) {
  const fresh = !c.id
  // A suggestion only counts once it is confirmed. Until then its category waits for that as well.
  const counts = !fresh && !app.suggestions.includes(c)
  const plan = planOf(c)
  const { source } = plan
  const saved = savedChoices(c, plan)
  const value = { ...saved, ...draft.values }
  // The name of the contract as long as nobody types another one.
  const nameBy = (r) => shopTitle({ ...r, name: contractName(r, plan, app.data) })
  const automatic = fresh ? '' : category(c.rows[0] || source, app.data)
  const categoryLine = choice(
    t('Category'),
    categoryField('planCat', value.planCat, automaticText(automatic), {
      auto: automatic,
      plain: true,
    }),
  )
  const dates =
    choice(t('Interval'), pick('interval', periods(), value.interval)) +
    dayLine(c, plan, value) +
    endLine(value.end)
  const bookingLines = bookingBox(draft.open)
  // A new contract starts with what has to be typed.
  const lines = fresh
    ? directionSwitch(value) +
      box(
        partnerLine(value, ' placeholder="' + t('As the bank writes it') + '"') + partnerOffers(),
        amountLine(value.planned, money(0)),
        dates,
      ) +
      box(accountLine(value), categoryLine, bookingLines)
    : box(
        categoryLine,
        // Left empty it is the automatic amount, which stands in the header.
        amountLine(value.planned, source ? '' : t('Automatic')),
        dates,
      ) + box(source ? chosenParties(c, value) : detectedParties(c), bookingLines)
  modal(
    fresh ? t('Add contract') : t('Contract'),
    contractHeader(c, value.title, nameBy(c.rows[0] || source)) +
      (c.manual ? '' : contractQuestion(c)) +
      lines +
      (c.manual && !fresh ? removal(source ? t('Delete contract') : t('Remove contract')) : ''),
    (f) => {
      // On a copy first, so a mistake changes nothing.
      write(copy(), f)
      write(app.data, f)
      return save(t('Contract saved'))
    },
    c.manual ? t('Save') : t('Save and confirm'),
  )

  const form = dialog.querySelector('form')
  const find = (act) => form.querySelector('[data-act=' + act + ']')
  const { title, planCat, planned, dom, end, direction } = form.elements
  const choices = () => Object.fromEntries(new FormData(form))
  const changes = () =>
    Object.fromEntries(Object.entries(choices()).filter(([name, v]) => v !== saved[name]))

  const income = () => (direction ? direction.value === 'in' : c.amount > 0)
  const current = () => (fresh ? typedContract(choices()) : c)
  const bookingList = form.querySelector('.contractBookings')
  const editBookings = (chosen) =>
    bookingEditor(bookingList, c, chosen, { income, current, changed: update, open: openBooking })
  let bookings = editBookings(draft)
  const copy = () => {
    const mine = new Set(c.rows)
    const touched = (r) =>
      bookings.touches(r) || mine.has(r) || (c.id && [r.contractId, r.fileContract].includes(c.id))
    return {
      ...app.data,
      plans: { ...app.data.plans },
      cycles: { ...app.data.cycles },
      rows: app.data.rows.map((r) => (touched(r) ? { ...r } : r)),
    }
  }
  // Puts the choices into the data or into a copy of it and returns the id of the contract.
  function write(s, f) {
    let { id } = c
    const own = f.title.trim()
    // Only a name that differs is kept, so a booking of another partner renames nothing.
    const titleBy = (r) => (own === nameBy(r) ? '' : own)
    bookings.release(s)
    if (source) id = setContract(s, id, manualContract(f, titleBy(fresh ? current() : source)))
    else {
      const newest = bookings.newest()
      const amount = f.planned.trim() && Math.abs(cents(f.planned))
      if (amount === 0)
        throw Error(t('Please enter an amount greater than zero or leave the field empty.'))
      if (!newest)
        throw Error(
          c.manual
            ? t(
                'A contract needs at least one transaction. To stop planning it, choose “Remove contract”.',
              )
            : t(
                'A contract needs at least one transaction. To reject it, choose “Not a contract”.',
              ),
        )
      s.plans[id] = {
        amount: amount || 0,
        end: f.end,
        dom: +f.dom,
        title: titleBy(newest),
        cat: f.planCat,
      }
      id = confirmContract(s, { id, rows: bookings.kept(s) }, +f.interval, app.today)
    }
    bookings.assign(s, id)
    return id
  }
  // As long as a new contract cannot be saved, the header says why and shows what is typed so far.
  function showTyped(reason) {
    const now = current()
    const missing = [
      !now.name && partnerLabel(income()),
      !now.plan.amount && t('Amount'),
      !form.elements.start.value && t('First payment'),
    ].filter(Boolean)
    const fields = listed(missing)
    const note =
      missing.length > 1
        ? t('Still missing: {fields}', { fields })
        : missing.length
          ? t('Still missing: {fields}|one', { fields })
          : reason
    const amount = now.plan.amount ? signed(now.amount) : ''
    changeHeader(form, now, title.value.trim() || nameBy(now), note, amount)
    setAutomatic('planCat', now.name && category(now, app.data))
  }
  // The header, the bookings and what is automatic always show what saving leads to. As long as
  // nothing waits for the button, that is what is saved already.
  function showOutcome() {
    clearTimeout(typing)
    if (fresh) title.placeholder = nameBy(current())
    const waiting = !saveButton(form).hidden
    const s = waiting ? copy() : app.data
    let { id } = c
    try {
      if (waiting) id = write(s, choices())
    } catch (error) {
      if (fresh) showTyped(error.message)
      return bookings.show() // Something is still missing.
    }
    const [next, reserved] = withGroupCache(() => {
      const series = paymentContracts(s, app.today)
      return [series.find((x) => x.id === id), reservedPayments(s, app.today, series)]
    })
    if (!next) return bookings.show()
    bookings.show(next.rows.map((r) => app.data.rows[s.rows.indexOf(r)]))
    const { title: own, source: partner } = s.plans[id] || {}
    changeHeader(form, next, own || shopTitle(next), dueText(next, reserved), signed(next.amount))
    setAutomatic('planCat', category(next.rows[0] || partner, s))
    if (dom?.value === '0') dom.options[0].text = automaticDay(next.dom)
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
  // The category is saved as soon as it is chosen. All the rest can still be half typed, so it waits
  // for the button.
  const saveCategory = () =>
    inTurn(() => {
      const { plans, rows } = app.data
      const plan = { ...plans[c.id], cat: planCat.value }
      if (plan.cat === saved.planCat) return
      // Settings without anything in them would still count as a decision about the contract.
      if (Object.values(plan).some(Boolean)) plans[c.id] = plan
      else delete plans[c.id]
      return save(t('Category saved'), (failed) => {
        if (failed) {
          planCat.value = saved.planCat
          return renew()
        }
        saved.planCat = plan.cat
        // What others have saved in the meantime came along, so the bookings are others.
        if (app.data.rows !== rows) {
          c = known()
          if (!c) return dialog.close()
          bookings = editBookings(bookings.draft())
        }
        showOutcome()
      })
    })
  let typing
  form.oninput = ({ target }) => {
    if (!target.name) return
    offerSaving(target)
    if (!fresh) return
    // The header follows every letter, all the rest as soon as nobody types.
    showTyped()
    clearTimeout(typing)
    typing = setTimeout(() => form.isConnected && showOutcome(), 250)
  }
  // A click into a field counts as a change, so the window does not jump while somebody types.
  form.onclick = (e) => {
    if (e.target.matches('input[name]')) offerSaving(e.target)
  }
  form.onchange = (e) => {
    if (!e.target.name) return
    // Firefox leaves a long text at its end.
    e.target.scrollLeft = 0
    if (counts && e.target === planCat) saveCategory()
    else update(e.target)
  }
  waitForSaving(form, '.primary, [data-act$=Plan], [data-pay^=open-]')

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
  const showName = offerRenaming(form)
  if (fresh)
    offerPartners(form, (r) => {
      bookings.startFrom(r)
      update()
    })
  else if (c.manual) find('removePlan').onclick = () => removeContract(c, form)
  else {
    find('rejectPlan').onclick = () => rejectContract(c)
    find('confirmPlan').onclick = () => form.requestSubmit()
  }

  // The contract as it is by now.
  const known = () =>
    fresh ? c : [...app.active, ...app.suggestions, ...app.missing].find((x) => x.id === c.id)
  // Builds the window anew with what is saved by now. It only takes over what waits for the button.
  function renew(top = dialog.scrollTop) {
    const now = known()
    if (!now) return dialog.close()
    planForm(now, { values: changes(), open: bookingList.open, ...bookings.draft() })
    dialog.scrollTop = top
  }
  // Leads back to this window as it was left. After something was saved the bookings are others.
  function openBooking(index) {
    const before = app.active
    const top = dialog.scrollTop
    edit(index, {
      label: t('Back to contract'),
      open() {
        if (app.active !== before) return renew(top)
        dialog.replaceChildren(form)
        dialog.scrollTop = top
      },
    })
  }

  showEnd(!!value.end)
  if (value.title !== saved.title) showName()
  saveButton(form).hidden = !fresh
  const { removed, added } = bookings.draft()
  if (fresh || Object.keys(changes()).length || removed.length || added.length) update()
}
