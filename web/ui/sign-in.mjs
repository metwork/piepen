// The screens in front of the app: signing in and the setup of a new installation.
import { language, languages, t } from '../../shared/language.mjs'
import { passwordHint, passwordProblem } from '../../shared/password-rule.mjs'
import { api } from './api.mjs'
import { setUpAccess } from './bank-access.mjs'
import { connect } from './banks.mjs'
import { $, btn, dialog, esc, field, icon, notice, onSubmit, pick } from './dom.mjs'
import { resetLists } from './evaluations.mjs'
import { example } from './example.mjs'
import { useLanguage } from './preferences.mjs'
import { app, unfolded } from './state.mjs'
import { signedIn } from './sync.mjs'
import { clearFilters } from './transactions.mjs'
import { leaveList } from './unseen.mjs'
import { renewFirst } from './update.mjs'

// Clears the app behind these screens.
function lockApp() {
  app.page = undefined
  app.locked = true
  app.token = false
  app.historyRange = '1y'
  app.version = -1
  app.links = []
  app.unseen = new Set()
  app.progress = null
  app.data = example()
  app.demo = true
  app.active = []
  app.contractOf = new Map()
  app.reserved = new Map()
  window.graph = []
  clearFilters()
  leaveList()
  app.comparison = []
  app.monthOffset = app.year = 0
  app.origin = app.scope = ''
  app.folds = unfolded()
  resetLists()
  dialog.close()
  dialog.innerHTML = ''
  $('nav').innerHTML = ''
  $('aside').innerHTML = ''
}
const logo = () => '<img src="' + $('header img').src + '" alt="">'
function screen(title, text, body) {
  lockApp()
  $('main').innerHTML =
    '<section class="signin">' +
    logo() +
    '<h1>' +
    title +
    '</h1><p>' +
    text +
    '</p>' +
    body +
    '</section>'
}
const onForm = (submit) => onSubmit($('.signinForm'), submit)
const formOf = (fields, label, others = '') =>
  '<form class="signinForm">' +
  fields +
  '<div role="alert"></div><button class="primary">' +
  label +
  '</button>' +
  others +
  '</form>'

// Own devices stay signed in. Untick it on a shared computer.
const remember = () =>
  '<label class="check"><input type="checkbox" name="remember" checked>' +
  t('Stay signed in on this device for 30 days') +
  '</label>'
export const codeField = (label) =>
  field(
    label,
    'code',
    '',
    'required inputmode="numeric" autocomplete="one-time-code" maxlength="7" pattern="[0-9 ]{6,7}"',
  )
const passwordField = (label, name, purpose, extra = '') =>
  field(label, name, '', 'type="password" required autocomplete="' + purpose + '-password"' + extra)
// Connects an authenticator app. The server builds the QR code from the link alone, so the SVG
// holds no user text.
export const appGuide = ({ secret, uri, qr }) =>
  '<div class="appGuide"><div role="img" aria-label="' +
  t('QR code for the authenticator app') +
  '">' +
  qr +
  '</div><div><p>' +
  t('Scan the code with an app such as Aegis, 2FAS or Google Authenticator.') +
  '</p><a href="' +
  esc(uri) +
  '">' +
  t('Open on this phone') +
  '</a><details><summary>' +
  t('Enter the key by hand') +
  '</summary><code>' +
  esc(secret.match(/.{1,4}/g).join(' ')) +
  '</code></details></div></div>'

// Shows what this browser gets to see, depending on what the server says about it.
export async function enter(session, setupToken) {
  // This page can have been open since before an update.
  if (await renewFirst(session.program)) return
  app.twoFactor = !!session.twoFactor
  if (session.authenticated) await (session.bankStep ? bankStep() : signedIn())
  else if (session.twoFactorMissing) await requireTwoFactor()
  else if (session.setup) showSetup(setupToken, session.bankStep)
  else showLogin()
}

export function showLogin() {
  screen(
    t('Welcome back'),
    t('Open your finances on this device.'),
    formOf(
      passwordField(t('Password'), 'password', 'current', ' autofocus') +
        (app.twoFactor ? codeField(t('Two-factor code')) : '') +
        remember(),
      t('Sign in'),
    ),
  )
  onForm(async ({ password, code, remember }) => {
    await api('login', { password, totp: code, remember: remember === 'on' })
    await enter(await api('session'))
  })
}

