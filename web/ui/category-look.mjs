// How a category looks: its color, its symbol and its name.
import { categoryName } from '../../shared/category-names.mjs'
import { parentOf } from '../../shared/engine.mjs'
import { app } from './state.mjs'

// Each main category has its own color. The values are in web/styles/base.css, the dark ones in web/styles/settings.css.
const familyColors = {
  Wohnen: ['home', '#0b7f63'],
  'Essen & Trinken': ['food', '#e3a51e'],
  Freizeit: ['leisure', '#b8442c'],
  Mobilität: ['mobility', '#4a93e0'],
  Finanzen: ['finance', '#6d3aa0'],
  Sparen: ['savings', '#b946b9'],
  Einnahmen: ['income', '#5c9a2e'],
  Lifestyle: ['lifestyle', '#3346d3'],
  Versicherungen: ['insurance', '#0b5484'],
  Drogerie: ['drugstore', '#25b5a8'],
  Gesundheit: ['health', '#f15574'],
  Haustiere: ['pets', '#75691a'],
  Kinder: ['kids', '#ed97ca'],
}
// Older versions stored this green even if no color had been chosen.
const legacyColor = '#126354'

export function customColor(name) {
  const color = app.data.labels[name]?.color
  return /^#[a-f0-9]{6}$/i.test(color) && color.toLowerCase() !== legacyColor ? color : ''
}

export function familyColor(name, parent = parentOf(app.data, name)) {
  return familyColors[parent || name] || ['other', '#7d8a84']
}

export function paint(name) {
  return (
    customColor(name) ||
    customColor(parentOf(app.data, name)) ||
    'var(--cat-' + familyColor(name)[0] + ')'
  )
}

export function labelText(name) {
  const symbol = app.data.labels[name]?.symbol
  return (symbol ? symbol + ' ' : '') + categoryName(name)
}

export const swatch = (color) => '<i class="catdot" style="background:' + color + '"></i>'
export const dot = (name) => swatch(paint(name))
