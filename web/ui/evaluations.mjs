// What the pages of the evaluations share: the figures of the screen, buttons that open a list of
// bookings and the comparison with the usual amount.
import { insightBase } from '../../shared/engine.mjs'
import { t } from '../../shared/language.mjs'
import { btn, dialog } from './dom.mjs'
import { euros } from './figures.mjs'
import { app } from './state.mjs'
import { openSelection } from './transactions.mjs'

// Every render replaces app.active, so the shared data is read once per screen.
const bases = new WeakMap()
export function base() {
  if (!bases.has(app.active)) bases.set(app.active, insightBase(app.data, app.today, app.active))
  return bases.get(app.active)
}

// Buttons that open a list of bookings. The list is worked out again after every edit.
let lists = []
export function resetLists() {
  lists = []
}
export function listButton(title, note, find, content, style) {
  lists.push({ title, note, find, back: app.page })
  return btn('entries-' + (lists.length - 1), content, style)
}
export function openList(index) {
  if (!lists[index]) return
  dialog.close()
  openSelection(lists[index])
}

// Differences worth a word: at least 10 € and a tenth of the usual amount.
export const notable = ({ delta, usual }) => Math.abs(delta) >= Math.max(1000, usual * 0.1)
export function difference(g) {
  if (!notable(g)) return ''
  const amount = { amount: euros(Math.abs(g.delta)) }
  return g.delta > 0
    ? '<em class="more">' + t('{amount} more', amount) + '</em>'
    : '<em class="less">' + t('{amount} less', amount) + '</em>'
}
// One sentence on the spending of a period. A single period before it is no measure.
export function verdict({ total, periods }) {
  if (periods < 2) return ''
  const past = app.monthOffset
  const changed = notable(total) && { difference: difference(total) }
  const text = changed
    ? past
      ? t('{difference} than usual', changed)
      : t('{difference} than usual so far', changed)
    : past
      ? t('About as much as usual')
      : t('About as much as usual so far')
  return '<p class="verdict">' + text + '</p>'
}
export const usually = (amount) => t('Usually {amount}', { amount: euros(amount) })
export const unevenNote = () =>
  '<p>' +
  t('Some accounts go back less far than others. The usual value can therefore be too low.') +
  '</p>'
