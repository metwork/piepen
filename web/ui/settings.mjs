import {
  minCategories,
  minMerchants,
  needsReview,
  trainingStats,
} from '../../shared/classifier.mjs'
import { categoryInfo, openAccounts, syncIntervals } from '../../shared/engine.mjs'
import { language, languages, locale, plural, t } from '../../shared/language.mjs'
import { passwordHint, passwordProblem } from '../../shared/password-rule.mjs'
import { version } from '../../shared/version.mjs'
import { api } from './api.mjs'
import { clock } from './bank-status.mjs'
import {
  $,
  backLink,
  backToSettings,
  btn,
  date,
  dialog,
  esc,
  field,
  icon,
  modal,
  notice,
} from './dom.mjs'
import { setTheme, useLanguage } from './preferences.mjs'
import { render, showLogin } from './screens.mjs'
import { actionLine, choiceLine, factLine, group, pageLine, switchLine } from './setting-lines.mjs'
import { appGuide, codeField } from './sign-in.mjs'
import { app, contractIdOf } from './state.mjs'
import { inTurn, save } from './sync.mjs'

export const openReviews = () =>
  app.data.rows.filter((r) => needsReview(r, app.data, contractIdOf(r))).length
// How far the learning has come. It runs on its own, at the latest once a day.
function learningProgress() {
  const { ready, merchants } = app.data.mlStats || {}
  if (ready)
    return factLine({ title: t('Learned from') }, answered(t('{n} merchants', { n: merchants })))
  const examples = trainingStats(app.data)
  if (examples.merchants >= minMerchants && examples.categories >= minCategories)
    return factLine({
      title: t('Enough examples'),
      hint: t('Piepen learns from them by tomorrow at the latest'),
    })
  return factLine(
    {
      title: t('Still needs examples'),
      hint: t('Confirm transactions of six merchants from two categories'),
    },
    answered(
      t('{amount} of {total}', {
        amount: Math.min(examples.merchants, minMerchants),
        total: minMerchants,
      }),
    ),
  )
}
const answered = (text) => '<b class="prefValue">' + text + '</b>'
export function modelSettings() {
  const enabled = app.data.mlEnabled !== false
  const open = openReviews()
  const classified = app.data.rows.filter(
    (r) => categoryInfo(r, app.data, contractIdOf(r)).model,
  ).length
  modal(
    t('Automatic categorization'),
    backToSettings() +
      '<div class="prefs">' +
      group(
        t('Learning categories'),
        switchLine(
          'enableModel',
          {
            symbol: 'spark',
            title: t('Learn from your corrections'),
            hint: t('Piepen will also categorize new merchants on its own'),
          },
          enabled,
        ),
        enabled && open
          ? pageLine(
              'reviewModel',
              {
                symbol: 'check',
                title: t('Review categories'),
                hint: t('Every answer helps with learning'),
              },
              open,
              'prefBadge',
            )
          : '',
      ) +
      (enabled
        ? group(
            t('Status'),
            learningProgress(),
            factLine(
              { title: t('Categorized automatically') },
              answered(plural(classified, '{n} transaction', '{n} transactions')),
            ),
          )
        : '') +
      '</div>',
  )
  $('#enableModel').onchange = ({ target: { checked } }) =>
    inTurn(() => {
      app.data.mlEnabled = checked
      if (!checked) {
        delete app.data.mlStats
        for (const r of app.data.rows) delete r.ml
      }
      return save(checked ? t('Learning turned on') : t('Learning turned off'), () => {
        modelSettings()
        $('#enableModel').focus()
      })
    })
}

// Where the settings were left for one of their pages.
let left = 0
// What only the server or the browser can say follows a moment later. Until then a line shows the
// last answer, so nothing moves on the way back from a page.
const answers = { access: '', notifications: '', backup: '' }
async function showAnswer(name, ask, line = '[data-act=' + name + ']') {
  try {
    answers[name] = await ask()
  } catch {
    return
  }
  const value = dialog.querySelector('.prefs ' + line + ' .prefValue')
  if (value) value.textContent = answers[name]
}

