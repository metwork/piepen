import { prepare } from '../../shared/engine.mjs'
import {
  account,
  accountForm,
  bankSettings,
  ownerSettings,
  connect,
  sortAccounts,
  synchronize,
} from './accounts.mjs'
import { pickCategory } from './category-picker.mjs'
import { labelForm, manage, manageShops, shopForm } from './categories.mjs'
import {
  manualForm,
  planForm,
  compareDialog,
  missedDialog,
  rejectMissing,
  rejectSuggestion,
} from './contracts.mjs'
import { $, dialog, modal, notice } from './dom.mjs'
import {
  budgetForm,
  categoryDialog,
  openList,
  reserveForm,
  selectColumn,
  showYear,
} from './insights.mjs'
import { toggleAmounts } from './preferences.mjs'
import { render } from './render.mjs'
import {
  backup,
  changePush,
  dataSettings,
  manageAccess,
  modelSettings,
  notificationSettings,
  settings,
  trainNow,
} from './settings.mjs'
import { app, example, storage } from './state.mjs'
import { api, loadBank, save, showLogin } from './sync.mjs'
import {
  clearFilters,
  edit,
  pendingDialog,
  paymentDialog,
  inspectPair,
  openExpenses,
} from './transactions.mjs'

function changeMonth(step) {
  app.monthOffset = Math.min(0, app.monthOffset + step)
  render('week')
  $('.calendarNav')?.scrollIntoView({ block: 'nearest' })
}
function changeWeek(step) {
  app.calendarPage += step
  render('week')
}
function showTransactions() {
  location.hash = 'transactions'
  window.scrollTo(0, 0)
}
function openReview() {
  app.scope = ''
  app.mode = 'real'
  location.hash = 'forecast'
  setTimeout(() => $('.review')?.scrollIntoView(), 0)
}
function openModelReview() {
  dialog.close()
  clearFilters()
  app.reviewOnly = true
  if (app.page === 'transactions') render()
  showTransactions()
}
function openPage(name) {
  // Returning from a list of bookings keeps the period it belongs to.
  if (name === 'statistics' || (name === 'spending' && !app.expenseSelection)) {
    app.monthOffset = 0
  } else if (name === 'forecast') {
    app.scope = ''
    app.mode = 'real'
    app.calendarPage = 0
  }
  dialog.close()
  clearFilters()
  const before = location.hash
  location.hash = name
  if (before === location.hash) render()
  window.scrollTo(0, 0)
}
async function signOut() {
  try {
    await api('logout')
  } finally {
    showLogin()
  }
}
async function signOutEverywhere() {
  await api('logout-all')
  showLogin()
  notice('Alle Geräte abgemeldet')
}
function migrateDialog() {
  if (app.version !== 0 || !app.saved) return
  modal(
    'Lokale Daten übernehmen?',
    '<p>Konten, Umsätze und Regeln werden auf diesem Server gespeichert. Die bisherige lokale Kopie bleibt bestehen.</p>',
    async () => {
      app.data = prepare(structuredClone(app.saved))
      app.demo = false
      await save('Übernommen')
    },
    'Übernehmen',
  )
}
function disconnectDialog(id) {
  modal(
    'Verbindung trennen?',
    '<p>Die Sitzung wird bei Enable Banking beendet und die serverseitige Kopie gelöscht. Die bereits synchronisierten Buchungen bleiben erhalten.</p>',
    async () => {
      await loadBank('disconnect', { id: id })
      dialog.close()
    },
    'Verbindung trennen',
  )
}
function removeAccountDialog(id) {
  modal(
    'Konto entfernen?',
    '<p>Damit werden alle Buchungen des Kontos entfernt.' +
      (app.managed ? ' Das betrifft alle synchronisierten Geräte.' : '') +
      (account(id).bank
        ? ' Das Konto bleibt vom Bankabruf ausgeschlossen, bis du es wieder aktivierst.'
        : '') +
      '</p>',
    () => {
      if (account(id).bank) (app.data.excludedBankIds ??= []).push(id)
      for (const [k, p] of Object.entries(app.data.plans))
        if (p.source?.account === id) {
          delete app.data.plans[k]
          delete app.data.cycles[k]
        }
      app.data.accounts = app.data.accounts.filter((x) => x.id !== id)
      app.data.rows = app.data.rows.filter((x) => x.account !== id)
      app.accountFilter = ''
      save('Konto entfernt')
    },
    'Entfernen',
  )
}
async function restoreAccount(id) {
  app.data.excludedBankIds = app.data.excludedBankIds.filter((item) => item !== id)
  await save('Konto aktiviert. Beim nächsten Bankabruf wird es erneut geladen.')
  await loadBank()
}
function resetDialog() {
  modal(
    'Alle eigenen Daten löschen?',
    '<p>Damit gehen alle lokalen Buchungen und Regeln verloren.</p>',
    () => {
      localStorage.removeItem(storage)
      sessionStorage.removeItem('fm-access')
      app.token = ''
      app.links = []
      app.demo = true
      app.data = example()
      dialog.close()
      render()
    },
    'Endgültig löschen',
  )
}
function exportTransactions() {
  const csv = [
    'Datum;Name;Betrag;Verwendungszweck;Konto',
    ...app.data.rows.map((r) =>
      [
        r.date,
        r.name,
        (r.amount / 100).toFixed(2).replace('.', ','),
        r.note || '',
        account(r.account).name,
      ]
        .map((v, i) => (i !== 2 && /^[=+@-]/.test(v) ? "'" + v : v))
        .map((v) => '"' + v.replaceAll('"', '""') + '"')
        .join(';'),
    ),
  ].join('\r\n')
  const link = document.createElement('a')
  link.download = 'Piepen.csv'
  link.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

// Buttons carry either a plain action name or "name-argument" in data-act.
const actions = {
  older: () => changeMonth(-1),
  newer: () => changeMonth(1),
  prevWeek: () => changeWeek(-1),
  nextWeek: () => changeWeek(1),
  clearFilters() {
    clearFilters()
    render()
  },
  clearEnd(button) {
    dialog.querySelector('[name=end]').value = ''
    button.hidden = true
  },
  newPlan: () => manualForm(),
  newBudget: () => budgetForm(),
  reserve: () => reserveForm(),
  column: selectColumn,
  prefCategories: () => manage(),
  pickCategory,
  filters(button) {
    app.filtersOpen = button.ariaExpanded !== 'true'
    render()
  },
  moreRows() {
    app.rowLimit += 100
    render()
  },
  manageShops: () => manageShops(),
  newShop: () => shopForm(),
  newlabel: () => labelForm(),
  dataPrefs: () => dataSettings(),
  notifications: () => notificationSettings(),
  review: openReview,
  connect: () => connect(),
  lock: signOut,
  lockAll: signOutEverywhere,
  access: () => manageAccess(),
  push: () => changePush('push'),
  testpush: () => changePush('testpush'),
  unpush: () => changePush('unpush'),
  backup: () => backup(),
  migrate: migrateDialog,
  sync: () => synchronize(),
  retryFailed: () => synchronize(true),
  arrangeAccounts: () => {
    app.arrangeAccounts = !app.arrangeAccounts
    render()
    $('[data-act=arrangeAccounts]').focus({ preventScroll: true })
  },
  sortAccounts: () => sortAccounts(),
  modelPrefs: () => modelSettings(),
  trainModel: () => trainNow(),
  reviewModel: openModelReview,
  settings: () => settings(),
  ownerSettings,
  bankSettings: () => bankSettings(),
  eye() {
    toggleAmounts()
    render()
  },
  close: () => dialog.close(),
  reset: resetDialog,
  export: exportTransactions,
}
const actionsWithArgument = {
  budget: budgetForm,
  compareCategory: (index) => categoryDialog(+index),
  entries: (index) => openList(+index),
  year(value) {
    showYear(value)
    render('week')
  },
  compare: compareDialog,
  missed: missedDialog,
  rejectMissing,
  rejectSuggestion,
  ledger(id) {
    clearFilters()
    app.accountFilter = id
    showTransactions()
  },
  hold: pendingDialog,
  payment: paymentDialog,
  historyMonth(index) {
    changeMonth(-Number(index))
  },

  expense: (index) => openExpenses(+index),
  mode(name) {
    app.mode = name
    render('plot')
  },
  label: (index) => labelForm(app.categoryList[+index]),
  plan: (index) => planForm([...app.active, ...app.suggestions][+index]),
  pair: (index) => inspectPair(+index),
  goto: openPage,
  disconnect: disconnectDialog,
  account: (id) => accountForm(account(id)),
  remove: removeAccountDialog,
  excludeBank: async (id) => {
    if (app.bankBusy || app.saving)
      return notice('Bitte warte, bis der laufende Vorgang beendet ist.')
    await loadBank('excludeBank', { id, version: app.version })
    if (app.data.excludedBankIds?.includes(id))
      notice('Konto vom Abruf ausgeschlossen. Du kannst es jederzeit wieder aktivieren.')
  },
  restoreAccount,
  edit: (index) => edit(+index),
}

export async function runAction(button) {
  const act = button.dataset.act
  const split = act.indexOf('-')
  const name = split < 0 ? act : act.slice(0, split)
  const table = split < 0 ? actions : actionsWithArgument
  // Some dialogs attach their own click handlers instead.
  if (!Object.hasOwn(table, name)) return
  try {
    await table[name](split < 0 ? button : act.slice(split + 1))
  } catch (e) {
    notice(e.message)
  }
}
