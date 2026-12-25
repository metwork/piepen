import { accountNumber, containsPending, openAccounts, sum } from '../../shared/engine.mjs'
import { plural, t } from '../../shared/language.mjs'
import { accountGroups } from './account-order.mjs'
import { accountBadge } from './bank-icons.mjs'
import { clock } from './bank-status.mjs'
import { bankSection } from './banks.mjs'
import {
  $,
  boxAction,
  btn,
  date,
  esc,
  fmt,
  icon,
  modal,
  nameHeader,
  offerRenaming,
  offerSaving,
  ownNumber,
  pick,
} from './dom.mjs'
import { account, app } from './state.mjs'
import { loadBank, save } from './sync.mjs'
import { signedAmount } from './transactions.mjs'

function partLabel(a) {
  return a.partial === 'balance' ? t('Balance still missing') : t('Transactions still missing')
}
// Accounts are stored with the German name of their kind.
const kinds = () => ({ Girokonto: t('Current account'), Sparkonto: t('Savings account') })
const line = (label, value, hint) =>
  '<div class="txRow"><span>' +
  label +
  '</span><span><b>' +
  value +
  '</b>' +
  (hint ? '<small>' + hint + '</small>' : '') +
  '</span></div>'
// Whether the balance contains the reservations already. Not every bank says what it consists of.
function reservedNote(a, total) {
  if (containsPending(a))
    return total > 0 ? t('Already part of the balance') : t('Already deducted from the balance')
  if (!['ITBD', 'CLBD'].includes(a.balanceType)) return ''
  return total > 0 ? t('Not part of the balance yet') : t('Not deducted from the balance yet')
}
function reservations(a) {
  const held = a.pending || []
  if (!held.length) return line(t('Pending'), t('No transactions|pending'))
  const total = sum(held)
  return line(
    t('Pending'),
    plural(held.length, '{n} transaction|pending', '{n} transactions|pending') +
      ' · ' +
      signedAmount({ amount: total }),
    reservedNote(a, total),
  )
}
// Closed accounts are neither fetched nor added up. Everything else about them stays.
async function saveClosed(a, closed) {
  if (closed) a.closed = true
  else delete a.closed
  await save(closed ? t('Account marked as closed') : t('Account opened again'))
  // The state of the bank connection depends on it.
  await loadBank()
}
export const closeAccount = (id) => saveClosed(account(id), true)
const closing = (a) =>
  '<div class="txBox"><label class="check txToggle"><span>' +
  t('Mark account as closed') +
  '<small>' +
  (a.bank
    ? t(
        'Piepen will stop fetching it and leave it out of the total balance. Its transactions stay.',
      )
    : t('It will no longer count toward the total balance. Its transactions stay.')) +
  '</small></span>' +
  '<input type="checkbox" name="closed"' +
  (a.closed ? ' checked' : '') +
  '></label></div>'
export function accountForm(a) {
  if (!a) return
  const link = app.links.find((l) => l.accounts.some((x) => x.id === a.id))
  const automatic = link?.accounts.find((x) => x.id === a.id).name || a.name
  const asOf = (stamp = a.updated) =>
    stamp ? t('As of {time}', { time: clock(Date.parse(stamp)) }) : t('Not fetched yet')
  const balance = asOf(a.balanceAt)
  const bookings = asOf(a.transactionsAt)
  const iban = accountNumber(app.data, a)
  const form = modal(
    t('Account'),
    nameHeader({
      badge: accountBadge(a.id) || '<span class="badge">' + icon('accounts') + '</span>',
      name: a.name,
      note: a.bank ? (link ? esc(link.name) + ' · ' : '') + balance : withoutBank(),
      end: '<b>' + (a.balanceAt === null ? '–' : fmt(a.balance)) + '</b>',
      label: t('Name of the account'),
      value: a.name,
      automatic,
    }) +
      '<div class="txBox txPlain"><label class="txRow"><span>' +
      t('Account type') +
      '</span>' +
      pick('kind', kinds(), a.kind) +
      '</label>' +
      (iban && '<div class="txRow"><span>IBAN</span>' + ownNumber(iban) + '</div>') +
      (a.bank ? reservations(a) : '') +
      // A fetch that was cut short renews only one of the two.
      (bookings !== balance || a.shortDays
        ? line(
            t('Transactions'),
            bookings,
            a.shortDays &&
              t(
                'The first sync brought only {n} days. Load older ones in the settings under “Bank sync”.',
                { n: a.shortDays },
              ),
          )
        : '') +
      '</div>' +
      closing(a) +
      boxAction(
        btn('remove-' + a.id, t('Remove account'), 'link danger'),
        t(
          'Piepen also deletes all transactions of this account. They will be missing from the insights.',
        ),
      ),
    (f) => {
      a.name = f.title.trim() || automatic
      a.kind = f.kind
      return !!f.closed === !!a.closed ? save(t('Account saved')) : saveClosed(a, !!f.closed)
    },
  )
  form.querySelector(':scope > .primary').hidden = true
  form.onchange = ({ target }) => offerSaving(target)
  offerRenaming(form)
}