// A choice is saved at once and the window stays as it is. If that fails, the window is drawn
// again with what is really set.
function choose({ id, value, checked }) {
  if (id === 'theme') return setTheme(value)
  if (id === 'language') return inTurn(() => chooseLanguage(value))
  inTurn(() => {
    if (id === 'availableUntil') app.data.availableUntil = value
    else if (checked) app.data.showNotices = true
    else delete app.data.showNotices
    const notices = checked ? t('Bank notices are shown') : t('Bank notices hidden')
    return save(
      id === 'availableUntil' ? t('Period saved') : notices,
      (failed) => failed && settings(),
    )
  })
}

// The page and this window are drawn again in the new language.
async function chooseLanguage(id) {
  let failure
  try {
    if (app.managed) await api('language', { language: id })
    await useLanguage(id)
  } catch (e) {
    failure = e.message
  }
  render()
  if (dialog.open) {
    settings()
    $('#language').focus()
  }
  if (failure) notice(failure)
}

export function settings() {
  const top = dialog.open ? left : 0
  const open = openReviews()
  modal(
    t('Settings'),
    '<div class="prefs">' +
      group(
        t('Display'),
        choiceLine('language', { symbol: 'globe', title: t('Language') }, languages, language),
        choiceLine(
          'theme',
          { symbol: 'moon', title: t('Color scheme') },
          { auto: t('Same as the device'), light: t('Light'), dark: t('Dark') },
          app.theme,
        ),
        choiceLine(
          'availableUntil',
          { symbol: 'calendar', title: t('Available until'), hint: t('For overview & insights') },
          { salary: t('payday'), month: t('end of the month') },
          app.data.availableUntil || 'salary',
        ),
      ) +
      group(
        t('Transactions'),
        open
          ? pageLine(
              'reviewModel',
              {
                symbol: 'check',
                title: t('Still to review'),
                hint: t('Transactions with an uncertain category'),
              },
              open,
              'prefBadge',
            )
          : '',
        pageLine('prefCategories', { symbol: 'tag', title: t('Categories') }),
        pageLine('manageShops', { symbol: 'shop', title: t('Merchants') }),
        pageLine(
          'modelPrefs',
          {
            symbol: 'spark',
            title: t('Automatic categorization'),
            hint: t('Learns from your corrections'),
          },
          app.data.mlEnabled === false ? t('Off') : t('On'),
        ),
        pageLine('ownerSettings', {
          symbol: 'person',
          title: t('Account holders'),
          hint: t('This is how Piepen recognizes your own transfers'),
        }),
        // Such as the notice that a new account statement is there.
        switchLine(
          'bankNotices',
          { symbol: 'list', title: t('Show bank notices'), hint: t('Messages without an amount') },
          app.data.showNotices,
        ),
      ) +
      group(
        t('Accounts & bank'),
        pageLine(
          'goto-accounts',
          { symbol: 'accounts', title: t('Accounts') },
          openAccounts(app.data).length,
        ),
        pageLine(
          'bankSettings',
          { symbol: 'sync', title: t('Bank sync') },
          app.bankReady ? syncIntervals()[app.syncInterval] : '',
        ),
      ) +
      group(
        t('Security & data'),
        app.managed
          ? pageLine('access', { symbol: 'key', title: t('Sign-in & devices') }, answers.access) +
              pageLine(
                'notifications',
                { symbol: 'bell', title: t('Notifications') },
                answers.notifications,
              )
          : '',
        pageLine('dataPrefs', { symbol: 'download', title: t('Data & backup') }),
      ) +
      (app.managed
        ? btn('lock', icon('logout') + t('Sign out on this device'), 'sessionAction')
        : '') +
      '<p class="appVersion">' +
      t('Version') +
      ' ' +
      version +
      '</p></div>',
  )
  dialog.scrollTop = top
  // The way back from a page leads to the same place.
  const remember = () => {
    left = dialog.scrollTop
  }
  const form = $('dialog form')
  form.onclick = remember
  form.onchange = ({ target }) => {
    remember()
    choose(target)
  }
  if (!app.managed) return
  showAnswer('access', async () => t('{n} signed in', { n: (await api('devices')).devices.length }))
  showAnswer('notifications', async () =>
    pushSupported() && (await pushSubscription()) ? t('On') : t('Off'),
  )
}

export function ownerSettings() {
  modal(
    t('Account holders'),
    backToSettings() +
      '<p>' +
      t(
        'This is how Piepen recognizes transfers between your accounts. Separate several names with commas.',
      ) +
      '</p>' +
      field(
        t('Names of the account holders'),
        'names',
        (app.data.ownerNames || []).join(', '),
        'maxlength="500"',
      ),
    (f) => {
      app.data.ownerNames = [
        ...new Set(
          f.names
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
        ),
      ]
      return save(t('Account holders saved'), settings)
    },
  )
}

