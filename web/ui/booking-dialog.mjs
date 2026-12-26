// The window of one booking: its category, its contract, its other side and what the bank says.
import { categoryName } from '../../shared/category-names.mjs'
import { isExample, needsReview } from '../../shared/classifier.mjs'
import { isTopUp } from '../../shared/contract-groups.mjs'
import {
  beginContract,
  bookingContracts,
  counterpart,
  dropContract,
  leaveOut,
  looseId,
  otherSide,
  payeeName,
  paymentContracts,
  pendingRows,
  setTransfer,
  special,
  withGroupCache,
} from '../../shared/engine.mjs'
import { locale, t } from '../../shared/language.mjs'
import { payee } from '../../shared/payment-services.mjs'
import { budgetDate } from '../../shared/purchases.mjs'
import { merchantHistory } from './booking-chart.mjs'
import {
  automaticInfo,
  bookingCategory,
  bookingInfo,
  itemHeader,
  longDate,
  shortPurpose,
  signedAmount,
} from './bookings.mjs'
import { labelText, paint } from './category-look.mjs'
import { categoryField, setAutomatic } from './category-picker.mjs'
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
  toggle,
} from './dom.mjs'
import {
  automaticCategory,
  followerList,
  followers,
  othersReached,
  reachOf,
  spread,
} from './followers.mjs'
import { render } from './screens.mjs'
import { letters, shopTitle } from './shops.mjs'
import { account, app, contractIdOf } from './state.mjs'
import { save } from './sync.mjs'
import { clearFilters } from './transactions.mjs'
import { markSeen } from './unseen.mjs'

function categoryHint(r, contractId) {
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
    return fact(t('In the budget'), t('Since {day}', { day: longDate(r.reservedOn) }))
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
  for (const x of app.active)
    if (x.account === r.account && Math.sign(x.amount) === Math.sign(r.amount) && x.next)
      assignments[x.id] = shopTitle(x) + ' · ' + fmt(x.amount) + ' · ' + date(x.next)
  if (r.contractId && !assignments[r.contractId])
    assignments[r.contractId] = t('Previous assignment')
  return assignments
}
const bookingHeader = (r) => itemHeader(r, longDate(r.pending ? budgetDate(r) : r.date))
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
const fold = (symbol, title, content) =>
  '<details class="txMore"><summary>' +
  icon(symbol) +
  title +
  icon('down') +
  '</summary>' +
  content +
  '</details>'
