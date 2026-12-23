import { prepare } from '../../shared/engine.mjs'
import { accountForm, sortAccounts } from './accounts.mjs'
import { bankAccess, copyText } from './bank-access.mjs'
import { bankSettings, connect, renewDialog, synchronize } from './banks.mjs'
import { pickCategory } from './category-picker.mjs'
import { manage, manageShops } from './categories.mjs'
import { newContract, planForm } from './contract-dialog.mjs'
import { compareDialog, missedDialog, rejectMissing, rejectSuggestion } from './contracts.mjs'
import { $, backLink, dialog, modal, notice } from './dom.mjs'
import { excludedDialog, keepName } from './excluded-accounts.mjs'
import { selectColumn } from './figures.mjs'
import { budgetForm, categoryDialog, openList, reserveForm, showYear } from './insights.mjs'
import { toggleAmounts } from './preferences.mjs'
import { evaluations, render } from './render.mjs'
import {
  backup,
  changePush,
  dataSettings,
  manageAccess,
  modelSettings,
  notificationSettings,
  ownerSettings,
  settings,
  trainNow,
} from './settings.mjs'
import { showLogin, skipBankAccess } from './sign-in.mjs'
import { account, app, example, storage } from './state.mjs'
import { api, loadBank, save, signedIn } from './sync.mjs'
import { clearFilters, edit, pendingDialog, paymentDialog } from './transactions.mjs'
import { confirmPair, rejectPair } from './transfers.mjs'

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
function openModelReview() {
  dialog.close()
  clearFilters()
  app.reviewOnly = true
  if (app.page === 'transactions') render()
  showTransactions()
}
function openPage(name) {
  // The evaluations share their period, also on the way back from a list of bookings.
  const returning = Object.hasOwn(evaluations, app.page) || app.expenseSelection
  if (!returning || name === app.page) app.monthOffset = 0
  if (!app.expenseSelection) {
    app.year = 0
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
// On small screens the bank connections stand below the accounts, otherwise beside them. The
// page is there once the address has changed.
function showBanks() {
  openPage('accounts')
  const show = () => {
    const list = $('.bankList')
    if (list?.getBoundingClientRect().top > innerHeight / 2) list.scrollIntoView()
  }
  window.addEventListener('hashchange', show, { once: true })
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
const backToData = () => backLink('dataPrefs', 'Daten & Backup')
function migrateDialog() {
  if (app.version !== 0 || !app.saved) return
  modal(
    'Lokale Daten übernehmen?',
    backToData() +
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
      if (account(id).bank) {
        ;(app.data.excludedBankIds ??= []).push(id)
        keepName(id, account(id).name)
      }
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
function resetDialog() {
  modal(
    'Alle eigenen Daten löschen?',
    backToData() + '<p>Damit gehen alle lokalen Buchungen und Regeln verloren.</p>',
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
  newPlan: () => newContract(),
  newBudget: () => budgetForm(),
  reserve: () => reserveForm(),
  column: selectColumn,
  prefCategories: () => manage(),
  pickCategory,
  wholePurpose(button) {
    const rest = button.previousElementSibling
    rest.hidden = !rest.hidden
    button.textContent = rest.hidden ? '… mehr' : 'weniger'
  },
  filters(button) {
    app.filtersOpen = button.ariaExpanded !== 'true'
    render()
  },
  moreRows() {
    app.rowLimit += 100
    render()
  },
  newOnly() {
    app.newOnly = !app.newOnly
    app.rowLimit = 50
    render()
    $('[data-act=newOnly]')?.focus({ preventScroll: true })
  },
  showBanks,
  manageShops: () => manageShops(),
  dataPrefs: () => dataSettings(),
  notifications: () => notificationSettings(),
  connect: () => connect(),
  bankAccess: () => bankAccess(),
  skipBankAccess: () => skipBankAccess(),
  openApp: () => signedIn(),
  copyText,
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
  mode(name) {
    app.mode = name
    render('plot')
  },
  plan: (index) => planForm([...app.active, ...app.suggestions][+index]),
  confirmPair: (index) => confirmPair(+index),
  rejectPair: (index) => rejectPair(+index),
  goto: openPage,
  renew: renewDialog,
  disconnect: disconnectDialog,
  account: (id) => accountForm(account(id)),
  remove: removeAccountDialog,
  excludeBank: async (id) => {
    await loadBank('excludeBank', { id })
    if (app.data.excludedBankIds?.includes(id))
      notice('Konto vom Abruf ausgeschlossen. Du kannst es jederzeit wieder aktivieren.')
  },
  excluded: excludedDialog,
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
