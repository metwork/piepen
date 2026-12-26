// The bank connections: syncing, their list on the accounts page and their dialogs.
import { day as daysFrom, historyRanges, syncIntervals } from '../../shared/engine.mjs'
import { byName, listed, locale, plural, t } from '../../shared/language.mjs'
import { api } from './api.mjs'
import { setUpAccess } from './bank-access.mjs'
import { bankBadge } from './bank-icons.mjs'
import {
  accountName,
  bankOverview,
  bankState,
  failureText,
  isFetched,
  isHeld,
  showProgress,
  syncLabel,
} from './bank-status.mjs'
import {
  backLink,
  backToSettings,
  btn,
  date,
  dialog,
  esc,
  icon,
  modal,
  notice,
  pick,
} from './dom.mjs'
import { excludedAccounts } from './excluded-accounts.mjs'
import { fold, foldState } from './figures.mjs'
import { choiceLine, factLine, group, pageLine, switchLine } from './setting-lines.mjs'
import { account, app } from './state.mjs'
import { follow, inTurn, loadBank, report } from './sync.mjs'

export function syncAction() {
  if (!app.managed) return ''
  if (!app.links.length)
    return app.page === 'accounts' ? '' : btn('connect', t('Connect bank'), 'primary')
  if (!app.bankReady) return ''
  return (
    '<button type="button" class="primary" data-act="sync"' +
    (app.progress ? ' disabled' : '') +
    '>' +
    icon('sync') +
    syncLabel() +
    '</button>'
  )
}

export async function synchronize(failedOnly = false) {
  if (app.progress || app.saving) return
  app.progress = { total: 0, done: 0, added: 0, active: [] }
  showProgress()
  try {
    const status = await api('sync', { failedOnly })
    // A one-time import occupies the banks as well, but reports no progress.
    if (!status.progress) return notice(t('A bank sync is already running.'))
    const result = await follow(status)
    if (result) report(result, failedOnly)
  } catch (e) {
    notice(e.message)
  } finally {
    app.progress = null
    showProgress()
  }
}

// How old the data of an account is. The two parts can differ after a partial fetch.
function dataStand(a, time) {
  if (!a?.updated) return t('No successful sync yet')
  if (
    !a.partial &&
    (!a.balanceAt || !a.transactionsAt || time(a.balanceAt) === time(a.transactionsAt))
  )
    return t('Last successful sync') + ' · ' + time(a.updated)
  const part = (label, stamp) => label + ' · ' + (stamp ? time(stamp) : t('not fetched yet'))
  return [
    ...(a.partial ? [t('Partly synchronized')] : []),
    part(t('Balance|fetched'), a.balanceAt),
    part(t('Transactions'), a.transactionsAt),
  ].join('<br>')
}
function bankDiagnostics(accounts, time) {
  const modes = {
    regular: t('Automatic'),
    manual: t('Manual'),
    retry: t('Retry'),
    history: t('Backfill'),
    opening: t('On opening'),
  }
  const stages = {
    balance: t('Balance|fetched'),
    transactions: t('Transactions'),
    consent: t('Consent'),
    complete: t('Completed'),
  }
  const duration = (ms) =>
    ms < 1000
      ? ms + ' ms'
      : (ms / 1000).toLocaleString(locale, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }) + ' s'
  const entries = accounts
    .flatMap((a, index) => (a.diagnostics || []).map((event) => ({ ...event, number: index + 1 })))
    .sort((a, b) => b.at - a.at)
  if (!entries.length) return ''
  return (
    '<details class="bankDiagnostics"><summary>' +
    t('Diagnostic log') +
    icon('down') +
    '</summary><small>' +
    t('Up to 12 syncs per account. The numbers follow the order above.') +
    '</small><ol>' +
    entries
      .map(
        (e) =>
          '<li><small>' +
          time(e.at) +
          ' · ' +
          t('Account {n}', { n: e.number }) +
          ' · ' +
          modes[e.mode] +
          (e.visit ? ' ' + t('with IP address') : '') +
          (Number.isFinite(e.durationMs) ? ' · ' + duration(e.durationMs) : '') +
          '</small>' +
          stages[e.stage] +
          (e.page > 1 ? ' ' + t('(page {n})', { n: e.page }) : '') +
          ' · ' +
          esc(failureText(e)) +
          (e.code ? '<small>' + esc(e.code) + '</small>' : '') +
          '</li>',
      )
      .join('') +
    '</ol></details>'
  )
}

// The bank no longer knows the account, so it may be closed.
const isUnknown = (failure) =>
  !!failure &&
  (failure.code
    ? ['ACCOUNT_DOES_NOT_EXIST', 'ASPSP_ACCOUNT_NOT_ACCESSIBLE'].includes(failure.code)
    : failure.status === 404)
