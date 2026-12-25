// Older bookings from Finanzguru: the window that shows what a file would add, the one that says
// what it has added, and the way back.
import { rowKey } from '../../shared/engine.mjs'
import { readExport } from '../../shared/finanzguru.mjs'
import {
  applyImport,
  importedAccounts,
  importedRows,
  planImport,
  undoImport,
} from '../../shared/import.mjs'
import { daysOf } from '../../shared/same-bookings.mjs'
import { accountBadge } from './bank-icons.mjs'
import { enumerate, isExcluded } from './bank-status.mjs'
import { shopTitle } from './categories.mjs'
import { backLink, boxAction, btn, date, dialog, esc, icon, modal, nearDate } from './dom.mjs'
import { plural } from './figures.mjs'
import { choiceLine, group, pageLine, part, switchLine } from './setting-lines.mjs'
import { dataSettings, openReviews } from './settings.mjs'
import { account, app } from './state.mjs'
import { save } from './sync.mjs'
import { longDate } from './transactions.mjs'

const title = 'Buchungen importieren'
const bookings = (n) => plural(n, 'Buchung', 'Buchungen')
const monthOf = (d) => date(d, { month: 'long', year: 'numeric' })
const back = () => backLink('dataPrefs', 'Daten & Backup')
const badge = (symbol) => '<span class="badge">' + icon(symbol) + '</span>'
const head = (symbol, text, note) =>
  '<div class="txSummary importHead" aria-live="polite">' +
  badge(symbol) +
  '<div><strong>' +
  text +
  '</strong>' +
  (note ? '<small>' + note + '</small>' : '') +
  '</div></div>'

// The part of the page "Daten & Backup".
export const importPart = () =>
  part(
    title,
    'Hol dir ältere Buchungen aus Finanzguru. Tippe dort oben rechts auf dein Profil und dann auf „Buchungen exportieren“.',
    btn('import', icon('upload') + '<span>Excel-Datei auswählen</span>') +
      '<input type="file" accept=".xlsx" hidden><p role="alert"></p>' +
      (app.data.imports || [])
        .map(({ id, date: day }) => ({ id, day, n: importedRows(app.data, id).length }))
        .filter(({ n }) => n)
        .map(
          ({ id, day, n }) =>
            '<div class="importLine"><span>' +
            bookings(n) +
            '<small>Am ' +
            longDate(day) +
            ' importiert</small></span>' +
            btn('undoImport-' + id, 'Rückgängig machen', 'link danger') +
            '</div>',
        )
        .join(''),
  )

export function chooseFile(button) {
  const [input, alert] = button.parentElement.querySelectorAll('input, [role=alert]')
  const label = button.querySelector('span')
  const text = label.textContent
  input.onchange = async () => {
    const [file] = input.files
    if (!file) return
    alert.textContent = ''
    label.textContent = 'Datei wird gelesen …'
    button.disabled = true
    try {
      const bytes = await file.arrayBuffer().catch(() => {
        throw Error('Die Datei lässt sich nicht öffnen.')
      })
      const plan = await planImport(app.data, await readExport(bytes), app.today)
      // The window may have been closed or changed in the meantime.
      if (dialog.open && button.isConnected) preview(plan)
    } catch (e) {
      alert.textContent = e.message
    } finally {
      // Otherwise the same file could not be chosen again.
      input.value = ''
      label.textContent = text
      button.disabled = false
    }
  }
  input.click()
}

// Bookings of an account that somebody has excluded are not wanted back without being asked for.
const isUnwanted = ({ ending }) =>
  !!ending &&
  app.links.some((link) => link.accounts.some((a) => isExcluded(a) && a.about?.iban === ending))
// Before a certain month a file mostly knows a single account.
function startHint({ complete, before }, from) {
  if (!before || from > complete) return ''
  return (
    (from < complete ? 'Vor ' + monthOf(complete) : 'Davor') +
    (before > 1 ? ' enthält die Datei viel weniger Buchungen' : ' ist nur ein Konto in der Datei')
  )
}

