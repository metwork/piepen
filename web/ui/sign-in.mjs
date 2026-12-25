// The screens in front of the app: signing in and the setup of a new installation.
import { passwordHint, passwordProblem } from '../../shared/password-rule.mjs'
import { setUpAccess } from './bank-access.mjs'
import { connect } from './banks.mjs'
import { $, btn, dialog, esc, field, icon, notice, onSubmit } from './dom.mjs'
import { resetLists } from './insights.mjs'
import { app, example, unfolded } from './state.mjs'
import { api, signedIn } from './sync.mjs'
import { clearFilters } from './transactions.mjs'
import { leaveList } from './unseen.mjs'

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
const remember =
  '<label class="check"><input type="checkbox" name="remember" checked>Auf diesem Gerät 30 Tage angemeldet bleiben</label>'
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
  '<div class="appGuide"><div>' +
  qr +
  '</div><div><p>Scanne den Code mit einer App wie Aegis, 2FAS oder Google Authenticator.</p><a href="' +
  esc(uri) +
  '">Auf diesem Handy öffnen</a><details><summary>Schlüssel von Hand eingeben</summary><code>' +
  esc(secret.match(/.{1,4}/g).join(' ')) +
  '</code></details></div></div>'

// Shows what this browser gets to see, depending on what the server says about it.
export async function enter(session, setupToken) {
  app.twoFactor = !!session.twoFactor
  if (session.authenticated) await (session.bankStep ? bankStep() : signedIn())
  else if (session.twoFactorMissing) await requireTwoFactor()
  else if (session.setup) showSetup(setupToken, session.bankStep)
  else showLogin()
}

export function showLogin() {
  screen(
    'Willkommen zurück',
    'Öffne deine Finanzübersicht auf diesem Gerät.',
    formOf(
      passwordField('Passwort', 'password', 'current', ' autofocus') +
        (app.twoFactor ? codeField('Zwei-Faktor-Code') : '') +
        remember,
      'Anmelden',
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
    'Zwei-Faktor-App einrichten',
    'Piepen verlangt jetzt bei jeder neuen Anmeldung zusätzlich einen Code aus einer Authenticator-App.',
    formOf(
      appGuide(setup) + codeField('Code aus der App'),
      'Bestätigen',
      btn('lock', 'Abmelden', 'link'),
    ),
  )
  onForm(async ({ code }) => {
    await api('totp-enable', { code })
    notice('Zwei-Faktor-App aktiv')
    await enter(await api('session'))
  })
}

// The setup of a new installation. After a reset only the first two steps are left.
const allSteps = ['Passwort', 'Zwei-Faktor-App', 'Enable Banking']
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
    'Piepen einrichten</h1><ol>' +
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
      'Piepen einrichten',
      'Öffne den Einrichtungslink vom Server. Er ist eine Stunde gültig und nur einmal nutzbar.',
      '<p class="hint">Du findest ihn im Serverprotokoll, bei Docker mit <code>docker compose logs piepen</code>. Ist er abgelaufen, erzeugst du mit <code>node scripts/reset-access.mjs</code> einen neuen.</p>',
    )
    return
  }
  const steps = withBank ? allSteps : allSteps.slice(0, 2)
  const choosePassword =
    passwordField('Passwort', 'password', 'new', ' autofocus') +
    passwordField('Passwort wiederholen', 'repeat', 'new') +
    '<p>' +
    passwordHint +
    '</p>' +
    remember
  async function connectApp({ password, repeat, remember }) {
    const problem = passwordProblem(password)
    if (problem) throw Error(problem)
    if (password !== repeat) throw Error('Die beiden Passwörter sind verschieden.')
    const setup = await api('setup-start', { token })
    const finish = async ({ code }) => {
      await api('setup-finish', { token, password, totp: code, remember: remember === 'on' })
      if (!withBank) notice('Piepen ist eingerichtet')
      await enter(await api('session'))
    }
    showStep(
      steps,
      1,
      'Zwei-Faktor-App verbinden',
      appGuide(setup) + codeField('Code aus der App'),
      finish,
      withBank ? 'Weiter' : 'Einrichtung abschließen',
    )
  }
  showStep(steps, 0, 'Passwort festlegen', choosePassword, connectApp, 'Weiter')
}

// Comes back after a reload until the access works or the step is put off.
const bankStep = () =>
  setUpAccess(
    (title, body, submit, label) =>
      showStep(
        allSteps,
        2,
        title,
        body,
        submit,
        label,
        btn('skipBankAccess', 'Später einrichten', 'link'),
      ),
    () =>
      showStep(
        allSteps,
        3,
        '<span>' + icon('check') + '</span>Piepen ist eingerichtet',
        '<p>Als Nächstes verbindest du deine erste Bank.</p>',
        async () => {
          await signedIn()
          connect()
        },
        'Bank verbinden',
        btn('openApp', 'Zur Übersicht', 'link'),
      ),
  )
export async function skipBankAccess() {
  await api('skip-bank-access')
  await signedIn()
}
