// The small pieces every screen is made of: amounts, dates, icons, fields, windows and messages.
import { distance } from '../../shared/dates.mjs'
import { locale, t } from '../../shared/language.mjs'
import { app } from './state.mjs'

export const $ = (q) => document.querySelector(q)
export const dialog = $('dialog')
// Clicks on the backdrop arrive at the dialog itself, as do clicks on its padding.
export function closeOnBackdrop(el) {
  const outside = (e) => {
    if (e.target !== el) return false
    const box = el.getBoundingClientRect()
    return (
      e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom
    )
  }
  // The press must start outside too, so selecting text beyond the edge keeps the dialog open.
  let pressed = false
  el.addEventListener('pointerdown', (e) => {
    pressed = outside(e)
  })
  el.addEventListener('click', (e) => {
    if (pressed && outside(e)) el.close()
    pressed = false
  })
}
export const date = (d, opts = { day: 'numeric', month: 'short' }) =>
  new Date(d).toLocaleDateString(locale, { ...opts, timeZone: 'UTC' })
// The year only stands where the date would be ambiguous without it.
export const nearDate = (d) =>
  date(d, {
    day: 'numeric',
    month: 'short',
    ...(Math.abs(distance(app.today, d)) > 330 && { year: 'numeric' }),
  })
const currency = { style: 'currency', currency: 'EUR' }
export const money = (n) => (n / 100).toLocaleString(locale, currency)
// What stands for an amount while all of them are hidden.
export const hiddenAmount = () => t('€••••')
export const fmt = (n) => (app.hidden ? hiddenAmount() : money(n))
export const signed = (n) => (app.hidden ? hiddenAmount() : (n > 0 ? '+' : '') + money(n))
// At the end of a line, in green if money comes in.
export const amountTag = (n, text = signed(n)) =>
  '<b class="' + (n > 0 ? 'green' : '') + '">' + text + '</b>'
// On the scale of a chart, where cents only stand if there are any.
export const scaleMoney = (n) =>
  (n / 100).toLocaleString(locale, { ...currency, minimumFractionDigits: 0 })
// As somebody would type it.
export const plainMoney = (n) =>
  (n / 100).toLocaleString(locale, { minimumFractionDigits: 2, useGrouping: false })
export const esc = (v) =>
  String(v)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const paths = {
  shield: 'M12 3 4 6v5q0 6 8 10 8-4 8-10V6z M9 12l2 2 4-5',
  accounts: 'M2 5h20v14H2zM2 10h20M6 15h4',
  bank: 'M3 9l9-5 9 5M5 10v8M9.7 10v8M14.3 10v8M19 10v8M3 20h18',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18 M12 7v5l3 2',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  upload: 'M12 15V3m-5 5 5-5 5 5M4 16v4h16v-4',
  logout: 'M10 4H4v16h6M9 12h12m-5-5 5 5-5 5',
  analysis: 'M5 20V10h2v10zM11 20V4h2v16zM17 20V7h2v13z',
  list: 'M3 5h1M3 12h1M3 19h1M9 5h12M9 12h12M9 19h12',
  calendar: 'M4 5h16v16H4z M4 10h16 M8 3v4M16 3v4',
  sort: 'M3 5h18M6 12h12M10 19h4',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 1 0 0-13M15.3 15.3 20 20',
  back: 'M15 5l-7 7 7 7',
  overview: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  transactions: 'M3 7h17l-4-4M21 17H4l4 4',
  contracts: 'M5 3h10l4 4v14H5z M14 3v6h5 M9 13h6 M9 17h4',
  forecast: 'M2 18l7-8 5 4 8-10m-7 0h7v7',
  plus: 'M12 5v14M5 12h14',
  sync: 'M20 5v5h-5M4 19v-5h5M20 10a8.2 8.2 0 0 0-15-2M4 14a8.2 8.2 0 0 0 15 2',
  settings:
    'M9 5l1-3h4l1 3 3 1 2-.4 2 3.5-2 2v2l2 2-2 3.5-3-.6-2 1-1 3h-4l-1-3-2-1-3 .6-2-3.5 2-2v-2l-2-2L4 5.6 6 6z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  down: 'M6 9l6 6 6-6',
  right: 'M5 12h14m-6-6 6 6-6 6',
  next: 'M9 5l7 7-7 7',
  in: 'M18 6 6 18M6 7v11h11',
  out: 'M6 18 18 6M7 6h11v11',
  close: 'M6 6l12 12M6 18 18 6',
  skip: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M5.6 18.4 18.4 5.6',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  alert: 'M12 4 2.8 20h18.4z M12 10.5v4 M12 17.2h.01',
  pause: 'M9 6v12M15 6v12',
  eye: 'M2 12Q12 -4 22 12Q12 28 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  moon: 'M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9',
  globe:
    'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18 M3 12h18 M12 3c4.6 5.4 4.6 12.6 0 18 M12 3c-4.6 5.4-4.6 12.6 0 18',
  tag: 'M3 3h9l9 9-9 9-9-9z M8 8h.01',
  shop: 'M4 10v11h16V10M2 10l2-7h16l2 7zM10 21v-6h4v6',
  bell: 'M6 17V10a6 6 0 0 1 12 0v7l2 2H4zM10 22h4',
  key: 'M12 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M11 11l9 9M16 16l3-3',
  pencil: 'M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19z M13.5 7l3.5 3.5',
  person: 'M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4.5 20.5c.6-3.8 3.6-6 7.5-6s6.9 2.2 7.5 6',
  spark: 'M11 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 15.5v5M16.5 18h5',
  eyeOff: 'M2 12Q12 -4 22 12Q12 28 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M3 3l18 18',
  repeat: 'M3 11V9a3 3 0 0 1 3-3h13l-3-3M21 13v2a3 3 0 0 1-3 3H5l3 3',
  copy: 'M9 9h11v11H9z M5 15H4V4h11v1',
  outside: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
}
export const icon = (k) =>
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  paths[k] +
  '"/></svg>'
