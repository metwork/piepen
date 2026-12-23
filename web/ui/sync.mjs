import {
  correctionLimit,
  installClassifier,
  needsDailyTraining,
  trainClassifier,
  updateTraining,
} from '../../shared/classifier.mjs'
import { captureForecast, prepare } from '../../shared/engine.mjs'
import { mergeStates, MergeConflict } from '../../shared/merge.mjs'
import { showProgress, syncResult } from './bank-status.mjs'
import { $, btn, dialog, esc, field, notice } from './dom.mjs'
import { passwordHint, passwordProblem } from '../../shared/password-rule.mjs'
import { resetLists } from './insights.mjs'
import { render } from './render.mjs'
import { app, example, localDay, storage, unfolded } from './state.mjs'
import { clearFilters } from './transactions.mjs'
import { leaveList, updateUnseen } from './unseen.mjs'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Saves the whole state. If the server changed in between, for example through a bank
// sync or another device, the edit is merged into the new state and saved again. During a
// sync one bank after the other is stored, so this can happen several times in a row.
async function saveMerged() {
  let state = prepare(app.data)
  for (let attempt = 1; ; attempt++)
    try {
      const result = await api('save', { version: app.version, state })
      app.base = JSON.stringify(state)
      return result
    } catch (e) {
      if (e.status !== 409 || !app.base || attempt === 6) throw e
      const fresh = await api('state')
      if (!fresh.state) throw e
      let merged
      try {
        merged = mergeStates(JSON.parse(app.base), JSON.parse(JSON.stringify(state)), fresh.state)
      } catch (conflict) {
        if (conflict instanceof MergeConflict) throw e
        throw conflict
      }
      app.data = state = prepare(merged)
      app.version = fresh.version
      app.base = JSON.stringify(fresh.state)
    }
}

