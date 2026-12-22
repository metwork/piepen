import { runAction } from './ui/actions.mjs'
import { changeAccountPlacement } from './ui/accounts.mjs'
import { $, closeOnBackdrop, dialog, notice } from './ui/dom.mjs'
import { rememberFold } from './ui/figures.mjs'
import { setTheme } from './ui/preferences.mjs'
import { render } from './ui/render.mjs'
import { app, example } from './ui/state.mjs'
import {
  api,
  opened,
  refreshBank,
  requireTwoFactor,
  save,
  showLogin,
  showSetup,
  signedIn,
} from './ui/sync.mjs'
import { filtered } from './ui/transactions.mjs'
import { leaveList, useList } from './ui/unseen.mjs'

document.onclick = (e) => {
  const button = e.target.closest('[data-act]')
  if (button) runAction(button)
}

closeOnBackdrop(dialog)

document.onchange = ({ target: t }) => {
  if (t.matches('.accountControls select')) return changeAccountPlacement(t)
  if (t.id === 'enableModel') {
    app.data.mlEnabled = t.checked
    if (!t.checked) {
      delete app.data.mlStats
      for (const r of app.data.rows) delete r.ml
    }
    save(t.checked ? 'Modell aktiviert' : 'Modell deaktiviert')
    return
  }
  if (t.id === 'availableUntil') {
    app.data.availableUntil = t.value
    save('Zeitraum gespeichert')
    return
  }
  if (t.id === 'theme') {
    setTheme(t.value)
    return
  }
  if (t.id === 'bankNotices') {
    if (t.value) app.data.showNotices = true
    else delete app.data.showNotices
    save(t.value ? 'Bankhinweise werden angezeigt' : 'Bankhinweise ausgeblendet')
    return
  }
  if (t.id === 'accountFilter' || t.id === 'filter') app.rowLimit = 50
  if (t.id === 'contractOrder') app.contractOrder = t.value
  else if (t.id === 'contractFilter') app.contractFilter = t.value
  else if (t.id === 'scope') app.scope = t.value
  else if (t.id === 'accountFilter') app.accountFilter = t.value
  else if (t.id === 'horizon') {
    app.horizon = +t.value
    app.calendarPage = 0
  } else if (t.id === 'filter') {
    app.filter = t.value
    app.expenseSelection = ''
  } else return
  render(['scope', 'horizon'].includes(t.id) ? 'plot' : '')
}

// Toggling does not bubble, so it is caught on the way down.
document.addEventListener('toggle', rememberFold, true)

document.oninput = ({ target: t }) => {
  if (t.id === 'query') {
    app.query = t.value
    app.rowLimit = 50
    showResults()
  }
}
// Renders the list alone, so the search above it keeps the focus.
function showResults() {
  if ($('#results')) $('#results').innerHTML = filtered()
}

// The setup link carries its token in the fragment, which never reaches server logs.
const setupToken = location.hash.startsWith('#setup=') ? location.hash.slice(7) : ''
if (setupToken) history.replaceState(null, '', location.pathname)
if (['#connected', '#error'].includes(location.hash)) {
  notice(
    location.hash === '#connected'
      ? 'Freigabe erhalten · Bankdaten werden geladen'
      : 'Freigabe fehlgeschlagen oder abgebrochen',
  )
  history.replaceState(null, '', '#accounts')
}

window.onhashchange = () => {
  render()
  useList()
}
// These come after the handlers above, so they also cover what a tap has just brought up.
for (const type of ['pointerdown', 'keydown', 'wheel', 'click', 'change', 'input'])
  window.addEventListener(type, useList, { passive: true })

window.addEventListener('pageshow', (e) => {
  if (e.persisted && app.managed) location.reload()
})

setInterval(refreshBank, 15000)

// Coming back after more than ten minutes is a new visit. The dots of the last one are gone then.
const sameVisit = 10 * 60000
let hiddenSince = 0
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenSince = Date.now()
  else if (Date.now() - hiddenSince > sameVisit) {
    leaveList()
    showResults()
  }
  refreshBank()
  opened()
})
// Changes on the server wait while the search is in use. The delay leaves time for a tap.
document.addEventListener('focusout', ({ target }) => {
  if (target.id === 'query') setTimeout(refreshBank, 1000)
})

async function startup() {
  if (location.protocol === 'file:') {
    render()
    return
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {})
  try {
    const result = await api('session')
    app.twoFactor = !!result.twoFactor
    app.managed = result.managed
    if (!app.managed) {
      render()
      return
    }
    sessionStorage.removeItem('fm-access')
    app.demo = true
    app.data = example()
    if (result.authenticated) await signedIn()
    else if (result.twoFactorMissing) await requireTwoFactor()
    else if (result.setup) showSetup(setupToken)
    else showLogin()
  } catch (e) {
    app.locked = true
    $('main').innerHTML =
      '<section class="signin"><h2>Server nicht erreichbar</h2><p>Für deine synchronisierten Daten ist eine Verbindung erforderlich.</p><a href="/">Erneut versuchen</a></section>'
  }
}

startup()