// The category to show and whether to offer confirming the automatic choice. That goes for every
// booking to check, and for the others if the model can learn from them.
function categoryProposal(r) {
  const info = bookingInfo(r)
  const proposal = info.suggestion || info.cat
  const automatic = !r.cat && !r.transfer && !info.contract && app.data.mlEnabled !== false
  return {
    proposal,
    suggested: !!info.suggestion,
    confirm: automatic && (isExample(proposal) || needsReview(r, app.data, contractIdOf(r))),
  }
}
// The dialog fills in the reason and the reach of a new category once it is wired.
function categoryRow(r, { suggested, confirm }) {
  return (
    '<div class="txCategory"><label class="txRow"><span>' +
    t('Category') +
    '</span>' +
    categoryField('cat', r.cat || '', '', { transfer: true, plain: true }) +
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
        signedAmount(p) +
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
  fold(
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
const sameAssignment = (r, f) => f.assignment === (r.contractId || '')
// The interval belongs to the contract, so it only changes with an unchanged assignment.
const newInterval = (r, k, f) =>
  sameAssignment(r, f) &&
  f.cycle !== undefined &&
  f.cycle !== String(app.data.cycles[k] ?? '') &&
  !app.data.plans[k]?.source
// Puts assignment and interval into the data or into a copy of it.
function writeContract(s, item, r, k, f) {
  if (f.assignment && !f.transfer) item.contractId = f.assignment
  else delete item.contractId
  if (!newInterval(r, k, f)) return
  if (f.cycle === '0')
    dropContract(
      s,
      k,
      s.rows.filter((x) => app.contractOf.get(x === item ? r : x) === k),
      app.today,
    )
  else if (f.cycle && (contractIdOf(r) || app.active.some((c) => c.id === k)))
    s.cycles[k] = +f.cycle
  else if (f.cycle) beginContract(s, k, item, +f.cycle, app.today)
  else {
    // Piepen finds the interval itself again. Only the category stays.
    const { cat } = s.plans[k] || {}
    delete s.cycles[k]
    delete s.plans[k]
    if (cat) s.plans[k] = { cat }
  }
}
// The contract of each booking once this one is saved. Payments that become no contract any more
// keep their category, so they still count as one here.
function contractsAfter(r, k, { cycle, ...f }) {
  if (cycle !== '0') f.cycle = cycle
  const item = { ...r, transfer: !!f.transfer, cat: r.transfer ? '' : r.cat }
  const moved = item.transfer !== !!r.transfer || !sameAssignment(r, f)
  if (!moved && !newInterval(r, k, f)) return app.contractOf
  const { cycles, plans, rows } = app.data
  const s = { ...app.data, cycles: { ...cycles }, plans: { ...plans } }
  s.rows = rows.map((x) => (x === r ? item : x))
  writeContract(s, item, r, k, f)
  const contractOf = withGroupCache(() =>
    bookingContracts(s, app.today, paymentContracts(s, app.today)),
  )
  return contractOf.set(r, contractOf.get(item))
}
function saveBooking(i, r, k, f, left) {
  const item = { ...r }
  item.memo = f.memo.trim()
  if (f.transfer && !r.transfer) f.cat = special.transfer
  if (!f.transfer && f.cat === special.transfer) f.cat = ''
  item.cat = f.cat
  item.noTransfer = !f.transfer && (r.noTransfer || r.transfer || !!f.cat)
  const contractOf = contractsAfter(r, k, f)
  const contractId = contractOf.get(r)
  const changed = f.cat !== (r.cat || '')
  if (changed && f.remember && left.size)
    for (const x of othersReached(r, f.cat, contractOf))
      if (left.has(x)) leaveOut(x, app.data, contractIdOf(x))
  // Both answers are kept. Otherwise Piepen would pair or part the two again on its own.
  const p = counterpart(app.data, r)
  if (p && (f.transfer ? !p.transfer : r.transfer))
    setTransfer(p, f.pairTransfer ? f.transfer : p.transfer)
  if (changed) {
    item.noTraining = !f.remember
    delete item.noRule
    delete item.ml
    if (f.remember) spread(app.data, r, f.cat, contractId)
    // It follows the contract like the others, also when that one gets another category later.
    if (f.cat && f.cat === app.data.plans[contractId]?.cat) item.cat = ''
    else if (app.demo && f.remember && (!f.cat || isExample(f.cat))) {
      app.data.mlStats ??= {}
      app.data.mlStats.pending = (app.data.mlStats.pending || 0) + 1
    }
  }
  app.data.rows[i] = item
  writeContract(app.data, item, r, k, f)
  return save(t('Transaction saved'))
}
// Keeps all lines in step with the choices while the dialog is open. "left" collects the bookings
// that do not follow.
function wireBookingDialog(r, p, k, { proposal, confirm }, left) {
  const form = dialog.querySelector('form')
  const memo = $('textarea[name=memo]')
  const cat = $('#cat')
  const others = $('input[name=remember]')
  const transfer = $('input[name=transfer]')
  const both = $('input[name=pairTransfer]')
  const { assignment, cycle } = form.elements
  form.querySelector(':scope > .primary').hidden = true
  // A click into the note counts as a change, so the window does not jump while somebody types.
  // Which others follow is no change by itself.
  const used = ({ target }) => {
    if (!target.closest('.txOthers')) offerSaving(target)
  }
  form.oninput = form.onchange = memo.onclick = used
  let decided = false
  const showFollowers = followerList(r, left)
  // The category line always shows what saving leads to.
  const update = () => {
    const off = !transfer.checked
    const changed = cat.value !== (r.cat || '') || off === !!r.transfer
    const found = !off && !cat.value
    const contractOf = contractsAfter(r, k, {
      transfer: !off,
      assignment: assignment.value,
      cycle: cycle?.value,
    })
    const contractId = contractOf.get(r)
    const agreed = !!app.data.plans[contractId]?.cat
    // Without a choice, the switch belongs to the button that confirms the automatic category.
    const confirming = confirm && !agreed && !changed
    const choice = confirming ? proposal : cat.value
    const reach = reachOf(r, choice, contractId)
    // Bookings that name no shop can be anything, so they only follow when the user says so. The
    // same goes for the others of one that was left out itself.
    if (!decided)
      others.checked = !r.noTraining && !r.noRule && (reach !== 'partner' || !!payee(r, app.data))
    setAutomatic('cat', found ? special.transfer : automaticCategory(r, others.checked, contractId))
    // A choice of the user and a transfer speak for themselves.
    const reason = changed && !agreed ? t('Automatic categorization') : categoryHint(r, contractId)
    const hint = off && !cat.value ? reason : ''
    $('#txSource').innerHTML = hint
    $('.txHint').hidden = !hint
    if (confirm) $('[data-act=acceptCategory]').hidden = agreed
    const reached = reach ? othersReached(r, choice, contractOf) : []
    const later = reach && (reach !== 'contract' || cycle?.value !== '0')
    $('.txOthers').hidden = !reached.length && !(later && changed)
    $('.txOthers span').textContent = followers(r, reach, confirming && !isExample(proposal))
    showFollowers(reached, { later, choice })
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
  others.onchange = () => {
    decided = true
    update()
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
  const bars = dialog.querySelector('.txBars')
  const choose = (bar) => {
    if (!bar?.dataset.detail) return
    for (const other of bars.children)
      if (other.dataset.detail) other.setAttribute('aria-pressed', other === bar)
    bars.classList.add('chosen')
    dialog.querySelector('.txMonth').textContent = bar.dataset.detail
  }
  if (bars) {
    bars.onclick = (e) => choose(e.target.closest('[data-detail]'))
    bars.onkeydown = (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      e.preventDefault()
      choose(e.target.closest('[data-detail]'))
    }
  }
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
  if (confirm)
    $('[data-act=acceptCategory]').onclick = () => {
      cat.value = proposal
      form.requestSubmit()
    }
}
// With back, the dialog was opened from another one and leads there again, also after saving.
// The note can differ from the saved one if it was typed before looking at another booking.
export function edit(i, back, memo) {
  const r = app.data.rows[i]
  if (!r) return
  const saved = r.memo || ''
  memo ??= saved
  const c = app.active.find((x) => x.rows.includes(r))
  const k = c?.id || contractIdOf(r) || looseId(app.data, r, app.active)
  const p = counterpart(app.data, r)
  const proposal = categoryProposal(r)
  const { chart = '', others } = merchantHistory(r)
  const left = new Set()
  // First what can be changed, then what the bank says.
  modal(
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
    async (f) => {
      await saveBooking(i, r, k, f, left)
      back?.open(true)
    },
  )
  if (back) $('[data-act="bookingBack"]').onclick = () => back.open()
  wireBookingDialog(r, p, k, proposal, left)
  if (memo !== saved) dialog.querySelector('form > .primary').hidden = false
  if (p) $('[data-act="openPair"]').onclick = () => openPair(r, p, back)
  markSeen(r)
}
// The way back finds this window as it was left. After saving the other side it is built anew,
// because the choices in it may no longer fit. Only the typed note stays.
function openPair(r, p, back) {
  // Each side leads to the other one, so they would pile up.
  if (back?.row === p) return back.open()
  const form = dialog.querySelector('form')
  edit(app.data.rows.indexOf(p), {
    label: t('Back to transaction'),
    row: r,
    open: (saved) =>
      saved
        ? edit(app.data.rows.indexOf(r), back, form.elements.memo.value)
        : dialog.replaceChildren(form),
  })
}
// Pending entries cannot be edited yet, so the dialog only shows what the bank reported.
// It reuses the layout of the transaction dialog, which also wraps long references.
export function pendingDialog(index) {
  const r = pendingRows(app.data, app.today)[index]
  if (!r) return
  const cat = bookingCategory(r)
  const more = bankData(r)
  modal(
    t('Pending'),
    bookingHeader(r) +
      '<dl class="txBox txFacts">' +
      fact(
        t('Category'),
        '<i class="catdot" style="background:' + paint(cat) + '"></i>' + esc(labelText(cat)),
      ) +
      bankFacts(r) +
      '</dl><p class="pendingNote">' +
      icon('clock') +
      '<span>' +
      t(
        'The bank has reported this transaction provisionally. Amount and date can still change. You can edit it as soon as it is booked.',
      ) +
      '</span></p>' +
      (more && fold('list', t('Bank data'), more)),
  )
}
