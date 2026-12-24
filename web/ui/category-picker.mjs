import { special } from '../../shared/engine.mjs'
import { labelNames, parentOf } from '../../shared/engine.mjs'
import { labelText, paint } from './categories.mjs'
import { closeOnBackdrop, esc, icon } from './dom.mjs'
import { app } from './state.mjs'

const dot = (name) => '<i class="catdot" style="background:' + paint(name) + '"></i>'
const byName = (a, b) => a.localeCompare(b, 'de')

// A plain field only names the category in effect, also the automatic one.
function fieldContent(value, { empty, auto, plain }) {
  const shown = value || (plain ? auto : '')
  const parent = !plain && value && parentOf(app.data, value)
  return (
    (shown ? dot(shown) : '') +
    '<span>' +
    esc(shown ? labelText(shown) : empty) +
    (parent ? '<small>' + esc(labelText(parent)) + '</small>' : '') +
    '</span>'
  )
}

// A form field that opens the category picker. The hidden input carries the value and
// dispatches "change" like a select. "empty" names the choice without a category. "auto"
// is the category that applies without a choice; the picker highlights it in the list.
// "plain" is for a row that explains the choice itself.
export function categoryField(
  id,
  value,
  empty,
  { transfer = false, filter = false, auto = '', plain = false } = {},
) {
  return (
    '<span class="pick catPick"><input type="hidden" id="' +
    id +
    '" name="' +
    id +
    '" value="' +
    esc(value) +
    '"><button type="button" data-act="pickCategory" aria-haspopup="dialog" data-for="' +
    id +
    '" data-empty="' +
    esc(empty) +
    '"' +
    (transfer ? ' data-transfer' : '') +
    (filter ? ' data-filter' : '') +
    (auto ? ' data-auto="' + esc(auto) + '"' : '') +
    (plain ? ' data-plain="true"' : '') +
    '>' +
    fieldContent(value, { empty, auto, plain }) +
    '</button>' +
    icon('down') +
    '</span>'
  )
}

function drawField(input) {
  const button = input.nextElementSibling
  button.innerHTML = fieldContent(input.value, button.dataset)
}
export const automaticText = (auto) => (auto ? labelText(auto) + ' (automatisch)' : 'Automatisch')
// Names the category that applies without a choice, in the field and in its picker.
export function setAutomatic(id, auto) {
  const input = document.getElementById(id)
  Object.assign(input.nextElementSibling.dataset, { auto, empty: automaticText(auto) })
  drawField(input)
}

let picker
function createPicker() {
  picker = document.createElement('dialog')
  picker.className = 'catPicker'
  picker.setAttribute('aria-label', 'Kategorie auswählen')
  document.body.append(picker)
  closeOnBackdrop(picker)
}

export function pickCategory(button) {
  const { for: id, empty } = button.dataset
  const isFilter = 'filter' in button.dataset
  const current = document.getElementById(id).value
  const auto = button.dataset.auto || ''
  // The category in effect: the choice, or else the automatic one.
  const chosen = current || auto
  const names = labelNames(app.data).filter(
    (n) => n !== special.transfer || 'transfer' in button.dataset,
  )
  const choice = (name, text, extra = '') =>
    '<button type="button" data-cat="' +
    esc(name) +
    '"' +
    (name === chosen ? ' aria-current="true"' : '') +
    '>' +
    (name ? dot(name) : '') +
    '<span>' +
    esc(text) +
    (extra ? '<small>' + esc(extra) + '</small>' : '') +
    '</span>' +
    (name && name === auto && !current ? '<em>automatisch</em>' : '') +
    '</button>'

  function grouped() {
    const mains = names.filter((n) => !parentOf(app.data, n)).sort(byName)
    // With an automatic category in effect, the list shows it. The choice to return to it
    // only appears after a manual choice.
    return (
      (auto && !current ? '' : choice('', empty)) +
      mains
        .map((main) => {
          const children = names.filter((n) => parentOf(app.data, n) === main).sort(byName)
          if (!children.length) return choice(main, labelText(main))
          const open = main === chosen || children.includes(chosen)
          return (
            '<details name="categories"' +
            (open ? ' open' : '') +
            '><summary>' +
            dot(main) +
            '<span>' +
            esc(labelText(main)) +
            '</span>' +
            icon('down') +
            '</summary>' +
            choice(main, isFilter ? 'Alle in ' + main : main + ' allgemein') +
            children.map((n) => choice(n, labelText(n))).join('') +
            '</details>'
          )
        })
        .join('')
    )
  }
  function matching(term) {
    const path = (n) => [parentOf(app.data, n), n].join(' ').toLowerCase()
    const starts = (n) => Number(n.toLowerCase().startsWith(term))
    return (
      names
        .filter((n) => path(n).includes(term))
        .sort((a, b) => starts(b) - starts(a) || byName(a, b))
        .map((n) => choice(n, labelText(n), parentOf(app.data, n)))
        .join('') || '<p>Keine passende Kategorie.</p>'
    )
  }

  if (!picker) createPicker()
  picker.innerHTML =
    '<div class="catSearch"><input type="search" placeholder="Kategorie suchen …" aria-label="Kategorie suchen">' +
    '<button type="button" class="link" data-close autofocus>Abbrechen</button></div><div class="catList"></div>'
  const search = picker.querySelector('input')
  const list = picker.querySelector('.catList')
  const show = () => {
    const term = search.value.trim().toLowerCase()
    list.innerHTML = term ? matching(term) : grouped()
    list.scrollTop = 0
  }
  search.oninput = show
  search.onkeydown = (e) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (search.value.trim()) list.querySelector('[data-cat]')?.click()
  }
  picker.onclick = (e) => {
    const target = e.target.closest('button')
    if (!target) return
    picker.close()
    if (!('cat' in target.dataset)) return
    // A background refresh may have replaced the field in the meantime.
    const input = document.getElementById(id)
    if (!input || input.value === target.dataset.cat) return
    input.value = target.dataset.cat
    drawField(input)
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }
  show()
  picker.showModal()
  ;(list.querySelector('[aria-current]') || list.querySelector('details[open]'))?.scrollIntoView({
    block: 'center',
  })
  // On touch devices, focusing the search would cover the list with the keyboard.
  if (matchMedia('(pointer: fine)').matches) search.focus()
}
