// The access to Enable Banking: an application is registered there and Piepen gets its key. The
// setup of a new installation and a window of the app lead through the same steps.
import { bankSettings, connect } from './banks.mjs'
import { $, backLink, btn, dialog, esc, icon, modal, notice } from './dom.mjs'
import { app } from './state.mjs'
import { api, loadBank } from './sync.mjs'

const controlPanel =
  '<a class="openPanel" href="https://enablebanking.com/cp/applications" target="_blank" rel="noopener">Control Panel öffnen' +
  icon('outside') +
  '</a>'
// What to enter at Enable Banking, under the name it has there.
const entry = (label, value, end = '') =>
  '<div class="setupEntry"><small>' + label + '</small><b>' + esc(value) + '</b>' + end + '</div>'
const copyEntry = (label, value) =>
  entry(
    label,
    value,
    '<button type="button" data-act="copyText" title="Kopieren" aria-label="' +
      label +
      ' kopieren">' +
      icon('copy') +
      '</button>',
  )
const returnAddress = () => copyEntry('Allowed redirect URLs', location.origin + '/callback')

export async function copyText(button) {
  try {
    await navigator.clipboard.writeText(button.previousElementSibling.textContent)
  } catch {
    throw Error('Kopieren ist hier nicht möglich. Markiere den Text und kopiere ihn von Hand.')
  }
  button.innerHTML = icon('check')
  setTimeout(() => (button.innerHTML = icon('copy')), 3000)
  notice('Kopiert')
}

const guide = () =>
  '<p>Über diesen Dienst ruft Piepen deine Konten ab.</p>' +
  '<div class="setupPart"><h3>1. Anwendung anlegen</h3>' +
  controlPanel +
  '<p>Wähle dort „Production“ und übernimm:</p>' +
  copyEntry('Application name und description', 'Piepen') +
  returnAddress() +
  copyEntry('Privacy URL und Terms URL', location.origin) +
  entry('Email for data protection matters', 'deine E-Mail-Adresse') +
  '</div><div class="setupPart"><h3>2. Schlüsseldatei auswählen</h3>' +
  '<div class="keyFile"><input type="file" aria-label="Schlüsseldatei">' +
  icon('key') +
  '<span><b>Datei auswählen<span> oder hierher ziehen</span></b><small>Nach „Register“ lädt dein Browser sie automatisch herunter. Sie endet auf .pem.</small></span></div>' +
  '<label hidden>Application ID<input name="id" autocomplete="off" spellcheck="false" required><small>Sie steht im Control Panel hinter dem Namen der Anwendung.</small></label></div>' +
  (app.links.length
    ? '<p>Wechselst du zu einer anderen Anwendung, musst du deine Banken danach neu verbinden.</p>'
    : '')

const marks = { fine: 'check', open: 'alert', saved: 'key' }
const finding = (state, title, text = '', end = '') =>
  '<li class="' +
  state +
  '">' +
  icon(marks[state]) +
  '<div><b>' +
  title +
  '</b>' +
  text +
  '</div>' +
  end +
  '</li>'
const small = (text) => '<small>' + text + '</small>'
const keyFinding = (state, title, text) =>
  finding(state, title, text, btn('otherKey', 'Ändern', 'link'))
const box = (...list) => '<div class="setupPart"><ul>' + list.join('') + '</ul></div>'
// What Enable Banking says about the application. It may leave out all but the last part.
function findings({ name, production, redirect, active }) {
  const called = '„' + esc(name || 'Piepen') + '“'
  const kind = production ? 'Production' : 'Sandbox'
  const key = keyFinding(
    'fine',
    'Schlüsseldatei passt',
    name && small('Anwendung ' + called + ', ' + kind),
  )
  if (production === false)
    return box(
      key,
      finding(
        'open',
        'Nur für Tests geeignet',
        small(
          'In der „Sandbox“ gibt es keine echten Banken. Lege eine neue Anwendung an und wähle dabei „Production“.',
        ),
      ),
    )
  return box(
    key,
    redirect === false
      ? finding(
          'open',
          'Adresse für die Rückkehr fehlt',
          small('Ergänze sie im Control Panel bei ' + called + ':') +
            returnAddress() +
            (active ? controlPanel : ''),
        )
      : redirect && finding('fine', 'Adresse für die Rückkehr stimmt'),
    active
      ? finding('fine', 'Konten sind freigeschaltet')
      : finding(
          'open',
          'Konten noch nicht freigeschaltet',
          small(
            'Tippe im Control Panel bei ' +
              called +
              ' auf „Activate by linking accounts“ und verknüpfe alle Konten, die Piepen abrufen soll.',
          ) + controlPanel,
        ),
  )
}

// Leads through the steps. show(title, body, submit, label) puts one on the screen and returns its
// form. done() follows as soon as the access works.
export async function setUpAccess(show, done) {
  const title = app.bankReady ? 'Zugang zu Enable Banking' : 'Enable Banking einrichten'
  let access = {} // Until a file is chosen, the server checks the access it has stored.
  let form = dialog.open ? $('dialog form') : null
  const left = () => form && (!form.isConnected || form.closest('dialog:not([open])'))

  async function check() {
    const { ready, application } = await api('check-bank-access', access)
    if (left()) return
    if (ready && !app.bankReady) await done()
    else if (application) showFindings(application, ready)
    else showGuide()
  }
  // Whatever it says about the key, another one can be chosen.
  function showState(body, submit, label) {
    form = show(title, body, submit, label)
    form.querySelector('[data-act=otherKey]').onclick = showGuide
  }
  function showFindings(application, ready) {
    if (application.production === false)
      showState(findings(application), showGuide, 'Neue Anwendung anlegen')
    else showState(findings(application), ready ? null : check, 'Erneut prüfen')
  }
  function showGuide() {
    let key
    const submit = ({ id }) => {
      access = { id: id.trim(), key }
      return check()
    }
    form = show(title, guide(), submit, 'Zugang prüfen')
    const [input, id] = form.querySelectorAll('.setupPart input')
    const [name, hint] = form.querySelectorAll('.keyFile b, .keyFile small')
    const button = form.querySelector('.primary')
    button.disabled = true
    input.onchange = async () => {
      const file = input.files[0]
      if (!file) return
      // A key takes about three kilobytes. Reading more would be in vain.
      key = file.size < 20000 ? await file.text() : ''
      // Enable Banking names the file after the application.
      id.value = /[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}/i.exec(file.name)?.[0] ?? ''
      id.closest('label').hidden = !!id.value
      name.textContent = 'Schlüsseldatei ausgewählt'
      hint.textContent = file.name
      form.querySelector('[role=alert]').textContent = ''
      button.disabled = false
    }
  }

  try {
    await check()
  } catch (e) {
    // Signed out in the meantime, the sign-in is on the screen.
    if (e.status === 401 || left()) return
    showState(
      box(keyFinding('saved', 'Schlüsseldatei ist gespeichert', '')),
      check,
      'Erneut prüfen',
    )
    form.querySelector('[role=alert]').textContent = e.message
  }
}

export function bankAccess() {
  const back = dialog.open ? backLink('bankSettings', 'Bankabruf') : ''
  return setUpAccess(
    (title, body, submit, label) => modal(title, back + body, submit, label),
    async () => {
      await loadBank()
      if (app.links.length) bankSettings()
      else connect()
      notice('Enable Banking ist eingerichtet')
    },
  )
}
