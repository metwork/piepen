import { runAction } from './ui/actions.mjs'
import { $, dialog, notice } from './ui/dom.mjs'
import { setTheme } from './ui/preferences.mjs'
import { render } from './ui/render.mjs'
import { app, example } from './ui/state.mjs'
import { api, refreshBank, save, showLogin, signedIn } from './ui/sync.mjs'
import { filtered } from './ui/transactions.mjs'

document.onclick = (e) => {
  const button = e.target.closest('[data-act]')
  if (button) runAction(button)
}

// Clicks on the backdrop arrive at the dialog itself, as do clicks on its padding.
function onBackdrop(e) {
  if (e.target !== dialog) return false
  const box = dialog.getBoundingClientRect()
  return (
    e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom
  )
}
// The press must start outside too, so selecting text beyond the edge keeps the dialog open.
let pressedBackdrop = false
// Returning false from this handler would cancel the press and keep selects closed in Firefox.
dialog.onpointerdown = (e) => {
  pressedBackdrop = onBackdrop(e)
}
dialog.onclick = (e) => {
  if (pressedBackdrop && onBackdrop(e)) dialog.close()
  pressedBackdrop = false
}

document.onchange = ({ target: t }) => {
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
  if (t.id === 'accountFilter' || t.id === 'filter') app.rowLimit = 50
  if (t.id === 'contractOrder') app.contractOrder = t.value
  else if (t.id === 'contractFilter') app.contractFilter = t.value
  else if (t.id === 'scope') app.scope = t.value
  else if (t.id === 'accountFilter') app.accountFilter = t.value
  else if (t.id === 'span') app.span = +t.value
  else if (t.id === 'period') app.period = +t.value
  else if (t.id === 'horizon') {
    app.horizon = +t.value
    app.calendarPage = 0
  } else if (t.id === 'filter') {
    app.filter = t.value
    app.expenseSelection = ''
  } else return
  render(t.id === 'period' ? 'ring' : ['span', 'scope', 'horizon'].includes(t.id) ? 'plot' : '')
}

document.oninput = ({ target: t }) => {
  if (t.id === 'query') {
    app.query = t.value
    app.rowLimit = 50
    $('#results').innerHTML = filtered()
  }
}

if (['#connected', '#error'].includes(location.hash)) {
  notice(
    location.hash === '#connected'
      ? 'Freigabe erhalten · Bankdaten werden geladen'
      : 'Freigabe fehlgeschlagen oder abgebrochen',
  )
  history.replaceState(null, '', '#konten')
}

window.onhashchange = () => render()

window.addEventListener('pageshow', (e) => {
  if (e.persisted && app.managed) location.reload()
})

setInterval(refreshBank, 15000)

document.addEventListener('visibilitychange', refreshBank)

async function startup() {
  if (location.protocol === 'file:') {
    render()
    return
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {})
  try {
    const result = await api('session')
    app.hasPasskey = result.passkeys > 0
    app.managed = result.managed
    if (!app.managed) {
      render()
      return
    }
    sessionStorage.removeItem('fm-access')
    app.demo = true
    app.data = example()
    const script = document.createElement('script')
    script.src = '/passkeys.js'
    document.head.append(script)
    if (result.authenticated) await signedIn()
    else showLogin()
  } catch (e) {
    app.locked = true
    $('main').innerHTML =
      '<section class="signin"><h2>Server nicht erreichbar</h2><p>Für deine synchronisierten Daten ist eine Verbindung erforderlich.</p><a href="/">Erneut versuchen</a></section>'
  }
}

startup()