export const btn = (act, label, cl = '') =>
  '<button type="button" class="' + cl + '" data-act="' + act + '">' + label + '</button>'
export const select = (id, items, val, label) =>
  '<select id="' +
  id +
  '" name="' +
  id +
  '"' +
  (label ? ' aria-label="' + label + '"' : '') +
  '>' +
  Object.entries(items)
    .map(
      ([v, label]) =>
        '<option value="' +
        esc(v) +
        '" ' +
        (v == val ? 'selected' : '') +
        '>' +
        esc(label) +
        '</option>',
    )
    .join('') +
  '</select>'
export const pick = (id, items, val) =>
  '<span class="pick">' + select(id, items, val) + icon('down') + '</span>'
export const radio = (name, value, chosen, cl = '') =>
  '<input type="radio" class="' +
  cl +
  '" name="' +
  name +
  '" value="' +
  value +
  '"' +
  (value === chosen ? ' checked' : '') +
  '>'
// A few choices side by side, so that all of them are in sight.
export const segments = (name, label, items, chosen) =>
  '<div class="segments" role="radiogroup" aria-label="' +
  label +
  '">' +
  Object.entries(items)
    .map(([value, text]) => '<label>' + radio(name, value, chosen) + text + '</label>')
    .join('') +
  '</div>'

// Tells what has happened, at the edge of the screen or in the open window.
let timer
export function notice(text) {
  const el = $('dialog[open] .settingsFeedback') || $('[role=status]')
  el.textContent = text
  el.hidden = false
  clearTimeout(timer)
  timer = setTimeout(() => (el.hidden = true), 3200)
}

export const panel = (title, tab, content) =>
  '<section><div class="flex"><h2>' +
  title +
  '</h2>' +
  btn('goto-' + tab, t('Show all') + ' ' + icon('right'), 'link') +
  '</div>' +
  content +
  '</section>'
export const quick = (act, title, symbol) =>
  '<button type="button" class="gear" data-act="' +
  act +
  '" aria-label="' +
  title +
  '" title="' +
  title +
  '">' +
  icon(symbol) +
  '</button>'
// While a form is being processed its button rests. Errors appear in the form itself.
export function onSubmit(form, submit) {
  // A part of the form can have a message of its own.
  const alert = form.querySelector(':scope > [role=alert]')
  const button = form.querySelector('.primary:not([data-act])')
  form.onsubmit = async (e) => {
    e.preventDefault()
    if (!submit) return
    alert.textContent = ''
    button.disabled = true
    try {
      await submit(Object.fromEntries(new FormData(form)))
    } catch (error) {
      alert.textContent = error.message
    } finally {
      button.disabled = false
    }
  }
  return form
}
// The button at the end of a form that saves it.
export const saveButton = (form) => form.querySelector(':scope > .primary')
// Fills the window, opens it if necessary and returns its form.
export function modal(title, html, submit, label = t('Save')) {
  dialog.innerHTML =
    '<form><div class="flex"><h2>' +
    title +
    '</h2>' +
    quick('close', t('Close'), 'close') +
    '</div>' +
    html +
    '<p class="settingsFeedback" aria-live="polite" hidden></p><div role="alert"></div>' +
    (submit ? '<button class="primary">' + label + '</button>' : '') +
    '</form>'
  dialog.scrollTop = 0
  if (!dialog.open) dialog.showModal()
  // The sign-in page has a form of its own, so only the dialog's form is meant here.
  return onSubmit(dialog.querySelector('form'), submit)
}

