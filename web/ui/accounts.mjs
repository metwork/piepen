import { containsPending, sum } from '../../shared/engine.mjs'
import { accountGroups } from './account-order.mjs'
import { accountBadge } from './bank-icons.mjs'
import { clock } from './bank-status.mjs'
import { bankSection } from './banks.mjs'
import {
  $,
  boxAction,
  btn,
  esc,
  fmt,
  icon,
  modal,
  nameHeader,
  offerRenaming,
  offerSaving,
  pick,
} from './dom.mjs'
import { plural } from './figures.mjs'
import { app } from './state.mjs'
import { save } from './sync.mjs'
import { signedAmount } from './transactions.mjs'

function partLabel(a) {
  return a.partial === 'balance' ? 'Saldo ausstehend' : 'Buchungen ausstehend'
}
const kinds = { Girokonto: 'Girokonto', Sparkonto: 'Sparkonto' }
const line = (label, value, hint) =>
  '<div class="txRow"><span>' +
  label +
  '</span><span><b>' +
  value +
  '</b>' +
  (hint ? '<small>' + hint + '</small>' : '') +
  '</span></div>'
function reservations(a) {
  const held = a.pending || []
  if (!held.length) return line('Vorgemerkt', 'Nichts')
  const total = sum(held)
  // Not every bank says what its balance consists of.
  const known = containsPending(a)
    ? 'schon'
    : ['ITBD', 'CLBD'].includes(a.balanceType) && 'noch nicht'
  return line(
    'Vorgemerkt',
    plural(held.length, 'Umsatz', 'Umsätze') + ' · ' + signedAmount({ amount: total }),
    known && 'Im Kontostand ' + known + (total > 0 ? ' enthalten' : ' abgezogen'),
  )
}
export function accountForm(a) {
  if (!a) return
  const link = app.links.find((l) => l.accounts.some((x) => x.id === a.id))
  const automatic = link?.accounts.find((x) => x.id === a.id).name || a.name
  const asOf = (stamp = a.updated) =>
    stamp ? 'Stand ' + clock(Date.parse(stamp)) : 'Noch nicht abgerufen'
  const balance = asOf(a.balanceAt)
  const bookings = asOf(a.transactionsAt)
  const form = modal(
    'Konto',
    nameHeader({
      badge: accountBadge(a.id) || '<span class="badge">' + icon('accounts') + '</span>',
      name: a.name,
      note: a.bank ? (link ? esc(link.name) + ' · ' : '') + balance : withoutBank(),
      end: '<b>' + (a.balanceAt === null ? '–' : fmt(a.balance)) + '</b>',
      label: 'Name des Kontos',
      value: a.name,
      automatic,
    }) +
      '<div class="txBox txPlain"><label class="txRow"><span>Kontoart</span>' +
      pick('kind', kinds, a.kind) +
      '</label>' +
      (a.bank ? reservations(a) : '') +
      // A fetch that was cut short renews only one of the two.
      (bookings !== balance || a.shortDays
        ? line(
            'Buchungen',
            bookings,
            a.shortDays &&
              'Beim ersten Abruf nur ' +
                a.shortDays +
                ' Tage. Ältere lädst du in den Einstellungen unter „Bankabruf“ nach.',
          )
        : '') +
      '</div>' +
      boxAction(
        btn('remove-' + a.id, 'Konto entfernen', 'link danger'),
        'Seine Buchungen verschwinden aus Piepen, auch aus den Analysen.',
      ),
    (f) => {
      a.name = f.title.trim() || automatic
      a.kind = f.kind
      return save('Konto gespeichert')
    },
  )
  form.querySelector(':scope > .primary').hidden = true
  form.onchange = ({ target }) => offerSaving(target)
  offerRenaming(form)
}

export function sortAccounts() {
  const groups = accountGroups(app.data.accounts)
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
              '<div class="orderRow"><select aria-label="Position für ' +
              esc(a.name) +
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
    'Konten sortieren',
    '<p>Am Griff ziehen oder links die Position auswählen.</p><div id="accountOrder">' +
      content +
      '</div>',
    () => {
      app.data.accounts = groups.flatMap((g) => g.list)
      save('Reihenfolge gespeichert')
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

const withoutBank = () => (app.demo ? 'Demo' : 'Ohne Bankabruf')
function accountLine(a) {
  const pending = a.pending?.length
  const hint = pending
    ? plural(pending, 'vorgemerkter Umsatz', 'vorgemerkte Umsätze')
    : a.bank
      ? ''
      : withoutBank()
  return (
    '<div class="accountEntry">' +
    btn(
      'account-' + a.id,
      (accountBadge(a.id) || '<span class="badge">' + icon('accounts') + '</span>') +
        '<span>' +
        esc(a.name) +
        (a.partial ? '<small>Teilweise synchronisiert · ' + partLabel(a) + '</small>' : '') +
        (hint ? '<small>' + hint + '</small>' : '') +
        '</span><b>' +
        (a.balanceAt === null ? '–' : fmt(a.balance)) +
        '</b>' +
        icon('right'),
      'row acct',
    ) +
    '</div>'
  )
}

export function accountsPage() {
  const groups = accountGroups(app.data.accounts)
  const overview =
    '<section class="accountList"><div class="balanceHeader"><div><h2>Gesamtsaldo</h2><strong>' +
    fmt(app.data.balance) +
    '</strong></div>' +
    (groups.some(({ list }) => list.length > 1)
      ? btn('sortAccounts', icon('sort') + 'Sortieren', 'link')
      : '') +
    '</div>' +
    (groups
      .map(
        ({ title, list }) =>
          '<div class="accountBlock"><div class="flex"><h3>' +
          title +
          ' (' +
          list.length +
          ')</h3>' +
          (groups.length > 1
            ? '<b>' + fmt(list.reduce((sum, a) => sum + a.balance, 0)) + '</b>'
            : '') +
          '</div>' +
          list.map(accountLine).join('') +
          '</div>',
      )
      .join('') || '<p>Noch keine Konten. Verbinde eine Bank, um deine Umsätze abzurufen.</p>') +
    '</section>'
  return '<div class="accountLayout">' + overview + bankSection() + '</div>'
}
