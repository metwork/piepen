import { $, btn, esc, field, fmt, icon, modal, pick } from './dom.mjs'
import { account, app } from './state.mjs'
import { accountBadge } from './bank-icons.mjs'
import { bankSection, dataStand } from './banks.mjs'
import { save } from './sync.mjs'
import { accountGroups, placeAccount, balanceInfo } from './account-order.mjs'

export function ownerSettings() {
  modal(
    'Eigene Namen',
    '<p>Piepen erkennt Namen aus Umbuchungen. Ergänze hier Schreibweisen aus deinen Kontoauszügen, jeweils mit Vor- und Nachnamen. Trenne mehrere Namen mit Komma.</p>' +
      field(
        'Kontoinhabernamen',
        'names',
        (app.data.ownerNames || []).join(', '),
        'maxlength="500"',
      ) +
      '<p>Passende automatische Verträge findest du unter Verträge → Prüfen. Bestätigte Verträge bleiben erhalten.</p>',
    (f) => {
      app.data.ownerNames = [
        ...new Set(
          f.names
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
        ),
      ]
      save('Eigene Namen gespeichert')
    },
  )
}
function partLabel(a) {
  return a.partial === 'balance' ? 'Saldo ausstehend' : 'Buchungen ausstehend'
}
function balanceDetails(a) {
  const info = balanceInfo(a.balanceType)
  return (
    '<div class="balanceInfo"><strong>' +
    info.label +
    '</strong><b>' +
    (a.balanceAt === null ? '–' : fmt(a.balance)) +
    '</b><p>' +
    info.hint +
    '</p>' +
    '<small>' +
    dataStand(a, (stamp) => new Date(stamp).toLocaleString('de-DE')) +
    '</small>' +
    (a.shortDays
      ? '<small>Der erste Buchungsabruf wurde auf ' +
        a.shortDays +
        ' Tage verkürzt. Ältere Buchungen kannst du unter Einstellungen nachladen.</small>'
      : '') +
    '</div>'
  )
}

function reservationDetails(a) {
  const report = a.pendingReport
  if (!report) return '<p>Vormerkungen wurden noch nicht geprüft.</p>'
  const count = a.pending?.length || 0
  return (
    '<details class="holdInfo"><summary>' +
    (count === 1 ? '1 Vormerkung' : count + ' Vormerkungen') +
    icon('down') +
    '</summary><p>Geprüft am ' +
    new Date(report.checked).toLocaleString('de-DE') +
    (report.lastSeen
      ? '. Zuletzt gemeldet am ' + new Date(report.lastSeen).toLocaleDateString('de-DE')
      : '. Bisher keine gemeldet. Ob die Bank Vormerkungen unterstützt, ist noch offen') +
    '.</p><small>Bankmeldungen · ' +
    esc(report.PDNG) +
    ' vorläufig (PDNG) · ' +
    esc(report.HOLD) +
    ' reserviert (HOLD)' +
    (report.skipped ? ' · ' + esc(report.skipped) + ' nicht übernommen' : '') +
    '</small></details>'
  )
}
const kinds = { Girokonto: 'Girokonto', Sparkonto: 'Sparkonto' }
export function accountForm(a) {
  if (!a) return
  modal(
    'Kontodetails',
    (a.bank ? balanceDetails(a) + reservationDetails(a) : '') +
      field('Kontoname', 'name', a.name) +
      '<label>Kontoart' +
      pick('kind', kinds, a.kind) +
      '</label>' +
      btn('remove-' + a.id, 'Konto entfernen', 'danger'),
    (f) => {
      if (!f.name.trim()) throw Error('Bitte Kontoname eintragen.')
      a.name = f.name.trim()
      a.kind = f.kind
      save('Konto gespeichert')
    },
  )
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

export function changeAccountPlacement(control) {
  const id = control.dataset.kind ?? control.dataset.position
  const a = account(id)
  if (!a) return
  const changingKind = control.hasAttribute('data-kind')
  app.data.accounts = placeAccount(
    app.data.accounts,
    id,
    changingKind ? control.value : a.kind,
    changingKind ? undefined : Number(control.value),
  )
  save(changingKind ? 'Kontoart gespeichert' : 'Reihenfolge gespeichert')
}

function placementControls(a, i, list) {
  return (
    '<div class="accountControls">' +
    '<select aria-label="Kontoart für ' +
    esc(a.name) +
    '" data-kind="' +
    esc(a.id) +
    '">' +
    Object.keys(kinds)
      .map((kind) => '<option ' + (kind === a.kind ? 'selected' : '') + '>' + kind + '</option>')
      .join('') +
    '</select>' +
    (list.length > 1
      ? '<select aria-label="Position für ' +
        esc(a.name) +
        '" data-position="' +
        esc(a.id) +
        '">' +
        list
          .map(
            (_, j) =>
              '<option value="' +
              j +
              '" ' +
              (i === j ? 'selected' : '') +
              '>Platz ' +
              (j + 1) +
              '</option>',
          )
          .join('') +
        '</select>'
      : '') +
    '</div>'
  )
}
function accountLine(a, i, list) {
  const pending = a.pending?.length || 0
  const hint = pending
    ? pending === 1
      ? '1 Vormerkung'
      : pending + ' Vormerkungen'
    : !a.bank
      ? app.demo
        ? 'Demo'
        : 'Lokaler Bestand'
      : ''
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
    (app.arrangeAccounts ? placementControls(a, i, list) : '') +
    '</div>'
  )
}

export function accountsPage() {
  const groups = accountGroups(app.data.accounts)
  const overview =
    '<section class="accountList"><div class="balanceHeader"><div><h2>Gesamtsaldo</h2><strong>' +
    fmt(app.data.balance) +
    '</strong></div>' +
    (app.data.accounts.length
      ? '<button class="link" data-act="arrangeAccounts" aria-pressed="' +
        !!app.arrangeAccounts +
        '">' +
        (app.arrangeAccounts ? 'Fertig' : icon('sort') + 'Anordnen') +
        '</button>'
      : '') +
    '</div>' +
    (app.arrangeAccounts
      ? '<div class="placementHint">Kontoart und Platz direkt auswählen.' +
        (app.data.accounts.length > 1 ? btn('sortAccounts', 'Per Ziehen sortieren', 'link') : '') +
        '</div>'
      : '') +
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