function bankDetails(link, renewable) {
  const time = (ms) =>
    t('{time}|o’clock', {
      time: new Date(ms).toLocaleString(locale, {
        day: '2-digit',
        month: '2-digit',
        year: new Date(ms).getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    })
  const stages = {
    balance: t('Balance|fetched'),
    transactions: t('Transactions'),
    consent: t('Consent'),
  }
  const accounts = link.accounts.filter(isFetched)
  const status = (a) => {
    const imported = account(a.id)
    return (
      '<div class="bankAccountStatus"><b>' +
      esc(accountName(a)) +
      '</b><small>' +
      dataStand(imported, time) +
      '</small>' +
      (a.failure
        ? '<p>' + stages[a.failure.stage] + ' · ' + esc(failureText(a.failure)) + '</p>'
        : a.failed
          ? '<p>' + t('Sync outstanding') + '</p>'
          : '') +
      (a.retryDue
        ? '<small>' +
          t('Automatic retry') +
          ' · ' +
          time(a.retryDue) +
          (a.retryStages?.length
            ? ' · ' + listed(a.retryStages.map((stage) => stages[stage]))
            : '') +
          '</small>'
        : '') +
      (!imported
        ? btn('excludeBank-' + esc(a.id), t('Exclude from sync'), 'link')
        : isUnknown(a.failure)
          ? btn('closeAccount-' + esc(a.id), t('Mark as closed'), 'link')
          : '') +
      '</div>'
    )
  }
  return (
    accounts.map(status).join('') +
    '<small>' +
    (accounts.length && link.nextSync
      ? t('Next sync') + ' · ' + time(link.nextSync) + '<br>'
      : '') +
    t('Consent until {day}', { day: date(link.until.slice(0, 10), { dateStyle: 'medium' }) }) +
    (link.skipped
      ? ' · ' + plural(link.skipped, '{n} account skipped', '{n} accounts skipped')
      : '') +
    '</small><div class="bankActions">' +
    (renewable ? btn('renew-' + link.id, t('Renew consent'), 'link') : '') +
    btn('disconnect-' + link.id, t('Disconnect'), 'danger') +
    '</div>' +
    bankDiagnostics(accounts, time)
  )
}
function bankRow({ link, text, tone, symbol, renew }) {
  return (
    '<div class="bankRow"><details class="bankSchedule"' +
    foldState('bank-' + link.id) +
    '><summary>' +
    bankBadge(link) +
    '<span class="bankName"><b>' +
    esc(link.name) +
    '</b><small class="' +
    tone +
    '">' +
    (symbol ? icon(symbol) : '') +
    '<span>' +
    text +
    '</span></small></span>' +
    icon('down') +
    '</summary><div>' +
    bankDetails(link, !renew) +
    '</div></details>' +
    (renew ? btn('renew-' + link.id, t('Renew')) : '') +
    '</div>'
  )
}
function retryAction() {
  if (!app.links.some((l) => l.failedCount && !l.expired && !isHeld(l))) return ''
  return (
    '<button type="button" class="retryBank" data-act="retryFailed"' +
    (app.progress ? ' disabled' : '') +
    '>' +
    icon('sync') +
    t('Retry failed syncs') +
    '</button>'
  )
}
const missingAccess = () =>
  app.managed
    ? '<p>' +
      t('This needs access to Enable Banking.') +
      '</p>' +
      btn('bankAccess', t('Set up'), 'primary')
    : '<p>' + t('Enable Banking is not set up.') + '</p>'
// Banks that need something stand at the top with the reason. The others are folded into one
// line, because their details are all the same.
export function bankSection() {
  const states = app.links.map(bankState)
  const open = ['bad', 'warn'].flatMap((tone) => states.filter((s) => s.tone === tone))
  const others = states.filter((s) => !s.tone)
  const rows = others.map(bankRow).join('')
  return (
    '<section class="bankList"><div class="flex"><h2>' +
    t('Bank connections') +
    '</h2>' +
    (app.bankReady ? btn('connect', icon('plus') + t('Connect bank'), 'link') : '') +
    '</div>' +
    (app.bankReady ? bankOverview() : missingAccess()) +
    retryAction() +
    open.map(bankRow).join('') +
    (others.length < 3
      ? rows
      : fold(
          'banks',
          open.length
            ? t('{n} more banks', { n: others.length })
            : t('Connected banks ({n})', { n: others.length }),
          rows,
          open.length && others.every((s) => s.kind === 'ok') ? t('All up to date') : '',
        )) +
    excludedAccounts() +
    '</section>'
  )
}

// What the server fetches on its own, and what it fetches when the app is opened.
function automaticFetches() {
  return group(
    t('Automatic'),
    choiceLine(
      'syncInterval',
      { title: t('In the background') },
      syncIntervals(),
      app.syncInterval,
    ),
    '<p class="more">' +
      t('Also while the app is closed. Many banks allow this at most four times a day.') +
      '</p>',
    switchLine(
      'openingRefresh',
      { title: t('Also when opening the app'), hint: t('At most every two hours') },
      app.openingRefresh,
    ),
    app.attended
      ? ''
      : '<p class="more">' +
          t(
            'Piepen does not see a public IP address at the moment. So nothing is fetched when you open the app, and syncs you start yourself count toward the few that banks allow in the background.',
          ) +
          '</p>',
  )
}
function olderBookings(accounts) {
  const title = t('Load older transactions')
  if (!accounts.length)
    return group(
      title,
      pageLine('goto-accounts', {
        title: t('Go to accounts'),
        hint: t('Connect a bank there first'),
      }),
    )
  const names = accounts.map((a) => [a.id, app.demo ? a.name : accountName(a)])
  return group(
    title,
    choiceLine(
      'historyAccount',
      { title: t('Account') },
      Object.fromEntries(names),
      accounts[0].id,
    ),
    choiceLine(
      'backfillRange',
      { title: t('Period') },
      { max: t('As far as possible'), ...historyRanges() },
      'max',
    ),
    factLine({ title: t('Stored so far') }, '<b class="prefValue" id="oldest"></b>'),
    '<p class="more" id="reach"></p>',
    '<div class="prefDo">' + btn('backfill', t('Load')) + '</div>',
    '<p class="more" id="historyResult" aria-live="polite"></p>',
  )
}

// Without the access nothing can be fetched, so it is the only thing to set then.
function accessGroup() {
  if (app.accessInEnv) return ''
  const text = { title: t('Access'), hint: app.bankReady ? '' : t('Needed for every bank sync') }
  return group(
    'Enable Banking',
    pageLine('bankAccess', text, app.bankReady ? t('Connected|access') : t('Set up')),
  )
}

export function bankSettings() {
  const linked = app.links.flatMap((link) => link.accounts || []).filter(isFetched)
  const back = Object.entries(historyRanges()).map(([id, range]) => [
    id,
    t('{range} back', { range }),
  ])
  const firstFetch = choiceLine(
    'historyRange',
    { title: t('First sync'), hint: t('As far as the bank allows') },
    Object.fromEntries(back),
    app.historyRange,
  )
  const form = modal(
    t('Bank sync'),
    backToSettings() +
      (app.bankReady
        ? automaticFetches() + group(t('New accounts'), firstFetch) + olderBookings(linked)
        : '') +
      (app.managed
        ? accessGroup()
        : '<p>' +
          t('Bank sync needs Piepen to run on a server. Set it up with node scripts/init.mjs.') +
          '</p>'),
  )
  const error = form.querySelector('[role=alert]')
  // Messages stand below what was used, so on a phone they may lie outside the window.
  const tell = (el, message) => {
    el.textContent = message
    el.scrollIntoView({ block: 'nearest' })
  }
  // These are saved as soon as they are changed. If that fails, they show again what is set.
  for (const [id, path, name] of [
    ['syncInterval', 'sync-interval', 'interval'],
    ['openingRefresh', 'opening-refresh', 'enabled'],
    ['historyRange', 'history-range', 'range'],
  ]) {
    const control = form.elements[id]
    if (!control) continue
    const part = control.type === 'checkbox' ? 'checked' : 'value'
    control.onchange = () => {
      const chosen = control[part]
      error.textContent = ''
      inTurn(async () => {
        try {
          await api(path, { [name]: chosen })
          app[id] = chosen
          notice(t('Saved'))
          // The page behind the window names the next fetch.
          if (id === 'syncInterval') await loadBank().catch(() => {})
        } catch (e) {
          control[part] = app[id]
          tell(error, t('Not saved. {reason}', { reason: e.message }))
        }
      })
    }
  }
  const accountSelect = form.elements.historyAccount
  if (!accountSelect) return
  const backfillRange = form.elements.backfillRange
  const hint = form.querySelector('#historyResult')
  async function run(work) {
    error.textContent = ''
    const controls = form.querySelectorAll('button:not([data-act=close]),select')
    controls.forEach((el) => (el.disabled = true))
    try {
      await work()
    } catch (e) {
      hint.textContent = ''
      tell(error, e.message)
    } finally {
      controls.forEach((el) => (el.disabled = false))
    }
  }
  const medium = (d) => date(d, { dateStyle: 'medium' })
  // What the last one-time import showed about the bank's limit. The earliest stored
  // booking matters: a bank may give a long history right after the authorization and
  // only the last 90 days later on.
  function bankReach(history, stored) {
    if (!history?.checked) return ''
    const day = medium(history.checked.slice(0, 10))
    if (!history.delivered) return t('The last attempt on {day} brought no transactions.', { day })
    const from = medium(history.delivered)
    const short = history.delivered >= daysFrom(history.checked.slice(0, 10), -95)
    if (stored && stored < daysFrom(history.delivered, -7))
      return (
        t(
          'On {day} the bank only delivered transactions back to {from}, which is less than is already stored.',
          { day, from },
        ) +
        (short
          ? ' ' +
            t(
              'Many banks only deliver older transactions shortly after a new consent. To get them, renew it and load again right afterwards.',
            )
          : '')
      )
    if (history.requested && history.delivered > daysFrom(history.requested, 7))
      return t(
        'On {day} everything back to {wanted} was requested, but the bank only delivered transactions back to {from}.',
        { day, wanted: medium(history.requested), from },
      )
    return history.requested
      ? t('On {day} the bank delivered the whole period requested.', { day })
      : t('On {day} the bank delivered transactions back to {from}.', {
          day,
          from,
        })
  }
  const storedFrom = () =>
    app.demo ? null : app.data.rows.findLast((r) => r.account === accountSelect.value)?.date
  const reachOf = () =>
    app.links.flatMap((link) => link.accounts || []).find((a) => a.id === accountSelect.value)
      ?.history
  function showEarliest() {
    const oldest = storedFrom()
    form.querySelector('#oldest').textContent = oldest
      ? t('from {day}', { day: medium(oldest) })
      : t('nothing yet')
    form.querySelector('#reach').textContent = bankReach(reachOf(), oldest)
    hint.textContent = ''
  }
  showEarliest()
  accountSelect.onchange = showEarliest
  backfillRange.onchange = () => {
    hint.textContent = ''
  }
  form.querySelector('[data-act=backfill]').onclick = () =>
    run(async () => {
      tell(hint, t('Fetching older transactions…'))
      const result = await loadBank('backfill', {
        id: accountSelect.value,
        range: backfillRange.value,
      })
      if (!result || !app.token) return
      showEarliest()
      tell(
        hint,
        result.added
          ? plural(result.added, 'One new transaction added.', '{n} new transactions added.')
          : t('No new transactions delivered.'),
      )
    })
}

// The countries Enable Banking covers.
const countries = () => {
  const names = new Intl.DisplayNames(locale, { type: 'region' })
  return Object.fromEntries(
    'AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IS IT LI LT LU LV MT NL NO PL PT RO SE SI SK'
      .split(' ')
      .map((code) => [code, names.of(code)])
      .sort(([, a], [, b]) => byName(a, b)),
  )
}

export function connect() {
  if (!app.bankReady) return bankAccess()
  modal(
    t('Connect bank'),
    '<label>' + t('Country') + pick('country', countries(), 'DE') + '</label>',
    async ({ country }) => {
      const names = await api('banks', { country })
      if (!names.length) throw Error(t('No banks found.'))
      modal(
        t('Choose bank'),
        '<label>' +
          t('Bank') +
          pick('institution', Object.fromEntries(names.map((n) => [n, n]))) +
          '</label><p>' +
          t(
            'You will be taken to Enable Banking. Choose the accounts there and confirm the read access. Enter your credentials only at your bank.',
          ) +
          '</p>',
        async (g) => {
          const { url } = await api('connect', { country, name: g.institution })
          location.assign(url)
        },
        t('Continue to Enable Banking'),
      )
    },
    t('Load banks'),
  )
}

export function renewDialog(id) {
  const link = app.links.find((l) => l.id === id)
  if (!link) return
  modal(
    t('Renew consent'),
    '<p>' +
      t(
        'You will be taken to Enable Banking, where you confirm the read access for {bank} again. Choose the same accounts as before.',
        {
          bank: '<b>' + esc(link.name) + '</b>',
        },
      ) +
      '</p><p>' +
      t('Your transactions, categories and contracts stay.') +
      '</p>',
    async () => {
      const { url } = await api('renew', { id })
      location.assign(url)
    },
    t('Continue to Enable Banking'),
  )
}

export function bankAccess() {
  const back = dialog.open ? backLink('bankSettings', t('Bank sync')) : ''
  return setUpAccess(
    (title, body, submit, label) => modal(title, back + body, submit, label),
    async () => {
      await loadBank()
      if (app.links.length) bankSettings()
      else connect()
      notice(t('Enable Banking is set up'))
    },
  )
}
