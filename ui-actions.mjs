import { prepare } from './engine.mjs'
import {
  account,
  accountForm,
  bankSettings,
  connect,
  sortAccounts,
  synchronize,
} from './ui-accounts.mjs'
import { labelForm, manage, manageShops, shopForm } from './ui-categories.mjs'
import { contractFilters, manualForm, planForm } from './ui-contracts.mjs'
import { $, backToSettings, dialog, modal, notice, pick } from './ui-dom.mjs'
import { render } from './ui-render.mjs'
import {
  backup,
  devicePanel,
  managePasskeys,
  modelSettings,
  pushAction,
  settings,
  trainNow,
} from './ui-settings.mjs'
import { app, example, storage } from './ui-state.mjs'
import { api, loadBank, passkey, save, showLogin, unlock } from './ui-sync.mjs'
import { clearFilters, edit, inspectPair, openExpenses } from './ui-transactions.mjs'

function changeMonth(step) {
  app.monthOffset = Math.min(0, app.monthOffset + step)
  app.detail = ''
  render()
}
function changeWeek(step) {
  app.calendarPage += step
  render('week')
}
function showTransactions() {
  location.hash = 'buchungen'
  window.scrollTo(0, 0)
}
function contractFilterForm() {
  modal(
    'Verträge filtern',
    '<label>Anzeige' + pick('selection', contractFilters, app.contractFilter) + '</label>',
    (f) => {
      app.contractFilter = f.selection
      dialog.close()
      render()
    },
    'Anzeigen',
  )
}
function devicesDialog() {
  modal(
    'Geräte & Sicherheit',
    backToSettings() +
      '<div class="devicePrefs">' +
      devicePanel() +
      '</div><p class="settingsFeedback" aria-live="polite" hidden></p>',
  )
}
function openReview() {
  app.scope = ''
  app.mode = 'real'
  location.hash = 'prognose'
  setTimeout(() => $('.review')?.scrollIntoView(), 0)
}
function openModelReview() {
  dialog.close()
  clearFilters()
  app.reviewOnly = true
  if (app.page === 'Buchungen') render()
  showTransactions()
}
function openPage(name) {
  if (name === 'Statistik') {
    app.originTab = app.page === 'Analysen' ? 'Analysen' : 'Übersicht'
    app.monthOffset = 0
    app.detail = ''
  } else if (name === 'Prognose') {
    app.scope = ''
    app.mode = 'real'
    app.calendarPage = 0
  }
  dialog.close()
  clearFilters()
  const before = location.hash
  location.hash = name.toLowerCase()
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
function restoreAccount(id) {
  app.data.excludedBankIds = app.data.excludedBankIds.filter((item) => item !== id)
  return save('Konto aktiviert. Beim nächsten Bankabruf wird es erneut geladen.')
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
  order: contractFilterForm,
  clearFilters() {
    clearFilters()
    render()
  },
  clearEnd(button) {
    dialog.querySelector('[name=end]').value = ''
    button.hidden = true
  },
  newPlan: () => manualForm(),
  categories: () => manage(),
  prefCategories: () => manage(true),
  manageShops: () => manageShops(),
  newShop: () => shopForm(),
  newlabel: () => labelForm(),
  devices: devicesDialog,
  review: openReview,
  unlock: () => unlock(),
  connect: () => connect(),
  lock: signOut,
  lockAll: signOutEverywhere,
  passkeys: () => managePasskeys(),
  signin: () => passkey(false),
  push: () => pushAction('push'),
  testpush: () => pushAction('testpush'),
  unpush: () => pushAction('unpush'),
  backup: () => backup(),
  migrate: migrateDialog,
  sync: () => synchronize(),
  sortAccounts: () => sortAccounts(),
  modelPrefs: () => modelSettings(),
  trainModel: () => trainNow(),
  reviewModel: openModelReview,
  settings: () => settings(),
  bankSettings: () => bankSettings(),
  eye() {
    app.hidden = !app.hidden
    render()
  },
  close: () => dialog.close(),
  reset: resetDialog,
  export: exportTransactions,
}
const actionsWithArgument = {
  ledger(id) {
    clearFilters()
    app.accountFilter = id
    showTransactions()
  },
  detail(index) {
    app.detail = app.detail === index ? '' : index
    render()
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
