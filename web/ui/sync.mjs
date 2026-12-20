import {
  correctionLimit,
  installClassifier,
  needsDailyTraining,
  trainClassifier,
  updateTraining,
} from '../../shared/classifier.mjs'
import { captureForecast, prepare } from '../../shared/engine.mjs'
import { mergeStates, MergeConflict } from '../../shared/merge.mjs'
import { $, btn, dialog, esc, field, notice } from './dom.mjs'
import { passwordHint, passwordProblem } from '../../shared/password-rule.mjs'
import { render } from './render.mjs'
import { app, example, localDay, storage } from './state.mjs'
import { clearFilters } from './transactions.mjs'

// Saves the whole state. If the server changed in between, for example through a bank
// sync or another device, the edit is merged into the new state and saved once more.
async function saveMerged() {
  const state = prepare(app.data)
  try {
    const result = await api('save', { version: app.version, state })
    app.base = JSON.stringify(state)
    return result
  } catch (e) {
    if (e.status !== 409 || !app.base) throw e
    const fresh = await api('state')
    if (!fresh.state) throw e
    let merged
    try {
      merged = mergeStates(JSON.parse(app.base), JSON.parse(JSON.stringify(state)), fresh.state)
    } catch (conflict) {
      if (conflict instanceof MergeConflict) throw e
      throw conflict
    }
    app.data = prepare(merged)
    app.version = fresh.version
    app.base = JSON.stringify(fresh.state)
    const result = await api('save', { version: app.version, state: app.data })
    app.base = JSON.stringify(app.data)
    return result
  }
}

export async function save(msg) {
  if (app.managed && !app.demo) {
    if (app.saving || app.locked) return
    app.saving = true
    document.body.inert = true
    try {
      const result = await saveMerged()
      app.version = result.version
      app.data.mlStats = result.mlStats
      if (result.clearModel) for (const r of app.data.rows) delete r.ml
      dialog.close()
      render()
      notice(msg + ' · Synchronisiert')
    } catch (e) {
      dialog.close()
      const message =
        e.status === 409 ? e.message : 'Speichern nicht bestätigt. Bitte Daten erneut prüfen.'
      if (!app.locked) {
        try {
          const fresh = await api('state')
          app.version = fresh.version
          app.base = JSON.stringify(fresh.state ?? null)
          app.data = fresh.state || example()
          app.demo = !fresh.state
          render()
        } catch {
          showLogin()
        }
      }
      notice(message)
    } finally {
      app.saving = false
      document.body.inert = false
    }
    return
  }
  prepare(app.data)
  if (app.demo) {
    if (
      app.data.mlEnabled !== false &&
      (app.data.mlStats?.pending >= correctionLimit || needsDailyTraining(app.data))
    )
      installClassifier(app.data, trainClassifier(app.data))
  } else {
    try {
      if (updateTraining(app.data, JSON.parse(localStorage.getItem(storage) || 'null')))
        installClassifier(app.data, trainClassifier(app.data))
      captureForecast(app.data, localDay())
      localStorage.setItem(storage, JSON.stringify(app.data))
      app.saved = app.data
    } catch {
      notice('Speichern fehlgeschlagen. Bitte Daten exportieren.')
      dialog.close()
      render()
      return
    }
  }
  dialog.close()
  render()
  notice(msg + (app.demo ? ' · Demo' : ''))
}