// What the file would add. The numbers follow the choices, and nothing happens before the button
// is pressed.
function preview(plan) {
  const { accounts, known, foreign, start, starts } = plan
  const already = known && plural(known, 'weitere ist', 'weitere sind') + ' schon in Piepen'
  const others = foreign
    ? '<p>' +
      plural(foreign, 'Buchung in anderer Währung bleibt', 'Buchungen in anderer Währung bleiben') +
      ' weg.</p>'
    : ''
  if (!accounts.length)
    return modal(
      title,
      back() +
        head(
          'check',
          'Die Datei enthält nichts Neues',
          known && plural(known, 'Buchung ist', 'Buchungen sind') + ' schon in Piepen',
        ) +
        others,
    )
  const since = ({ rows }, from) => rows.filter((r) => r.date >= from)
  const lines = accounts.map((a, i) => ({ ...a, name: 'take' + i }))
  const line = (a) =>
    switchLine(
      a.name,
      {
        badge: (a.exists && accountBadge(a.id)) || badge('accounts'),
        title: esc(a.exists ? account(a.id).name : a.account.name),
        hint: ' ',
      },
      !isUnwanted(a),
    )
  const form = modal(
    title,
    back() +
      head('upload', ' ', already) +
      '<div class="prefs">' +
      (starts.length > 1
        ? '<div class="prefGroup"><div>' +
          choiceLine(
            'from',
            { title: 'Übernehmen ab', hint: ' ' },
            Object.fromEntries(starts.map((from) => [from, monthOf(from)])),
            start,
          ) +
          '</div></div>'
        : '') +
      group('Deine Konten ergänzen', ...lines.filter((a) => a.exists).map(line)) +
      group(
        'Fehlende Konten als geschlossen anlegen',
        ...lines.filter((a) => !a.exists).map(line),
      ) +
      '</div>' +
      others,
    async () => {
      const found = new Set(app.active.flatMap((c) => [c.id, ...c.rows.map(rowKey)]))
      const taken = lines.filter((a) => form.elements[a.name].checked)
      const id = applyImport(app.data, taken, from(), app.today)
      // Without an answer from the server the list of the imports says whether it arrived.
      await save('', (failed) => (failed ? dataSettings() : result(id, found)))
    },
    'Importieren',
  )
  const from = () => form.elements.from?.value || start
  const update = () => {
    let total = 0
    for (const a of lines) {
      const rows = since(a, from())
      const row = form.elements[a.name].closest('.prefRow')
      row.hidden = !rows.length
      if (!rows.length) continue
      const { last } = daysOf(rows)
      row.querySelector('small').textContent =
        bookings(rows.length) +
        ' bis ' +
        (a.exists ? nearDate(last) : monthOf(last)) +
        (isUnwanted(a) ? ' · vom Abruf ausgeschlossen' : '')
      if (form.elements[a.name].checked) total += rows.length
    }
    for (const box of form.querySelectorAll('.prefGroup'))
      box.hidden = !box.querySelector('.prefRow:not([hidden])')
    form.querySelector('.txSummary strong').textContent =
      plural(total, 'Buchung kommt', 'Buchungen kommen') + ' dazu'
    if (form.elements.from)
      form.elements.from.closest('.prefRow').querySelector('small').textContent = startHint(
        plan,
        from(),
      )
    form.querySelector(':scope > .primary').disabled = !total
  }
  form.onchange = update
  update()
}

// What the older bookings have changed.
function result(id, found) {
  const rows = importedRows(app.data, id)
  const { first, last } = daysOf(rows)
  const contracts = app.active.filter(
    (c) => !found.has(c.id) && !c.rows.some((r) => found.has(rowKey(r))),
  )
  const open = openReviews()
  const lines = [
    contracts.length &&
      pageLine('goto-contracts', {
        symbol: 'contracts',
        title: plural(contracts.length, 'Vertrag', 'Verträge') + ' neu erkannt',
        hint: esc(enumerate(contracts.map(shopTitle))),
      }),
    open &&
      pageLine('reviewModel', {
        symbol: 'check',
        title: bookings(open) + ' prüfen',
        hint: 'Ihre Kategorie ist noch offen',
      }),
  ].filter(Boolean)
  modal(
    title,
    head(
      'check',
      bookings(rows.length) + ' importiert',
      [...new Set([first, last].map(monthOf))].join(' bis '),
    ) +
      (lines.length
        ? '<div class="prefs"><div class="prefGroup"><div>' + lines.join('') + '</div></div></div>'
        : '') +
      boxAction(
        btn('undoImport-' + id, 'Import rückgängig machen', 'link danger'),
        'Geht auch später unter „Daten & Backup“.',
      ),
  )
}

export function undoDialog(id) {
  const accounts = importedAccounts(app.data, id).length
  modal(
    'Import rückgängig machen?',
    back() +
      '<p>Damit ' +
      (importedRows(app.data, id).length === 1 ? 'wird ' : 'werden ') +
      bookings(importedRows(app.data, id).length) +
      (accounts ? ' und ' + plural(accounts, 'Konto', 'Konten') : '') +
      ' entfernt, auch was du daran geändert hast.</p>',
    () => {
      undoImport(app.data, id, app.today)
      app.accountFilter = ''
      return save('Import rückgängig gemacht', () => dataSettings())
    },
    'Rückgängig machen',
  )
}
