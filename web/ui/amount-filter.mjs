// The filter of the bookings by amount: the field that names it and the window to set it.
import { cents } from '../../shared/engine.mjs'
import { t } from '../../shared/language.mjs'
import { dialog, fmt, icon, modal, money, plainMoney, radio, segments } from './dom.mjs'
import { render } from './screens.mjs'
import { app } from './state.mjs'

const directions = () => ({ '': t('All'), out: t('Spending'), in: t('Income') })
const kinds = () => ({
  '': t('All amounts'),
  exact: t('Exactly'),
  between: t('Between'),
  above: t('More than'),
  below: t('Less than'),
})

// What the filter lets through, for example "More than €50.00" and in small "Spending".
function filterText({ direction, kind, from, to }) {
  const limits = {
    exact: () => fmt(from),
    between: () => fmt(from) + ' – ' + fmt(to),
    above: () => t('More than {amount}', { amount: fmt(from) }),
    below: () => t('Less than {amount}', { amount: fmt(from) }),
  }[kind]?.()
  const sign = direction && directions()[direction]
  return limits ? limits + (sign && ' <small>' + sign + '</small>') : sign
}
export const amountField = () =>
  '<span class="pick"><button type="button" data-act="amountFilter" aria-haspopup="dialog"><span>' +
  (app.amountFilter ? filterText(app.amountFilter) : t('All amounts')) +
  '</span></button>' +
  icon('down') +
  '</span>'

// Two amounts share a line, so whole euros stand there without cents.
const shortMoney = (n) => (n % 100 ? plainMoney(n) : n / 100)
const amountInput = (name, value) =>
  '<input name="' +
  name +
  '" value="' +
  (value === undefined ? '' : shortMoney(value)) +
  '" placeholder="' +
  money(0) +
  '" inputmode="decimal" autocomplete="off" required' +
  (app.hidden ? ' class="veiled"' : '') +
  '>'

// The filter as the window describes it, or null if it lets everything through.
function chosenFilter({ direction, kind, from, to }) {
  if (!direction && !kind) return null
  // Fields that are not in use are missing here.
  const limits = [from, to]
    .filter((text) => text !== undefined)
    .map((text) => Math.abs(cents(text)))
  limits.sort((a, b) => a - b)
  return { direction, kind, from: limits[0], to: limits[1] }
}

export function amountDialog() {
  const { direction = '', kind = '', from, to } = app.amountFilter || {}
  const form = modal(
    t('Filter by amount'),
    segments('direction', t('Direction'), directions(), direction) +
      '<div class="txBox amountKinds" role="radiogroup" aria-label="' +
      t('Amount') +
      '">' +
      Object.entries(kinds())
        .map(
          ([value, label]) =>
            '<label class="check"><span>' +
            label +
            '</span>' +
            radio('kind', value, kind, 'tick') +
            '</label>',
        )
        .join('') +
      '</div><span class="amountFields">' +
      amountInput('from', from) +
      '<span>–</span>' +
      amountInput('to', to) +
      '</span>',
    (choices) => {
      app.amountFilter = chosenFilter(choices)
      app.rowLimit = 50
      dialog.close()
      render()
    },
    t('Filter|apply'),
  )
  const box = form.querySelector('.amountKinds')
  const fields = form.querySelector('.amountFields')
  const [first, second] = fields.querySelectorAll('input')
  // The fields stand in the chosen line and keep what was typed for another one.
  function choose() {
    const chosen = box.querySelector(':checked')
    const between = chosen.value === 'between'
    chosen.after(fields)
    first.disabled = !chosen.value
    second.disabled = !between
    first.ariaLabel = between ? t('Lowest amount') : t('Amount')
    second.ariaLabel = t('Highest amount')
  }
  // The next step is typing the amount. With the arrow keys somebody may still look for the line.
  let tapped = false
  box.onpointerdown = box.onkeydown = ({ type }) => {
    tapped = type === 'pointerdown'
  }
  box.onchange = ({ target }) => {
    if (target.name !== 'kind') return
    choose()
    if (tapped && !first.disabled) first.focus()
  }
  choose()
}