// Installations from before the required app: signed in with the password, app still missing.
async function requireTwoFactor() {
  const setup = await api('totp-setup')
  screen(
    t('Set up a two-factor app'),
    t('From now on Piepen also asks for a code from an authenticator app at every new sign-in.'),
    formOf(
      appGuide(setup) + codeField(t('Code from the app')),
      t('Confirm'),
      btn('lock', t('Sign out'), 'link'),
    ),
  )
  onForm(async ({ code }) => {
    await api('totp-enable', { code })
    notice(t('Two-factor app active'))
    await enter(await api('session'))
  })
}

// The setup of a new installation. After a reset only the first two steps are left.
const allSteps = () => [t('Password'), t('Two-factor app'), 'Enable Banking']
function showStep(steps, current, title, body, submit, label, others) {
  lockApp()
  window.scrollTo(0, 0)
  const marks = steps.map(
    (name, i) =>
      '<li' +
      (i < current ? ' class="done"' : i === current ? ' aria-current="step"' : '') +
      '>' +
      (i < current ? icon('check') : '') +
      name +
      '</li>',
  )
  $('main').innerHTML =
    '<section class="setup"><h1>' +
    logo() +
    t('Set up Piepen') +
    '</h1><ol>' +
    marks.join('') +
    '</ol><h2>' +
    title +
    '</h2>' +
    formOf(body, label, others) +
    '</section>'
  return onForm(submit)
}

// The setup link opens the first step.
function showSetup(token, withBank) {
  if (!token) {
    screen(
      t('Set up Piepen'),
      t('Open the setup link from the server. It is valid for one hour and can only be used once.'),
      '<p class="hint">' +
        t(
          'You will find it in the server log, with Docker via {logs}. If it has expired, {reset} creates a new one.',
          {
            logs: '<code>docker compose logs piepen</code>',
            reset: '<code>node scripts/reset-access.mjs</code>',
          },
        ) +
        '</p>',
    )
    return
  }
  const steps = withBank ? allSteps() : allSteps().slice(0, 2)
  const choosePassword =
    passwordField(t('Password'), 'password', 'new', ' autofocus') +
    passwordField(t('Repeat password'), 'repeat', 'new') +
    '<p>' +
    passwordHint() +
    '</p>' +
    remember()
  async function connectApp({ password, repeat, remember }) {
    const problem = passwordProblem(password)
    if (problem) throw Error(problem)
    if (password !== repeat) throw Error(t('The two passwords are different.'))
    const setup = await api('setup-start', { token })
    const finish = async ({ code }) => {
      await api('setup-finish', {
        token,
        language,
        password,
        totp: code,
        remember: remember === 'on',
      })
      if (!withBank) notice(t('Piepen is set up'))
      await enter(await api('session'))
    }
    showStep(
      steps,
      1,
      t('Connect a two-factor app'),
      appGuide(setup) + codeField(t('Code from the app')),
      finish,
      withBank ? t('Next') : t('Finish setup'),
    )
  }
  const form = showStep(steps, 0, t('Choose a password'), choosePassword, connectApp, t('Next'))
  $('.setup ol').insertAdjacentHTML(
    'afterend',
    '<label>' + t('Language') + pick('language', languages, language) + '</label>',
  )
  // Draws the step again in the new language and keeps what has been entered.
  $('#language').onchange = async ({ target }) => {
    const { password, repeat, remember } = form
    await useLanguage(target.value)
    const next = showSetup(token, withBank)
    next.password.value = password.value
    next.repeat.value = repeat.value
    next.remember.checked = remember.checked
    $('#language').focus()
  }
  return form
}

// Comes back after a reload until the access works or the step is put off.
const bankStep = () =>
  setUpAccess(
    (title, body, submit, label) =>
      showStep(
        allSteps(),
        2,
        title,
        body,
        submit,
        label,
        btn('skipBankAccess', t('Set up later'), 'link'),
      ),
    () =>
      showStep(
        allSteps(),
        3,
        '<span>' + icon('check') + '</span>' + t('Piepen is set up'),
        '<p>' + t('Next, connect your first bank.') + '</p>',
        async () => {
          await signedIn()
          connect()
        },
        t('Connect bank'),
        btn('openApp', t('To the overview'), 'link'),
      ),
  )
export async function skipBankAccess() {
  await api('skip-bank-access')
  await signedIn()
}