export function dataSettings() {
  modal(
    t('Data & backup'),
    backToSettings() +
      (app.managed
        ? ''
        : '<p>' +
          (app.demo ? t('This is demo data.') : t('Only saved in this browser.')) +
          '</p>') +
      '<div class="prefs">' +
      (app.managed
        ? group(
            t('Backup'),
            factLine({ symbol: 'calendar', title: t('Daily backup') }, answered(answers.backup)),
            actionLine('backup', {
              symbol: 'download',
              title: t('Download backup'),
              hint: t('needs the FM_KEY to be decrypted'),
            }),
          )
        : '') +
      (app.demo
        ? ''
        : group(
            t('Transactions'),
            pageLine('importPage', {
              symbol: 'upload',
              title: t('Import transactions'),
              hint: t('e.g. from Finanzguru'),
            }),
            actionLine('export', {
              symbol: 'list',
              title: t('Export transactions'),
              hint: t('as a CSV file'),
            }),
          )) +
      (app.managed && app.saved && app.version === 0
        ? group(
            t('Older local data'),
            pageLine('migrate', {
              title: t('Copy local data'),
              hint: t('This browser still holds data from the local mode'),
            }),
          )
        : '') +
      (app.managed
        ? ''
        : group(
            t('Several devices'),
            '<p>' +
              t(
                'Sign-in, synchronization and notifications come with the server mode. Set it up with node scripts/init.mjs.',
              ) +
              '</p>',
          )) +
      (app.managed || app.demo ? '' : btn('reset', t('Delete local data'), 'sessionAction')) +
      '</div>',
  )
  if (!app.managed) return
  const daily = async () => {
    const { at } = await api('last-backup')
    return at ? clock(at) : t('none yet')
  }
  showAnswer('backup', daily, 'div.prefRow')
}

const pushSupported = () =>
  'PushManager' in window && 'Notification' in window && !!navigator.serviceWorker

async function pushSubscription() {
  const registration = await navigator.serviceWorker.getRegistration()
  return registration?.pushManager.getSubscription()
}

export async function notificationSettings() {
  const supported = pushSupported()
  const active = supported && !!(await pushSubscription())
  modal(
    t('Notifications'),
    backToSettings() +
      '<p>' +
      t(
        'Piepen lets you know about higher contract payments, unusual expenses and bank consents that end within the next two weeks.',
      ) +
      '</p>' +
      (supported
        ? '<p>' +
          t('On this device:') +
          ' <b>' +
          (active ? t('Turned on') : t('Turned off')) +
          '</b></p>' +
          (active
            ? btn('testpush', t('Send a test')) + btn('unpush', t('Turn off'), 'danger')
            : btn('push', icon('bell') + t('Turn on'), 'primary'))
        : '<p>' +
          t(
            'This browser does not support notifications. On an iPhone, first add the app to the Home Screen in Safari and open it there.',
          ) +
          '</p>'),
  )
}