export function sortAccounts() {
  const groups = accountGroups(openAccounts(app.data))
  const content = groups
    .map(({ title, list }) => {
      const positions = list.map((_, i) => '<option>' + (i + 1) + '</option>').join('')
      return (
        '<h3>' +
        title +
        '</h3><div class="orderGroup">' +
        list
          .map(
            (a) =>
              '<div class="orderRow"><select aria-label="' +
              t('Position of {name}', { name: esc(a.name) }) +
              '" ' +
              (list.length === 1 ? 'disabled' : '') +
              '>' +
              positions +
              '</select>' +
              '<span>' +
              esc(a.name) +
              '</span>' +
              (list.length === 1
                ? ''
                : '<div class="grip" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></div>') +
              '</div>',
          )
          .join('') +
        '</div>'
      )
    })
    .join('')
  modal(
    t('Sort accounts'),
    '<p>' +
      t('Drag the handle or choose the position on the left.') +
      '</p><div id="accountOrder">' +
      content +
      '</div>',
    () => {
      const closed = app.data.accounts.filter((a) => a.closed)
      app.data.accounts = [...groups.flatMap((g) => g.list), ...closed]
      save(t('Order saved'))
    },
  )
  const box = $('#accountOrder')
  box.querySelectorAll('.orderGroup').forEach((group, g) => {
    const list = groups[g].list
    const renumber = () =>
      group.querySelectorAll('select').forEach((select, i) => (select.selectedIndex = i))
    function move(from, to) {
      if (from === to) return
      const row = group.children[from]
      group.insertBefore(row, group.children[to + (from < to ? 1 : 0)] || null)
      list.splice(to, 0, ...list.splice(from, 1))
      renumber()
    }
    renumber()
    group.onchange = (e) => {
      move([...group.children].indexOf(e.target.parentElement), e.target.selectedIndex)
      e.target.focus({ preventScroll: true })
      e.target.scrollIntoView({ block: 'nearest' })
    }
    group.onpointerdown = (e) => {
      const handle = e.target.closest('.grip')
      if (!handle || !e.isPrimary || e.button !== 0 || box.classList.contains('sorting')) return
      e.preventDefault()
      const row = handle.parentElement,
        rows = [...group.children],
        from = rows.indexOf(row)
      const height = row.getBoundingClientRect().height,
        start = e.clientY + box.scrollTop
      let y = e.clientY,
        to = from,
        frame
      handle.setPointerCapture(e.pointerId)
      row.classList.add('lifted')
      box.classList.add('sorting')
      function preview() {
        const offset = Math.max(
          -from * height,
          Math.min((rows.length - 1 - from) * height, y + box.scrollTop - start),
        )
        to = from + Math.round(offset / height)
        rows.forEach((item, i) => {
          const shift = i > from && i <= to ? -height : i < from && i >= to ? height : 0
          item.style.transform = 'translateY(' + (item === row ? offset : shift) + 'px)'
        })
        row.querySelector('select').selectedIndex = to
      }
      function scroll() {
        const rect = box.getBoundingClientRect()
        const speed = Math.max(
          -12,
          Math.min(12, Math.min(0, y - rect.top - 40) + Math.max(0, y - rect.bottom + 40)),
        )
        const before = box.scrollTop
        if (speed) box.scrollTop += speed
        if (box.scrollTop !== before) {
          preview()
          frame = requestAnimationFrame(scroll)
        }
      }
      handle.onpointermove = (event) => {
        if (event.pointerId !== e.pointerId) return
        y = event.clientY
        preview()
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(scroll)
      }
      function finish(event) {
        if (event.pointerId !== e.pointerId) return
        cancelAnimationFrame(frame)
        handle.onpointermove =
          handle.onpointerup =
          handle.onpointercancel =
          handle.onlostpointercapture =
            null
        if (event.type === 'pointerup') {
          y = event.clientY
          preview()
          move(from, to)
        }
        box.classList.remove('sorting')
        row.classList.remove('lifted')
        rows.forEach((item) => (item.style.transform = ''))
        renumber()
      }
      handle.onpointerup = handle.onpointercancel = handle.onlostpointercapture = finish
    }
  })
}

