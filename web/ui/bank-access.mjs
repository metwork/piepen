// The access to Enable Banking: an application is registered there and Piepen gets its key. The
// setup of a new installation and a window of the app lead through the same steps.
import { t } from '../../shared/language.mjs'
import { bankSettings, connect } from './banks.mjs'
import { $, backLink, btn, copyButton, dialog, esc, icon, modal, notice } from './dom.mjs'
import { app } from './state.mjs'
import { api, loadBank } from './sync.mjs'

const controlPanel = () =>
  '<a class="openPanel" href="https://enablebanking.com/cp/applications" target="_blank" rel="noopener">' +
  t('Open control panel') +
  icon('outside') +
  '</a>'
// What to enter at Enable Banking, under the name it has there.
const entry = (label, value, end = '') =>
  '<div class="setupEntry"><small>' + label + '</small><b>' + esc(value) + '</b>' + end + '</div>'
const copyEntry = (label, value) => entry(label, value, copyButton(label, value))
const returnAddress = () => copyEntry('Allowed redirect URLs', location.origin + '/callback')

const guide = () =>
  '<p>' +
  t('Piepen fetches your accounts through this service.') +
  '</p>' +
  '<div class="setupPart"><h3>' +
  t('1. Create an application') +
  '</h3>' +
  controlPanel() +
  '<p>' +
  t('Choose “Production” there and enter:') +
  '</p>' +
  copyEntry(t('Application name and description'), 'Piepen') +
  returnAddress() +
  copyEntry(t('Privacy URL and Terms URL'), location.origin) +
  entry('Email for data protection matters', t('your email address')) +
  '</div><div class="setupPart"><h3>' +
  t('2. Choose the key file') +
  '</h3>' +
  '<div class="keyFile"><input type="file" aria-label="' +
  t('Key file') +
  '">' +
  icon('key') +
  '<span><b>' +
  t('Choose file') +
  '<span> ' +
  t('or drop it here') +
  '</span></b><small>' +
  t('Your browser downloads it automatically after “Register”. It ends in .pem.') +
  '</small></span></div>' +
  '<label hidden>Application ID<input name="id" autocomplete="off" spellcheck="false" required><small>' +
  t('You will find it next to the name of the application in the control panel.') +
  '</small></label></div>' +
  (app.links.length
    ? '<p>' +
      t('If you switch to another application, you have to connect your banks again afterwards.') +
      '</p>'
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
  finding(state, title, text, btn('otherKey', t('Change'), 'link'))
const box = (...list) => '<div class="setupPart"><ul>' + list.join('') + '</ul></div>'
// What Enable Banking says about the application. It may leave out all but the last part.
function findings({ name, production, redirect, active }) {
  const called = { name: esc(name || 'Piepen') }
  const kind = production ? 'Production' : 'Sandbox'
  const key = keyFinding(
    'fine',
    t('Key file matches'),
    name && small(t('Application “{name}”, {kind}', { ...called, kind })),
  )
  if (production === false)
    return box(
      key,
      finding(
        'open',
        t('Only suitable for tests'),
        small(
          t(
            'There are no real banks in the “Sandbox”. Create a new application and choose “Production” for it.',
          ),
        ),
      ),
    )
  return box(
    key,
    redirect === false
      ? finding(
          'open',
          t('Return address is missing'),
          small(t('Add it in the control panel under “{name}”:', called)) +
            returnAddress() +
            (active ? controlPanel() : ''),
        )
      : redirect && finding('fine', t('Return address is correct')),
    active
      ? finding('fine', t('Accounts are activated'))
      : finding(
          'open',
          t('Accounts not activated yet'),
          small(
            t(
              'Tap “Activate by linking accounts” under “{name}” in the control panel and link all accounts that Piepen should fetch.',
              called,
            ),
          ) + controlPanel(),
        ),
  )
}

// Leads through the steps. show(title, body, submit, label) puts one on the screen and returns its
// form. done() follows as soon as the access works.
export async function setUpAccess(show, done) {
  const title = app.bankReady ? t('Access to Enable Banking') : t('Set up Enable Banking')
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
      showState(findings(application), showGuide, t('Create new application'))
    else showState(findings(application), ready ? null : check, t('Check again'))
  }
  function showGuide() {
    let key
    const submit = ({ id }) => {
      access = { id: id.trim(), key }
      return check()
    }
    form = show(title, guide(), submit, t('Check access'))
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
      name.textContent = t('Key file chosen')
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
    showState(box(keyFinding('saved', t('Key file is stored'), '')), check, t('Check again'))
    form.querySelector('[role=alert]').textContent = e.message
  }
}

export function bankAccess() {
  const back = dialog.open ? backLink('bankSettings', t('Bank sync')) : ''
  return setUpAccess(
    (title, body, submit, label) => modal(title, back + body, submit, label),
    async () => {
      await loadBank()
      if (app.links.length) bankSettings()
      else connect()
      notice(t('Enable Banking is set up'))
    },
  )
}
