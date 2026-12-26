// Starts the app and passes on what somebody taps, chooses or types.
import { t } from '../shared/language.mjs'
import { runAction } from './ui/actions.mjs'
import { api } from './ui/api.mjs'
import { $, closeOnBackdrop, dialog, notice } from './ui/dom.mjs'
import { rememberFold } from './ui/figures.mjs'
import { rememberedLanguage, useLanguage } from './ui/preferences.mjs'
import { render } from './ui/render.mjs'
import { useScreens } from './ui/screens.mjs'
import { enter, showLogin } from './ui/sign-in.mjs'
import { app } from './ui/state.mjs'
import { opened, refreshBank } from './ui/sync.mjs'
import { filtered } from './ui/transactions.mjs'
import { leaveList, useList } from './ui/unseen.mjs'
import { renewFirst } from './ui/update.mjs'

document.onclick = (e) => {
  const button = e.target.closest('[data-act]')
  if (button) runAction(button)
}

closeOnBackdrop(dialog)

document.onchange = ({ target: { id, value } }) => {
  if (id === 'accountFilter' || id === 'filter') app.rowLimit = 50
  if (id === 'contractOrder') app.contractOrder = value
  else if (id === 'contractFilter') app.contractFilter = value
  else if (id === 'scope') app.scope = value
  else if (id === 'accountFilter') app.accountFilter = value
  else if (id === 'horizon') {
    app.horizon = +value
    app.calendarPage = 0
  } else if (id === 'filter') {
    app.filter = value
    app.expenseSelection = ''
  } else return
  render(['scope', 'horizon'].includes(id) ? 'plot' : '')
}

// Toggling does not bubble, so it is caught on the way down.
document.addEventListener('toggle', rememberFold, true)

document.oninput = ({ target }) => {
  if (target.id === 'query') {
    app.query = target.value
    app.rowLimit = 50
    showResults()
  }
}
// Renders the list alone, so the search above it keeps the focus.
function showResults() {
  if ($('#results')) $('#results').innerHTML = filtered()
}

// The setup link carries its token in the fragment, which never reaches server logs. It leaves the
// address, but a reload in the middle of the setup still finds it.
if (location.hash.startsWith('#setup='))
  history.replaceState({ setupToken: location.hash.slice(7) }, '', location.pathname)
// The bank sends the person back with one of these.
function reportConsent() {
  if (!['#connected', '#error'].includes(location.hash)) return
  notice(
    location.hash === '#connected'
      ? t('Consent received · Loading bank data')
      : t('Consent failed or canceled'),
  )
  history.replaceState(null, '', '#accounts')
}

window.onhashchange = () => {
  // The setup link, pasted into a tab that already shows Piepen, starts over like in a new one.
  if (location.hash.startsWith('#setup=')) return location.reload()
  render()
  useList()
}
// These come after the handlers above, so they also cover what a tap has just brought up.
for (const type of ['pointerdown', 'keydown', 'wheel', 'click', 'change', 'input'])
  window.addEventListener(
    type,
    () => {
      app.lastUse = Date.now()
      useList()
    },
    { passive: true },
  )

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
  const remembered = rememberedLanguage()
  // Data from before there was a choice belongs to a German app.
  await useLanguage(remembered || (app.saved ? 'de' : 'en'))
  if (location.protocol === 'file:') {
    render()
    return
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {})
  try {
    const session = await api('session')
    if (await renewFirst(session.program)) return
    app.managed = session.managed
    if (!app.managed) {
      render()
      return
    }
    sessionStorage.removeItem('fm-access')
    app.demo = true
    // Until the setup is finished, the language chosen in this browser counts.
    await useLanguage((session.setup && remembered) || session.language)
    reportConsent()
    await enter(session, history.state?.setupToken)
  } catch (e) {
    app.locked = true
    $('main').innerHTML =
      '<section class="signin"><h2>' +
      t('Server not reachable') +
      '</h2><p>' +
      t('A connection is needed for your synchronized data.') +
      '</p><a href="/">' +
      t('Try again') +
      '</a></section>'
  }
}

useScreens({ render, showLogin })
startup()