const withoutBank = () => (app.demo ? t('Demo') : t('Without bank sync'))
// How much of the past a closed account holds.
function closedHint(a) {
  const dates = app.data.rows.filter((r) => r.account === a.id).map((r) => r.date)
  if (!dates.length) return t('No transactions')
  const last = dates.reduce((x, y) => (x > y ? x : y))
  return plural(dates.length, '{n} transaction until {month}', '{n} transactions until {month}', {
    month: date(last, { month: 'long', year: 'numeric' }),
  })
}
function accountHint(a) {
  const pending = a.pending?.length
  if (a.closed) return closedHint(a)
  if (pending) return plural(pending, '{n} pending transaction', '{n} pending transactions')
  return a.bank ? '' : withoutBank()
}
function accountLine(a) {
  const hint = accountHint(a)
  return (
    '<div class="accountEntry">' +
    btn(
      'account-' + a.id,
      (accountBadge(a.id) || '<span class="badge">' + icon('accounts') + '</span>') +
        '<span>' +
        esc(a.name) +
        (a.partial && !a.closed
          ? '<small>' + t('Partly synchronized') + ' · ' + partLabel(a) + '</small>'
          : '') +
        (hint ? '<small>' + hint + '</small>' : '') +
        '</span>' +
        (a.closed ? '' : '<b>' + (a.balanceAt === null ? '–' : fmt(a.balance)) + '</b>') +
        icon('right'),
      'row acct',
    ) +
    '</div>'
  )
}

export function accountsPage() {
  const groups = accountGroups(openAccounts(app.data))
  const closed = app.data.accounts.filter((a) => a.closed)
  const block = ({ title, list }, total = '', look = '') =>
    '<div class="accountBlock ' +
    look +
    '"><div class="flex"><h3>' +
    title +
    ' (' +
    list.length +
    ')</h3>' +
    total +
    '</div>' +
    list.map(accountLine).join('') +
    '</div>'
  const total = ({ list }) => '<b>' + fmt(list.reduce((v, a) => v + a.balance, 0)) + '</b>'
  const blocks = [
    ...groups.map((g) => block(g, groups.length > 1 ? total(g) : '')),
    ...(closed.length ? [block({ title: t('Closed'), list: closed }, '', 'closed')] : []),
  ]
  const overview =
    '<section class="accountList"><div class="balanceHeader"><div><h2>' +
    t('Total balance') +
    '</h2><strong>' +
    fmt(app.data.balance) +
    '</strong></div>' +
    (groups.some(({ list }) => list.length > 1)
      ? btn('sortAccounts', icon('sort') + t('Sort'), 'link')
      : '') +
    '</div>' +
    (blocks.join('') ||
      '<p>' + t('No accounts yet. Connect a bank to fetch your transactions.') + '</p>') +
    '</section>'
  return '<div class="accountLayout">' + overview + bankSection() + '</div>'
}
