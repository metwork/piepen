// The assignment in a booking. Only the hidden field is part of the form. Choosing in the
// separate window has the same effect as choosing in a select, including the preview before save.
import { t } from '../../shared/language.mjs'
import { createAssignment } from './booking-changes.mjs'
import { dueState, periods } from './contract-lines.mjs'
import { amountTag, closeOnBackdrop, dialog, esc, fmt, icon, nearDate } from './dom.mjs'
import { bookingBadge, shopTitle } from './shops.mjs'
import { app, contractIdOf } from './state.mjs'

export function assignmentField(r) {
  return (
    '<label class="txRow"><span id="assignmentLabel">' +
    t('Assignment') +
    '</span><span class="pick"><input type="hidden" name="assignment" id="assignment" value="' +
    esc(r.contractId || '') +
    '"><button type="button" class="txAssignment" aria-haspopup="dialog" aria-labelledby="assignmentLabel assignmentValue">' +
    '<span id="assignmentValue"></span></button>' +
    icon('down') +
    '</span></label>'
  )
}

export function wireAssignment(input, r, c) {
  const actions = [
    { id: '', title: t('Automatic'), symbol: 'spark', detail: c && !r.contractId && shopTitle(c) },
    { id: 'none', title: t('Don’t assign'), symbol: 'skip' },
  ]
  if (!c && !contractIdOf(r) && r.amount && !app.data.refunds?.has(r))
    actions.push({ id: createAssignment, title: t('Create new contract'), symbol: 'plus' })

  // Only running contracts on this account in the same direction. Keep an older choice available.
  const contracts = app.active
    .filter((x) => x.account === r.account && Math.sign(x.amount) === Math.sign(r.amount) && x.next)
    .map((x) => ({ id: x.id, title: shopTitle(x), contract: x }))
  if (input.value && input.value !== 'none' && !contracts.some((x) => x.id === input.value))
    actions.push({ id: input.value, title: t('Previous assignment'), symbol: 'contracts' })

  const button = input.nextElementSibling
  button.onclick = () => pickAssignment(input, actions, contracts)
  return () => {
    const choice =
      actions.find((x) => x.id === input.value) || contracts.find((x) => x.id === input.value)
    const { title, detail, contract } = choice
    const extra = contract ? fmt(contract.amount) + ' · ' + nearDate(contract.next) : detail
    button.firstElementChild.innerHTML =
      esc(title) + (extra ? '<small>' + esc(extra) + '</small>' : '')
    return contract
  }
}

function pickAssignment(input, actions, contracts) {
  const picker = document.createElement('dialog')
  picker.className = 'contractPicker'
  picker.setAttribute('aria-labelledby', 'contractPickerTitle')
  const row = ({ id, title, symbol, detail, contract }) => {
    const current = input.value === id
    const badge = contract ? bookingBadge(contract, title) : icon(symbol)
    const info = contract
      ? [periods()[contract.interval], dueState(contract, { format: nearDate })]
          .filter(Boolean)
          .join(' · ')
      : detail
    return (
      '<button type="button" data-assignment="' +
      esc(id) +
      '"' +
      (current ? ' aria-current="true"' : '') +
      '>' +
      '<span class="choiceBadge" aria-hidden="true">' +
      badge +
      '</span>' +
      '<span class="choiceTitle">' +
      esc(title) +
      '</span>' +
      (contract ? amountTag(contract.amount, fmt(contract.amount)) : current ? icon('check') : '') +
      (info ? '<small>' + esc(info) + '</small>' : '') +
      '</button>'
    )
  }
  picker.innerHTML =
    '<div class="flex"><h2 id="contractPickerTitle">' +
    t('Assign contract') +
    '</h2><button type="button" class="gear" autofocus aria-label="' +
    t('Close') +
    '">' +
    icon('close') +
    '</button></div>' +
    (contracts.length
      ? '<div class="contractSearch">' +
        icon('search') +
        '<input type="search" placeholder="' +
        t('Search contracts') +
        '" aria-label="' +
        t('Search contracts') +
        '"></div>'
      : '') +
    '<div class="contractChoices"><div class="assignmentActions">' +
    actions.map(row).join('') +
    '</div>' +
    (contracts.length
      ? '<h3>' +
        t('Existing contracts') +
        '</h3>' +
        contracts.map(row).join('') +
        '<p aria-live="polite" hidden>' +
        t('No matching contracts.') +
        '</p>'
      : '') +
    '</div>'

  const search = picker.querySelector('input')
  const list = picker.querySelector('.contractChoices')
  if (search) {
    const rows = [...list.querySelectorAll(':scope > button')]
    const empty = list.querySelector('p')
    search.oninput = () => {
      const term = search.value.trim().toLowerCase()
      // Keep the search in place as the list gets shorter.
      if (!term) picker.style.height = ''
      else if (!picker.style.height) picker.style.height = picker.offsetHeight + 'px'
      list.firstElementChild.hidden = !!term
      for (const row of rows) row.hidden = !row.textContent.toLowerCase().includes(term)
      empty.hidden = rows.some((row) => !row.hidden)
      list.scrollTop = 0
    }
    search.onkeydown = (e) => {
      if (e.key !== 'Enter' || e.isComposing) return
      // Selecting returns focus to the button. Enter must not open it again.
      e.preventDefault()
      if (search.value.trim()) rows.find((row) => !row.hidden)?.click()
    }
  }
  picker.onclick = (e) => {
    const button = e.target.closest('button')
    if (!button) return
    const id = button.dataset.assignment
    picker.close()
    if (id === undefined || id === input.value || !input.isConnected) return
    input.value = id
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }
  closeOnBackdrop(picker)
  picker.onclose = () => picker.remove()
  dialog.append(picker)
  picker.showModal()
  list.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  // Keep the keyboard out of the way on touch screens until the user taps the search.
  if (search && matchMedia('(pointer: fine)').matches) search.focus()
}
