// Boxes and lines of the settings. On the left a line says what it is about and what it does, on
// the right what is set.
import { btn, icon, pick } from './dom.mjs'

const words = ({ symbol, badge, title, hint }) =>
  (badge || (symbol ? icon(symbol) : '')) +
  '<span>' +
  title +
  (hint ? '<small>' + hint + '</small>' : '') +
  '</span>'

export const group = (title, ...lines) =>
  '<div class="prefGroup"><h3>' + title + '</h3><div>' + lines.join('') + '</div></div>'
// Leads to a page of its own.
export const pageLine = (act, text, value = '', look = 'prefValue') =>
  btn(act, words(text) + '<b class="' + look + '">' + value + '</b>' + icon('next'), 'prefRow')
export const choiceLine = (id, text, items, value) =>
  '<label class="prefRow">' + words(text) + pick(id, items, value) + '</label>'
export const switchLine = (id, text, on) =>
  '<label class="prefRow txToggle">' +
  words(text) +
  '<input type="checkbox" id="' +
  id +
  '"' +
  (on ? ' checked' : '') +
  '></label>'
export const factLine = (text, value = '') =>
  '<div class="prefRow">' + words(text) + value + '</div>'
// A part of a page with a text and a button.
export const part = (title, text, button = '') =>
  '<div class="prefPart"><h3>' + title + '</h3><p>' + text + '</p>' + button + '</div>'