const deviceName = ({ device }) => esc(device || t('Unknown device'))
export async function manageAccess() {
  const { devices } = await api('devices')
  const when = (d) => (d ? date(d, { dateStyle: 'medium' }) : t('unknown'))
  const seen = (d) =>
    d
      ? new Date(d).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })
      : t('unknown')
  modal(
    t('Sign-in & devices'),
    backToSettings() +
      '<div class="prefPart"><h3>' +
      t('Password') +
      '</h3><p>' +
      t('Changing it signs out all other devices.') +
      '</p>' +
      btn('setPassword', t('Change password')) +
      '</div>' +
      '<div class="prefPart"><h3>' +
      t('Two-factor app') +
      '</h3><p>' +
      t(
        'Active. New phone or another app? Set it up again here; the previous code is no longer valid after that.',
      ) +
      '</p>' +
      btn('totpSetup', t('Set up another app')) +
      '</div>' +
      '<div class="prefPart"><h3>' +
      t('Signed-in devices') +
      '</h3>' +
      devices
        .map((d, i) =>
          btn(
            'device-' + i,
            '<span>' +
              deviceName(d) +
              (d.current ? ' · ' + t('this device') : '') +
              '<small>' +
              t('Last active: {time}', { time: seen(d.seen) }) +
              ' · ' +
              (d.remember
                ? t('Signed in until {day}', { day: when(d.until) })
                : t('Signs out on {time}', { time: seen(d.until) })) +
              '</small></span><b>' +
              t('Sign out') +
              '</b>',
            'row acct',
          ),
        )
        .join('') +
      '</div>' +
      '<div class="prefPart"><h3>' +
      t('Lost a device?') +
      '</h3><p>' +
      t(
        'Sign it out above or end all sign-ins, including this one. If the two-factor app was only on that device, set up another one here.',
      ) +
      '</p>' +
      btn('lockAll', t('Sign out everywhere'), 'danger') +
      '</div>',
  )
  const back = backLink('access', t('Sign-in & devices'))
  $('[data-act=setPassword]').onclick = () =>
    modal(
      t('Change password'),
      back +
        field(
          t('Current password'),
          'current',
          '',
          'type="password" required autocomplete="current-password"',
        ) +
        field(
          t('New password'),
          'password',
          '',
          'type="password" required minlength="16" maxlength="400" autocomplete="new-password"',
        ) +
        field(
          t('Repeat new password'),
          'repeat',
          '',
          'type="password" required autocomplete="new-password"',
        ) +
        '<p>' +
        passwordHint() +
        ' ' +
        t(
          'A sentence of several words with a number and a punctuation mark is easy to remember and hard to guess.',
        ) +
        '</p>',
      async (f) => {
        const problem = passwordProblem(f.password)
        if (problem) throw Error(problem)
        if (f.password !== f.repeat) throw Error(t('The two passwords are different.'))
        await api('set-password', { current: f.current, password: f.password })
        await manageAccess()
        notice(t('Password changed · other devices signed out'))
      },
      t('Save'),
    )
  // A new app needs the password, so an unlocked device alone cannot take over the second factor.
  $('[data-act=totpSetup]').onclick = () =>
    modal(
      t('Set up another app'),
      back +
        '<p>' +
        t('Confirm with your password.') +
        '</p>' +
        field(
          t('Password'),
          'password',
          '',
          'type="password" required autocomplete="current-password"',
        ),
      async (f) => {
        const setup = await api('totp-setup', { password: f.password })
        modal(
          t('Set up another app'),
          back + appGuide(setup) + codeField(t('Code from the app')),
          async (g) => {
            await api('totp-enable', { code: g.code })
            await manageAccess()
            notice(t('New two-factor app active'))
          },
          t('Confirm'),
        )
      },
      t('Next'),
    )
  devices.forEach(
    (d, i) =>
      ($('[data-act=device-' + i + ']').onclick = () =>
        modal(
          t('Sign out this device?'),
          back +
            '<p>' +
            (d.current
              ? t('“{device}” is this device. You will be signed out at once.', {
                  device: deviceName(d),
                })
              : t('“{device}” will have to sign in again.', { device: deviceName(d) })) +
            '</p>',
          async () => {
            await api('remove-device', { id: d.id })
            if (d.current) return showLogin()
            await manageAccess()
            notice(t('Device signed out'))
          },
          t('Sign out'),
        )),
  )
}

export async function changePush(action) {
  const message = await pushAction(action)
  await notificationSettings()
  notice(message)
}

async function pushAction(action) {
  if (!pushSupported())
    throw Error(
      t('Web push is not available. On an iPhone, please open the app from the Home Screen.'),
    )
  if (action === 'push' && (await Notification.requestPermission()) !== 'granted')
    throw Error(t('Notifications were not allowed.'))
  const reg = await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (action === 'push') {
    const key = Uint8Array.from(atob(app.pushKey.replaceAll('-', '+').replaceAll('_', '/')), (c) =>
      c.charCodeAt(0),
    )
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
    await api('subscribe', sub.toJSON())
    return t('Notifications turned on')
  }
  if (!sub) throw Error(t('Please turn them on first.'))
  if (action === 'unpush') {
    await api('unsubscribe', { endpoint: sub.endpoint })
    await sub.unsubscribe()
    return t('Notifications turned off')
  }
  await api('test-push', { endpoint: sub.endpoint })
  return t('Test sent')
}

export async function backup() {
  const { name, content } = await api('backup')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(
    new Blob([Uint8Array.from(atob(content), (c) => c.charCodeAt(0))]),
  )
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  notice(t('Backup downloaded · Keep the FM_KEY in a separate place'))
}
