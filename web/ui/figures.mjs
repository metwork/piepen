// Building blocks of the evaluation pages: whole amounts, bars, columns and folded parts.
import { day } from '../../shared/engine.mjs'
import { paint } from './categories.mjs'
import { date, esc, icon } from './dom.mjs'
import { app } from './state.mjs'

// Overviews show whole euros. The pages behind them have the cents.
export const euros = (n) =>
  app.hidden ? '••••\u00a0€' : (Math.round(n / 100) || 0).toLocaleString('de-DE') + '\u00a0€'
export const percent = (n) =>
  app.hidden ? '••\u00a0%' : (Math.round(100 * n) || 0).toLocaleString('de-DE') + '\u00a0%'
export const plural = (n, one, many) => n.toLocaleString('de-DE') + ' ' + (n === 1 ? one : many)
// A period is named after the month most of it falls in.
export const periodTitle = (start, opts = { month: 'long', year: 'numeric' }) =>
  date(day(start, 14), opts)
export const shortPeriod = (start) => periodTitle(start, { month: 'short' }).slice(0, 3)

const swatch = (color) => '<i class="catdot" style="background:' + color + '"></i>'
export const dot = (name) => swatch(paint(name))
// The color for everything that is summed up rather than named.
export const restColor = 'var(--off)'
export const restDot = swatch(restColor)

const width = (share) => (app.hidden ? 0 : Math.round(1000 * Math.max(0, Math.min(1, share))) / 10)
export const gauge = (share, state = '') =>
  '<span class="gauge ' + state + '"><i style="width:' + width(share) + '%"></i></span>'
// The amount of a category as a bar, with a mark at the usual amount.
export const usualBar = (name, share, usual) =>
  '<span class="usualBar"><i style="width:' +
  width(share) +
  '%;background:' +
  paint(name) +
  '"></i>' +
  (usual && !app.hidden ? '<b style="left:' + width(usual) + '%"></b>' : '') +
  '</span>'
// One total split into its parts, each [color, amount]. The list below it names them.
export const splitBar = (parts) =>
  app.hidden
    ? ''
    : '<span class="splitBar" aria-hidden="true">' +
      parts
        .map(([color, amount]) => '<i style="flex:' + amount + ';background:' + color + '"></i>')
        .join('') +
      '</span>'

// Attributes for a part that stays folded or unfolded across renders.
export const foldState = (id) => ' data-fold="' + esc(id) + '"' + (app.folds.has(id) ? ' open' : '')
// A part that stays folded until it is needed.
export const fold = (id, title, content, note = '') =>
  '<details class="fold"' +
  foldState(id) +
  '><summary><span>' +
  title +
  (note ? '<small>' + note + '</small>' : '') +
  '</span>' +
  icon('down') +
  '</summary>' +
  content +
  '</details>'
export function rememberFold({ target }) {
  if (!target.dataset?.fold) return
  if (target.open) app.folds.add(target.dataset.fold)
  else app.folds.delete(target.dataset.fold)
}

// A title between two buttons, each given as [action, label, disabled].
export function stepper(title, before, after) {
  const button = ([act, label, disabled], sign) =>
    '<button type="button" data-act="' +
    act +
    '" aria-label="' +
    label +
    '"' +
    (disabled ? ' disabled' : '') +
    '>' +
    sign +
    '</button>'
  return (
    '<div class="flex calendarNav">' +
    button(before, '‹') +
    '<b>' +
    title +
    '</b>' +
    button(after, '›') +
    '</div>'
  )
}
// Moves the evaluations of one period back and forth, as far as there are bookings.
export function periodStepper({ at, history }) {
  const { start } = at(app.monthOffset)
  return stepper(
    periodTitle(start),
    ['older', 'Vorheriger Zeitraum', start <= history.all],
    ['newer', 'Nächster Zeitraum', !app.monthOffset],
  )
}

// Named below a period whose beginning lies before the first booking.
export const incomplete = ({ history }) =>
  history.first.size
    ? 'Buchungen erst ab dem ' + date(history.all, { day: 'numeric', month: 'long' })
    : 'Noch keine Buchungen'

// Columns with a tap target each. The text below names the selected one. Columns far above
// the others are cut off at the edge, so that the others stay readable.
export function columns(items, format, selected = items.length - 1) {
  if (app.hidden) return '<p>Das Diagramm ist zusammen mit den Beträgen ausgeblendet.</p>'
  if (!items.length) return ''
  const sizes = items
    .map((m) => Math.abs(m.value))
    .filter(Boolean)
    .sort((a, b) => a - b)
  const typical = sizes[Math.floor(sizes.length / 2)]
  const cap = sizes.length > 3 && sizes.at(-1) > typical * 4 ? typical * 2.5 : Infinity
  const shown = items.map((m) => Math.max(-cap, Math.min(cap, m.value)))
  const [max, min] = [Math.max(0, ...shown), Math.min(0, ...shown)]
  const raw = (max - min) / 3 || 1
  const unit = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((n) => n * unit).find((n) => n >= raw)
  const [low, high] = [Math.floor(min / step) * step, Math.ceil(max / step) * step || step]
  const place = (v) => (100 * (v - low)) / (high - low)
  const grid = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => {
    const v = low + i * step
    return '<div style="bottom:' + place(v) + '%"><span>' + format(v) + '</span></div>'
  }).join('')
  const column = ({ value, label, detail }, i) => {
    const cut = Math.abs(value) > cap
    const end = !cut ? value : value > 0 ? high : low
    return (
      '<button type="button" data-act="column" aria-pressed="' +
      (i === selected) +
      '" aria-label="' +
      esc(detail) +
      '"><i class="' +
      (value < 0 ? 'below' : '') +
      (cut ? ' cut' : '') +
      '" style="bottom:' +
      place(Math.min(0, end)) +
      '%;height:' +
      (place(Math.abs(end)) - place(0)) +
      '%"></i><small>' +
      label +
      '</small></button>'
    )
  }
  return (
    '<div class="columns">' +
    grid +
    items.map(column).join('') +
    '</div><p class="columnDetail" aria-live="polite">' +
    esc(items[selected]?.detail || '') +
    '</p>' +
    (cap < Infinity
      ? '<p class="hint">Angeschnittene Balken reichen über die Skala hinaus.</p>'
      : '')
  )
}
export function selectColumn(button) {
  for (const b of button.parentElement.querySelectorAll('button'))
    b.ariaPressed = String(b === button)
  button.parentElement.nextElementSibling.textContent = button.ariaLabel
}