// Closes the window in use. With next it stays open instead, and next draws what follows. It is told
// whether saving failed.
export async function save(msg, next) {
  const proceed = (failed = false) => {
    if (!next) dialog.close()
    render()
    // Nothing follows if the window was closed in the meantime.
    if (next && dialog.open) next(failed)
  }
  if (app.managed && !app.demo) {
    if (app.saving || app.locked) return
    app.saving = true
    document.body.inert = true
    try {
      const result = await saveMerged()
      app.version = result.version
      app.data.mlStats = result.mlStats
      if (result.clearModel) for (const r of app.data.rows) delete r.ml
      proceed()
      notice(msg + ' · Synchronisiert')
    } catch (e) {
      const message =
        e.status === 409 ? e.message : 'Speichern nicht bestätigt. Bitte Daten erneut prüfen.'
      if (!app.locked) {
        try {
          const fresh = await api('state')
          app.version = fresh.version
          app.base = JSON.stringify(fresh.state ?? null)
          app.data = fresh.state || example()
          app.demo = !fresh.state
          proceed(true)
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
      proceed(true)
      notice('Speichern fehlgeschlagen. Bitte Daten exportieren.')
      return
    }
  }
  proceed()
  notice(msg + (app.demo ? ' · Demo' : ''))
}
// For what is saved as soon as it is chosen. Each change waits for the one before, so quick ones
// neither get lost nor overtake each other.
let before = Promise.resolve()
export const inTurn = (work) => (before = before.then(work, work))

// The browser reports a lost connection in its own words, so they are replaced.
function unreachable() {
  throw Error('Server nicht erreichbar.')
}
export async function api(path, body = {}) {
  const res = await fetch('/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(unreachable)
  if (!res.headers.get('content-type')?.includes('application/json')) unreachable()
  const data = await res.json().catch(unreachable)
  if (res.status === 401) showLogin()
  if (data.error) throw Object.assign(Error(data.error), { status: res.status })
  return data
}

// An open form and a search refer to the rows on screen. The next check after they are
// done applies the new state.
const editing = () => dialog.open || !!document.activeElement?.matches('main input, main select')

// Runs an action if one is given, and then applies what has changed on the server.
export async function loadBank(path = 'state', args = {}, quiet = false) {
  if (app.saving || !app.token) return
  const form = dialog.open ? $('dialog form') : null
  const response = path === 'state' ? null : await api(path, args)
  // One request for the state at a time. A check in the background can skip its turn.
  if (app.bankBusy && quiet) return
  while (app.bankBusy) await sleep(50)
  if (app.saving || !app.token) return response
  app.bankBusy = true
  try {
    const prior = app.version,
      result = await api('state', { version: app.version })
    if (!app.token || app.saving || prior !== app.version) return response
    if (quiet ? editing() : dialog.open && $('dialog form') !== form) return response
    const marked = updateUnseen(result.unseen)
    const changed =
      marked ||
      app.bankReady !== result.bank ||
      app.version !== result.version ||
      JSON.stringify(app.links) !== JSON.stringify(result.links)
    app.trainingStatus = result.training || 'idle'
    app.historyRange = result.historyRange || '1y'
    app.syncInterval = result.syncInterval || '8h'
    app.openingRefresh = result.openingRefresh !== false
    app.attended = !!result.attended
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
    // Started by the server, by another device or before this page was loaded.
    if (result.progress && !following) follow(result).then(announce, () => {})
    return response
  } finally {
    app.bankBusy = false
  }
}

let following = null
// Shows how far a running sync is until it ends, and resolves with its result.
export const follow = (status) =>
  (following ??= watch(status).finally(() => {
    following = app.progress = null
    showProgress()
  }))
async function watch(status) {
  let seen = 0,
    misses = 0,
    started
  for (let pause = 400; status.progress; pause = 1200) {
    app.progress = status.progress
    started = app.progress.started
    showProgress()
    // New bookings appear as soon as their bank has answered.
    if (app.progress.added > seen) {
      seen = app.progress.added
      await loadLatest()
    }
    await sleep(pause)
    if (!app.token) return null
    try {
      status = await api('status')
      misses = 0
    } catch (e) {
      // A phone loses its connection now and then. The sync goes on without it.
      if (!app.token || ++misses === 5) throw e
    }
  }
  app.progress = null
  await loadLatest()
  return status.last?.started === started ? status.last : null
}
// Unlike a regular check this one does not skip its turn.
async function loadLatest() {
  while (app.bankBusy) await sleep(50)
  await loadBank('state', {}, true).catch(() => {})
}
// Says how a sync ended, once somebody can see it. Its data waits for an open form or search,
// and so does the message. If the next sync is already running, that one has its own message.
export async function report(result, failedOnly) {
  const away = () => document.hidden || editing()
  if (away()) {
    while (app.token && away()) await sleep(500)
    await loadLatest()
  }
  if (app.token && !app.progress) notice(syncResult(result, failedOnly))
}
// A sync that nobody asked for here only speaks up when it brought something new.
function announce(result) {
  if (result?.added) report(result)
}

// Asks for fresh data when the app comes to the front. The server decides which banks are due.
export async function opened() {
  if (!app.token || !app.bankReady || !app.links.length || app.progress || document.hidden) return
  try {
    const status = await api('opened')
    const result = status.progress && (await follow(status))
    if (result) report(result)
  } catch {
    // The regular check reports a lost connection.
  }
}

// Own devices stay signed in. Untick it on a shared computer.
const remember =
  '<label class="check"><input type="checkbox" name="remember" checked>Auf diesem Gerät 30 Tage angemeldet bleiben</label>'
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
  app.unseen = new Set()
  app.progress = null
  app.data = example()
  app.demo = true
  app.active = []
  app.contractOf = new Map()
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
      formEnd('Anmelden'),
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
      '<p class="hint">Du findest ihn im Serverprotokoll, bei Docker mit <code>docker compose logs piepen</code>. Ist er abgelaufen, erzeugst du mit <code>node scripts/reset-access.mjs</code> einen neuen.</p>',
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
  opened()
}

// A lost connection is reported once and not with every check.
let offline = false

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
  if (app.token && !editing() && !document.hidden)
    loadBank('state', {}, true).then(
      () => {
        offline = false
      },
      (e) => {
        if (!offline) notice(e.message)
        offline = true
      },
    )
}
