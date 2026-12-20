import {
  correctionLimit,
  installClassifier,
  needsDailyTraining,
  trainClassifier,
  updateTraining,
} from '../../shared/classifier.mjs'
import { captureForecast, prepare } from '../../shared/engine.mjs'
import { mergeStates, MergeConflict } from '../../shared/merge.mjs'
import { $, btn, dialog, field, modal, notice } from './dom.mjs'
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

export function showLogin() {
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
  $('main').innerHTML =
    '<section class="signin"><img width="80" src="' +
    $('header img').src +
    '" alt=""><h1>Willkommen zurück</h1><p>Öffne deine Finanzübersicht auf diesem Gerät.</p>' +
    (app.passwordSet
      ? '<form class="signinForm">' +
        field(
          'Passwort',
          'password',
          '',
          'type="password" required autofocus autocomplete="current-password"',
        ) +
        (app.totp
          ? field(
              'Zwei-Faktor-Code',
              'totp',
              '',
              'required inputmode="numeric" autocomplete="one-time-code" maxlength="7"',
            )
          : '') +
        remember +
        '<div role="alert"></div><button class="primary">Anmelden</button></form>'
      : '') +
    (app.hasPasskey ? btn('signin', 'Mit Passkey anmelden') : '') +
    (app.codeLogin === false
      ? ''
      : btn('unlock', 'Mit Zugangscode anmelden', app.passwordSet ? 'link' : 'primary') +
        (app.passwordSet
          ? ''
          : '<p>Beim ersten Mal den FM_TOKEN aus deiner Serverkonfiguration verwenden. Danach legst du in den Einstellungen unter „Anmeldung & Geräte“ ein Passwort fest.</p>')) +
    '</section>'
  const form = $('.signinForm')
  if (form)
    form.onsubmit = async (e) => {
      e.preventDefault()
      const f = Object.fromEntries(new FormData(form))
      try {
        await api('password-login', {
          password: f.password,
          totp: f.totp,
          remember: f.remember === 'on',
        })
        await signedIn()
      } catch (error) {
        form.querySelector('[role=alert]').textContent = error.message
      }
    }
}

export async function signedIn() {
  app.token = true
  app.locked = false
  dialog.close()
  try {
    await loadBank()
  } catch (e) {
    showLogin()
    throw e
  }
}

export function unlock() {
  modal(
    'Anmelden',
    field(
      'Server-Zugangscode',
      'code',
      '',
      'type="password" required autofocus autocomplete="current-password"',
    ) + remember,
    async (f) => {
      await api('login', { code: f.code, remember: f.remember === 'on' })
      await signedIn()
    },
    'Anmelden',
  )
}

export async function passkey(register, name = '') {
  if (!window.PublicKeyCredential || !window.SimpleWebAuthnBrowser)
    throw Error('Passkeys benötigen HTTPS oder localhost und ein kompatibles Gerät.')
  const type = register ? 'register' : 'authenticate'
  const { id, options } = await api(type + '-options')
  const method = register ? 'startRegistration' : 'startAuthentication'
  const response = await window.SimpleWebAuthnBrowser[method]({ optionsJSON: options })
  await api(type + '-finish', { id, response, name })
  if (register) {
    app.hasPasskey = true
  } else await signedIn()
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