export const field = (label, name, value = '', extra = 'required') =>
  '<label>' + label + '<input name="' + name + '" value="' + esc(value) + '" ' + extra + '></label>'
// One line of a box: what it is on the left, the value on the right.
export const fact = (label, value) =>
  '<div class="txRow"><dt>' + label + '</dt><dd>' + value + '</dd></div>'
export const copyButton = (label, value) =>
  '<button type="button" data-act="copyText" title="' +
  t('Copy') +
  '" aria-label="' +
  t('Copy {what}', { what: label }) +
  '" value="' +
  esc(value) +
  '">' +
  icon('copy') +
  '</button>'
export async function copyText(button) {
  try {
    await navigator.clipboard.writeText(button.value)
  } catch {
    throw Error(t('Copying is not possible here. Select the text and copy it by hand.'))
  }
  button.innerHTML = icon('check')
  setTimeout(() => (button.innerHTML = icon('copy')), 3000)
  notice(t('Copied'))
}
// Hands a file to the browser, which still reads it for a while after the click.
export function download(name, content, type) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([content], { type }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
// An IBAN in groups of four.
export const grouped = (iban) => esc(iban.replace(/.{4}(?=.)/g, '$& '))
// The number of an own account. Some forms do not take the gaps, so it is copied without them.
export const ownNumber = (iban) =>
  '<span class="txNumber"><b>' + grouped(iban) + '</b>' + copyButton('IBAN', iban) + '</span>'
// A box with one action and what it leads to.
export const boxAction = (button, effect) =>
  '<div class="txBox"><div class="txAction">' + button + '<small>' + effect + '</small></div></div>'
// The header of a window whose name can be changed: tapping it turns it into a field. Empty it
// stands for the automatic name. The pencil comes first and is placed at the end by the styles,
// otherwise Chrome may break the line before it.
export const nameHeader = ({ badge, name, note, end = '', label, value, automatic }) =>
  '<div class="txSummary nameHead">' +
  badge +
  '<div><strong><button type="button" data-act="rename" title="' +
  t('Change name') +
  '"><span>' +
  icon('pencil') +
  esc(name) +
  '</span></button></strong><small aria-live="polite">' +
  note +
  '</small></div>' +
  end +
  '<input name="title" aria-label="' +
  label +
  '" autocomplete="off" maxlength="200" value="' +
  esc(value) +
  '" placeholder="' +
  esc(automatic) +
  '" hidden></div>'
// Returns what shows the field, for a window that opens with a name already typed.
export function offerRenaming(form) {
  const button = form.querySelector('[data-act=rename]')
  const { title } = form.elements
  const show = () => {
    button.hidden = true
    title.hidden = false
  }
  button.onclick = () => {
    show()
    title.value = button.textContent
    title.focus()
    title.select()
    offerSaving(title)
  }
  return show
}
// Saving is offered with the first change. The button takes the lower edge of the window, so the
// line in use moves above it.
export function offerSaving(used) {
  const button = saveButton(dialog.querySelector('form'))
  if (!button.hidden) return
  button.hidden = false
  used?.closest('.txRow, .txToggle, .contractPayment')?.scrollIntoView({ block: 'nearest' })
}
// For lists whose entries are answered by buttons of their own. The next entry takes the place of the
// one that is done, so a double click must not answer that one as well. The focus goes on to it.
let readyAt = 0
export async function answer(act, work) {
  if (performance.now() < readyAt) return
  readyAt = Infinity
  const kind = act.slice(0, act.indexOf('-') + 1)
  const buttons = () => [...document.querySelectorAll('main [data-act^="' + kind + '"]')]
  const place = buttons().findIndex((button) => button.dataset.act === act)
  try {
    await work()
  } finally {
    readyAt = performance.now() + 500
  }
  const left = buttons()
  const next = left[place] || left.at(-1)
  next?.focus({ preventScroll: true })
}
export const options = (list) => Object.fromEntries(list.map((a) => [a.id, a.name]))
// The link at the top of a window that leads back to the one it was opened from.
export const backLink = (act, title) => btn(act, icon('back') + title, 'link settingsBack')
export const backToSettings = () => backLink('settings', t('Settings'))
// A line with its switch at the right edge. "described" names the element that explains it.
export const toggle = (name, on, text, described) =>
  '<label class="check txToggle">' +
  text +
  '<input type="checkbox" name="' +
  name +
  '" ' +
  (on ? 'checked' : '') +
  (described ? ' aria-describedby="' + described + '"' : '') +
  '></label>'
