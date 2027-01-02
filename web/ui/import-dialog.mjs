// Older bookings from Finanzguru: the page with the way to the file, the window that shows what it
// would add, the one that says what it has added, and the way back.
import { rowKey } from '../../shared/engine.mjs'
import { readExport } from '../../shared/finanzguru.mjs'
import {
  applyImport,
  importedAccounts,
  importedRows,
  planImport,
  undoImport,
} from '../../shared/import.mjs'
import { listed, plural, t } from '../../shared/language.mjs'
import { daysOf } from '../../shared/same-bookings.mjs'
import { accountBadge } from './bank-icons.mjs'
import { enumerate, isExcluded } from './bank-status.mjs'
import { longDate } from './bookings.mjs'
import {
  backLink,
  boxAction,
  btn,
  date,
  dialog,
  esc,
  icon,
  modal,
  nearDate,
  saveButton,
} from './dom.mjs'
import { choiceLine, factLine, group, pageLine, switchLine } from './setting-lines.mjs'
import { openReviews } from './settings.mjs'
import { shopTitle } from './shops.mjs'
import { account, app } from './state.mjs'
import { save } from './sync.mjs'

const title = () => t('Import transactions')
const bookings = (n) => plural(n, '{n} transaction', '{n} transactions')
const monthOf = (d) => date(d, { month: 'long', year: 'numeric' })
const badge = (symbol) => '<span class="badge">' + icon(symbol) + '</span>'
const head = (symbol, text, note) =>
  '<div class="txSummary importHead" aria-live="polite">' +
  badge(symbol) +
  '<div><strong>' +
  text +
  '</strong>' +
  (note ? '<small>' + note + '</small>' : '') +
  '</div></div>'

export function importPage() {
  const imports = (app.data.imports || [])
    .map(({ id, date: day }) => ({ id, day, n: importedRows(app.data, id).length }))
    .filter(({ n }) => n)
  modal(
    title(),
    backLink('dataPrefs', t('Data & backup')) +
      '<ol class="steps"><li>' +
      t('In Finanzguru, tap your profile at the top right.') +
      '</li><li>' +
      t('Choose “Buchungen exportieren”.') +
      '</li><li>' +
      t('Upload the file here.') +
      '</li></ol><div class="importFile">' +
      btn('import', icon('upload') + '<span>' + t('Choose an Excel file') + '</span>', 'primary') +
      '<input type="file" accept=".xlsx" hidden><p role="alert"></p></div>' +
      (imports.length
        ? '<div class="prefs">' +
          group(
            t('Imported so far'),
            ...imports.map(({ id, day, n }) =>
              factLine(
                { title: bookings(n), hint: t('On {day}', { day: longDate(day) }) },
                btn('undoImport-' + id, t('Undo'), 'link danger'),
              ),
            ),
          ) +
          '</div>'
        : ''),
  )
}

