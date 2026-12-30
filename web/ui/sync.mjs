// Keeps the data here and on the server the same: saving, the regular check for changes and a sync of
// the banks while it runs.
import {
  correctionLimit,
  installClassifier,
  needsDailyTraining,
  trainClassifier,
  updateTraining,
} from '../../shared/classifier.mjs'
import { localDay } from '../../shared/dates.mjs'
import { captureForecast, prepare, settleSince } from '../../shared/engine.mjs'
import { language, t } from '../../shared/language.mjs'
import { MergeConflict, mergeStates } from '../../shared/merge.mjs'
import { api } from './api.mjs'
import { showProgress, syncResult } from './bank-status.mjs'
import { $, dialog, notice } from './dom.mjs'
import { example } from './example.mjs'
import { useLanguage } from './preferences.mjs'
import { render, showLogin } from './screens.mjs'
import { app, storage } from './state.mjs'
import { updateUnseen } from './unseen.mjs'
import { renew } from './update.mjs'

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
      const base = JSON.parse(app.base)
      let merged
      try {
        merged = mergeStates(base, JSON.parse(JSON.stringify(state)), fresh.state)
      } catch (conflict) {
        if (conflict instanceof MergeConflict) throw e
        throw conflict
      }
      settleSince(merged, base)
      app.data = state = prepare(merged)
      app.version = fresh.version
      app.base = JSON.stringify(fresh.state)
    }
}

// Closes the window in use. With next it stays open instead, and next draws what follows. It is told
// whether saving failed. Without a message the window itself has to say what was saved.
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
      proceed()
      if (msg) notice(msg + ' · ' + t('Synchronized'))
    } catch (e) {
      const message =
        e.status === 409 ? e.message : t('Saving was not confirmed. Please check your data again.')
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
      notice(t('Saving failed. Please export your data.'))
      return
    }
  }
  proceed()
  if (msg) notice(msg + (app.demo ? ' · ' + t('Demo') : ''))
}
// For what is saved as soon as it is chosen. Each change waits for the one before, so quick ones
// neither get lost nor overtake each other.
let before = Promise.resolve()
export const inTurn = (work) => (before = before.then(work, work))
// A window can save its choices while it stays open. The buttons that lead out of it or save the rest
// wait until that is done. If it fails, the window is another one that says so, and nothing follows.
export function waitForSaving(form, buttons) {
  const wait = (e) => {
    const button = e.target.closest(buttons)
    if (!button || !app.saving) return
    e.stopPropagation()
    e.preventDefault()
    form.inert = true
    inTurn(() => {
      form.inert = false
      if (dialog.open && form.isConnected) button.click()
    })
  }
  form.addEventListener('click', wait, true)
}

// An open form and a search refer to the rows on screen. The next check after they are
// done applies the new state.
const editing = () => dialog.open || !!document.activeElement?.matches('main input, main select')
// A new version does not interrupt anybody who uses the page.
const unused = () => !editing() && !app.saving && !app.progress && Date.now() - app.lastUse > 60000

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
    // Chosen on another device.
    const translated = result.language !== language
    if (translated) await useLanguage(result.language)
    const marked = updateUnseen(result.unseen)
    const changed =
      marked ||
      translated ||
      app.bankReady !== result.bank ||
      app.version !== result.version ||
      JSON.stringify(app.links) !== JSON.stringify(result.links)
    app.historyRange = result.historyRange || '1y'
    app.syncInterval = result.syncInterval || '8h'
    app.openingRefresh = result.openingRefresh !== false
    app.attended = !!result.attended
    app.links = result.links
    app.bankReady = result.bank
    app.accessInEnv = !!result.accessInEnv
    app.pushKey = result.publicKey
    app.program = result.program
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
      notice(t('The training could not be saved.'))
    }
    render()
  }
  if (!dialog.open && app.today !== localDay()) render()
  if (app.token && !editing() && !document.hidden)
    loadBank('state', {}, true).then(
      () => {
        offline = false
        renew(app.program, unused)
      },
      (e) => {
        if (!offline) notice(e.message)
        offline = true
      },
    )
}