export async function api(path, body = {}) {
  const res = await fetch('/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.headers.get('content-type')?.includes('application/json'))
    throw Error('Server nicht erreichbar.')
  const data = await res.json()
  if (res.status === 401) showLogin()
  if (data.error) throw Object.assign(Error(data.error), { status: res.status })
  return data
}

export async function loadBank(path = 'state', args = {}, quiet = false) {
  if (app.bankBusy || app.saving || !app.token) return
  app.bankBusy = true
  const form = dialog.open ? $('dialog form') : null
  try {
    const response = path === 'state' ? null : await api(path, args)
    const prior = app.version,
      result = await api('state', { version: app.version })
    if (!app.token || app.saving || prior !== app.version) return
    // An open form refers to the current rows. The next refresh applies the new state after it closes.
    if (dialog.open && (quiet || $('dialog form') !== form)) return response
    const changed =
      app.bankReady !== result.bank ||
      app.version !== result.version ||
      JSON.stringify(app.links) !== JSON.stringify(result.links)
    app.trainingStatus = result.training || 'idle'
    app.historyRange = result.historyRange || '1y'
    app.links = result.links
    app.bankReady = result.bank
    app.pushKey = result.publicKey
    if (changed) {
      if (result.state) {
        app.base = JSON.stringify(result.state)
        app.data = prepare(result.state)
        app.demo = false
      }
      app.version = result.version
    }
    if (changed || !quiet) render()
    if (result.busy) setTimeout(() => refreshBank(), 3500)
    return response
  } finally {
    app.bankBusy = false
  }
}

// Own devices stay signed in. Untick it on a shared computer.
const remember =
  '<label class="check"><input type="checkbox" name="remember" checked>Auf diesem Gerät 90 Tage angemeldet bleiben</label>'
const codeField = (name) =>
  field(
    'Zwei-Faktor-Code',
    name,
    '',
    'required inputmode="numeric" autocomplete="one-time-code" maxlength="7" pattern="[0-9 ]{6,7}"',
  )
const passwordFields = (current) =>
  field(
    'Passwort',
    'password',
    '',
    'type="password" required autofocus autocomplete="' +
      (current ? 'current-password' : 'new-password') +
      '"',
  ) +
  (current
    ? ''
    : field(
        'Passwort wiederholen',
        'repeat',
        '',
        'type="password" required autocomplete="new-password"',
      ) +
      '<p class="hint">' +
      passwordHint +
      '</p>')

// Steps for adding Piepen to an authenticator app. The server builds the QR code from the
// otpauth link alone, so the SVG holds no user text.
export function totpSteps({ secret, uri, qr }) {
  return (
    '<ol class="totpSteps"><li>Scanne den QR-Code mit einer Authenticator-App wie Aegis, 2FAS oder Google Authenticator.<div class="totpQr">' +
    qr +
    '</div>Auf dem Handy selbst öffnet dieser Link die App direkt: <a href="' +
    esc(uri) +
    '">In der App öffnen</a></li><li>Oder gib den Schlüssel von Hand ein:<code class="totpSecret">' +
    esc(secret.match(/.{1,4}/g).join(' ')) +
    '</code></li><li>Gib zur Bestätigung den Code ein, den die App anzeigt.</li></ol>'
  )
}

// Clears the app behind the sign-in and setup screens.
function lockApp() {
  app.page = undefined
  app.locked = true
  app.token = false
  app.historyRange = '1y'
  app.version = -1
  app.links = []
  app.data = example()
  app.demo = true
  app.active = []
  window.graph = []
  clearFilters()
  app.expenseList = []
  app.scope = ''
  dialog.close()
  dialog.innerHTML = ''
  $('nav').innerHTML = ''
  $('aside').innerHTML = ''
}
function screen(title, text, body) {
  lockApp()
  $('main').innerHTML =
    '<section class="signin"><img width="80" src="' +
    $('header img').src +
    '" alt=""><h1>' +
    title +
    '</h1><p>' +
    text +
    '</p>' +
    body +
    '</section>'
}
// Binds a form on the sign-in screens. Errors appear in the form itself.
function onForm(submit) {
  const form = $('.signinForm')
  form.onsubmit = async (e) => {
    e.preventDefault()
    const button = form.querySelector('button.primary')
    button.disabled = true
    try {
      await submit(Object.fromEntries(new FormData(form)))
    } catch (error) {
      const alert = form.querySelector('[role=alert]')
      if (alert) alert.textContent = error.message
    } finally {
      button.disabled = false
    }
  }
}
const formEnd = (label) =>
  '<div role="alert"></div><button class="primary">' + label + '</button></form>'

export function showLogin() {
  screen(
    'Willkommen zurück',
    'Öffne deine Finanzübersicht auf diesem Gerät.',
    '<form class="signinForm">' +
      passwordFields(true) +
      (app.twoFactor ? codeField('totp') : '') +
      remember +
      formEnd('Anmelden') +
      '<p class="hint">Passwort oder Zwei-Faktor-App verloren? Auf dem Server setzt <code>node scripts/reset-access.mjs</code> die Anmeldung zurück.</p>',
  )
  onForm(async (f) => {
    await api('login', { password: f.password, totp: f.totp, remember: f.remember === 'on' })
    const next = await api('session')
    if (next.twoFactorMissing) return requireTwoFactor()
    await signedIn()
  })
}

// First start: password and two-factor app in one go, opened through the setup link.
export function showSetup(token) {
  if (!token) {
    screen(
      'Piepen einrichten',
      'Öffne den Einrichtungslink vom Server. Er ist eine Stunde gültig und nur einmal nutzbar.',
      '<p class="hint">Der Server zeigt ihn beim Start an, mit Docker über <code>docker compose logs piepen</code>. Ist er abgelaufen, erzeugt <code>node scripts/reset-access.mjs</code> auf dem Server einen neuen.</p>',
    )
    return
  }
  screen(
    'Piepen einrichten',
    'Schritt 1 von 2: Lege dein Passwort fest.',
    '<form class="signinForm">' + passwordFields(false) + formEnd('Weiter'),
  )
  onForm(async (f) => {
    const problem = passwordProblem(f.password)
    if (problem) throw Error(problem)
    if (f.password !== f.repeat) throw Error('Die beiden Passwörter sind verschieden.')
    const setup = await api('setup-start', { token })
    screen(
      'Piepen einrichten',
      'Schritt 2 von 2: Richte die Zwei-Faktor-App ein. Du brauchst sie bei jeder neuen Anmeldung.',
      '<form class="signinForm">' +
        totpSteps(setup) +
        codeField('totp') +
        remember +
        formEnd('Einrichtung abschließen'),
    )
    onForm(async (g) => {
      await api('setup-finish', {
        token,
        password: f.password,
        totp: g.totp,
        remember: g.remember === 'on',
      })
      notice('Piepen ist eingerichtet')
      await signedIn()
    })
  })
}

// Installations from before the required app: signed in with the password, app still missing.
export async function requireTwoFactor() {
  const setup = await api('totp-setup')
  screen(
    'Zwei-Faktor-App einrichten',
    'Piepen verlangt jetzt bei jeder neuen Anmeldung zusätzlich einen Code aus einer Authenticator-App.',
    '<form class="signinForm">' +
      totpSteps(setup) +
      codeField('code') +
      formEnd('Bestätigen') +
      btn('lock', 'Abmelden', 'link'),
  )
  onForm(async (f) => {
    await api('totp-enable', { code: f.code })
    app.twoFactor = true
    notice('Zwei-Faktor-App aktiv')
    await signedIn()
  })
}

export async function signedIn() {
  app.token = true
  app.locked = false
  dialog.close()
  window.scrollTo(0, 0)
  try {
    await loadBank()
  } catch (e) {
    showLogin()
    throw e
  }
}

export const refreshBank = () => {
  if (
    !app.managed &&
    !app.demo &&
    !dialog.open &&
    !document.hidden &&
    needsDailyTraining(app.data)
  ) {
    installClassifier(app.data, trainClassifier(app.data))
    try {
      localStorage.setItem(storage, JSON.stringify(app.data))
    } catch {
      notice('Training konnte nicht gespeichert werden.')
    }
    render()
  }
  if (!dialog.open && app.today !== localDay()) render()
  if (app.token && !dialog.open && !document.hidden)
    loadBank('state', {}, true).catch((e) => notice(e.message))
}