export function chooseFile(button) {
  const [input, alert] = button.parentElement.querySelectorAll('input, [role=alert]')
  const label = button.querySelector('span')
  const text = label.textContent
  input.onchange = async () => {
    const [file] = input.files
    if (!file) return
    alert.textContent = ''
    label.textContent = t('Reading the file…')
    button.disabled = true
    try {
      const bytes = await file.arrayBuffer().catch(() => {
        throw Error(t('The file cannot be opened.'))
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
  const month = { month: monthOf(complete) }
  if (before > 1)
    return from < complete
      ? t('Before {month} the file has far fewer transactions', month)
      : t('Before that the file has far fewer transactions')
  return from < complete
    ? t('Before {month} the file has only one account', month)
    : t('Before that the file has only one account')
}

// The name of a bank can be too long for one line. The last digits of the number stay together.
const accountTitle = (name) => esc(name).replace(/…\d+$/, '<span class="accountEnd">$&</span>')

// What the file would add. The numbers follow the choices, and nothing happens before the button
// is pressed.
const otherFile = () => backLink('importPage', t('Choose another file'))
function preview(plan) {
  const { accounts, known, foreign, start, starts } = plan
  const already =
    known && plural(known, '{n} more is already in Piepen', '{n} more are already in Piepen')
  const others = foreign
    ? '<p>' +
      plural(
        foreign,
        '{n} transaction in another currency is left out.',
        '{n} transactions in another currency are left out.',
      ) +
      '</p>'
    : ''
  if (!accounts.length)
    return modal(
      title(),
      otherFile() +
        head(
          'check',
          t('The file contains nothing new'),
          known &&
            plural(
              known,
              '{n} transaction is already in Piepen',
              '{n} transactions are already in Piepen',
            ),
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
        title: accountTitle(a.exists ? account(a.id).name : a.account.name),
        hint: ' ',
      },
      !isUnwanted(a),
    )
  const form = modal(
    title(),
    otherFile() +
      head('upload', ' ', already) +
      '<div class="prefs">' +
      (starts.length > 1
        ? '<div class="prefGroup"><div>' +
          choiceLine(
            'from',
            { title: t('Import from'), hint: ' ' },
            Object.fromEntries(starts.map((from) => [from, monthOf(from)])),
            start,
          ) +
          '</div></div>'
        : '') +
      group(t('Add to your accounts'), ...lines.filter((a) => a.exists).map(line)) +
      group(
        t('Create missing accounts as closed ones'),
        ...lines.filter((a) => !a.exists).map(line),
      ) +
      '</div>' +
      others,
    async () => {
      const found = new Set(app.active.flatMap((c) => [c.id, ...c.rows.map(rowKey)]))
      const taken = lines.filter((a) => form.elements[a.name].checked)
      const id = applyImport(app.data, { ...plan, accounts: taken }, from(), app.today)
      // Without an answer from the server the list of the imports says whether it arrived.
      await save('', (failed) => (failed ? importPage() : result(id, found)))
    },
    t('Import'),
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
        plural(rows.length, '{n} transaction until {day}', '{n} transactions until {day}', {
          day: a.exists ? nearDate(last) : monthOf(last),
        }) + (isUnwanted(a) ? ' · ' + t('excluded from the sync') : '')
      if (form.elements[a.name].checked) total += rows.length
    }
    for (const box of form.querySelectorAll('.prefGroup'))
      box.hidden = !box.querySelector('.prefRow:not([hidden])')
    form.querySelector('.txSummary strong').textContent = plural(
      total,
      '{n} transaction will be added',
      '{n} transactions will be added',
    )
    if (form.elements.from)
      form.elements.from.closest('.prefRow').querySelector('small').textContent = startHint(
        plan,
        from(),
      )
    saveButton(form).disabled = !total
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
        title: plural(contracts.length, '{n} new contract detected', '{n} new contracts detected'),
        hint: esc(enumerate(contracts.map(shopTitle))),
      }),
    open &&
      pageLine('reviewModel', {
        symbol: 'check',
        title: plural(open, 'Review {n} transaction', 'Review {n} transactions'),
        hint: t('Their category is still open'),
      }),
  ].filter(Boolean)
  modal(
    title(),
    head(
      'check',
      plural(rows.length, '{n} transaction imported', '{n} transactions imported'),
      first.slice(0, 7) === last.slice(0, 7)
        ? monthOf(first)
        : t('{from} to {to}', { from: monthOf(first), to: monthOf(last) }),
    ) +
      (lines.length
        ? '<div class="prefs"><div class="prefGroup"><div>' + lines.join('') + '</div></div></div>'
        : '') +
      boxAction(
        btn('undoImport-' + id, t('Undo import'), 'link danger'),
        t('Also possible later under “Import transactions”.'),
      ),
  )
}

export function undoDialog(id) {
  const n = importedRows(app.data, id).length
  const accounts = importedAccounts(app.data, id).length
  const what = {
    what: accounts
      ? listed([bookings(n), plural(accounts, '{n} account', '{n} accounts')])
      : bookings(n),
  }
  modal(
    t('Undo the import?'),
    backLink('importPage', title()) +
      '<p>' +
      (n === 1
        ? t('This removes {what}, including what you have changed in it.', what)
        : t('This removes {what}, including what you have changed in them.', what)) +
      '</p>',
    () => {
      undoImport(app.data, id, app.today)
      app.accountFilter = ''
      return save(t('Import undone'), () => importPage())
    },
    t('Undo'),
  )
}
