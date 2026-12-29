// What the buttons of the app do. Each names its action in the attribute data-act.
import { prepare, removeAccount } from '../../shared/engine.mjs'
import { decimalSign, t } from '../../shared/language.mjs'
import { manageAccess } from './access-settings.mjs'
import { accountForm, closeAccount } from './accounts.mjs'
import { amountDialog } from './amount-filter.mjs'
import { extendHistory } from './analysis.mjs'
import { api } from './api.mjs'
import { bankAccess, bankSettings, connect, renewDialog, synchronize } from './banks.mjs'
import { edit, pendingDialog } from './booking-dialog.mjs'
import { manage } from './categories.mjs'
import { pickCategory } from './category-picker.mjs'
import { newContract, planForm } from './contract-dialog.mjs'
import { contractAt } from './contract-lines.mjs'
import {
  compareDialog,
  confirmListed,
  missedDialog,
  rejectListed,
  rejectMissing,
} from './contract-review.mjs'
import { $, backLink, copyText, dialog, download, modal, notice, plainMoney } from './dom.mjs'
import { openList } from './evaluations.mjs'
import { example } from './example.mjs'
import { excludedDialog, keepName } from './excluded-accounts.mjs'
import { selectColumn } from './figures.mjs'
import { dropFilters } from './filter-bar.mjs'
import { chooseFile, importPage, undoDialog } from './import-dialog.mjs'
import { showYear } from './insights.mjs'
import { manageShops } from './merchants.mjs'
import { closeNews, showAllNews } from './news.mjs'
import { changePush, notificationSettings } from './notifications.mjs'
import { paymentDialog } from './payments.mjs'
import { toggleAmounts } from './preferences.mjs'
import { evaluations } from './render.mjs'
import { reserveForm } from './savings.mjs'
import { render, showLogin } from './screens.mjs'
import { backup, dataSettings, modelSettings, ownerSettings, settings } from './settings.mjs'
import { bookedName } from './shops.mjs'
import { skipBankAccess } from './sign-in.mjs'
import { sortAccounts } from './sort-accounts.mjs'
import { budgetForm, categoryDialog } from './spending.mjs'
import { account, app, storage } from './state.mjs'
import { openPart } from './statement-parts.mjs'
import { loadBank, save, signedIn } from './sync.mjs'
import { clearFilters } from './transactions.mjs'
import { confirmPair, rejectPair } from './transfers.mjs'

function showPeriod(offset) {
  app.monthOffset = Math.min(0, offset)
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
  notice(t('All devices signed out'))
}
const backToData = () => backLink('dataPrefs', t('Data & backup'))
function migrateDialog() {
  if (app.version !== 0 || !app.saved) return
  modal(
    t('Copy local data to the server?'),
    backToData() +
      '<p>' +
      t(
        'Accounts, transactions and rules are stored on this server. The local copy stays as it is.',
      ) +
      '</p>',
    async () => {
      app.data = prepare(structuredClone(app.saved))
      app.demo = false
      await save(t('Local data copied'))
    },
    t('Copy|local data'),
  )
}
function disconnectDialog(id) {
  modal(
    t('Disconnect?'),
    '<p>' +
      t('Piepen will no longer fetch anything from this bank. Your transactions stay.') +
      '</p>',
    async () => {
      await loadBank('disconnect', { id: id })
      dialog.close()
    },
    t('Disconnect'),
  )
}
function removeAccountDialog(id) {
  modal(
    t('Remove account?'),
    '<p>' +
      [
        t('This removes all transactions of the account.'),
        app.managed && t('It affects all synchronized devices.'),
        account(id).bank &&
          t('The account stays excluded from the bank sync until you activate it again.'),
      ]
        .filter(Boolean)
        .join(' ') +
      '</p>',
    () => {
      if (account(id).bank) {
        ;(app.data.excludedBankIds ??= []).push(id)
        keepName(id, account(id).name)
      }
      removeAccount(app.data, id, app.today)
      app.accountFilter = ''
      save(t('Account removed'))
    },
    t('Remove'),
  )
}
function resetDialog() {
  modal(
    t('Delete all your data?'),
    backToData() + '<p>' + t('This deletes all local transactions and rules.') + '</p>',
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
    t('Delete for good'),
  )
}
function exportTransactions() {
  // Spreadsheets expect a semicolon where the comma stands in the amounts.
  const separator = decimalSign() === ',' ? ';' : ','
  const titles = [t('Date'), t('Name'), t('Amount'), t('Reference'), t('Account')]
  const csv = [
    titles.join(separator),
    ...app.data.rows.map((r) =>
      [r.date, bookedName(r), plainMoney(r.amount), r.note || '', account(r.account).name]
        .map((v, i) => (i !== 2 && /^[=+@-]/.test(v) ? "'" + v : v))
        .map((v) => '"' + v.replaceAll('"', '""') + '"')
        .join(separator),
    ),
  ].join('\r\n')
  download('Piepen.csv', '\uFEFF' + csv, 'text/csv')
}

// Buttons carry either a plain action name or "name-argument" in data-act.
const actions = {
  older: () => showPeriod(app.monthOffset - 1),
  newer: () => showPeriod(app.monthOffset + 1),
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
  amountFilter: amountDialog,
  wholePurpose(button) {
    const rest = button.previousElementSibling
    rest.hidden = !rest.hidden
    button.textContent = rest.hidden ? t('… more') : t('less')
  },
  dropFilters: () => dropFilters(),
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
  allNews: showAllNews,
  // The news about a period that is over. The page is drawn once the address has changed.
  lastPeriod() {
    openPage('statistics')
    app.monthOffset = -1
  },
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
  sortAccounts: () => sortAccounts(),
  modelPrefs: () => modelSettings(),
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
  importPage: () => importPage(),
  import: chooseFile,
}
const actionsWithArgument = {
  dropFilter: (key) => dropFilters([key]),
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
  confirmListed,
  rejectListed,
  ledger(id) {
    clearFilters()
    app.accountFilter = id
    showTransactions()
  },
  hold: pendingDialog,
  payment: paymentDialog,
  part: (index) => openPart(+index),
  historyMonth: (back) => showPeriod(-back),
  history: (back) => extendHistory(+back),
  mode(name) {
    app.mode = name
    render('plot')
  },
  plan: (index) => planForm(contractAt(index)),
  confirmPair: (index) => confirmPair(+index),
  rejectPair: (index) => rejectPair(+index),
  goto: openPage,
  // The forecast of one account with what is certain, for the news that its money runs out.
  outlook(id) {
    openPage('forecast')
    Object.assign(app, { scope: id, mode: 'fixed' })
  },
  closeNews: (index) => closeNews(+index),
  renew: renewDialog,
  disconnect: disconnectDialog,
  account: (id) => accountForm(account(id)),
  remove: removeAccountDialog,
  excludeBank: async (id) => {
    await loadBank('excludeBank', { id })
    if (app.data.excludedBankIds?.includes(id))
      notice(t('Account excluded from the sync. You can activate it again at any time.'))
  },
  closeAccount,
  undoImport: undoDialog,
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
