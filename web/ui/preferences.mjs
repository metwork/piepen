import { app } from './state.mjs'

// Display preferences belong to this device and are never synchronized.
const systemDark = matchMedia('(prefers-color-scheme: dark)')

function applyTheme() {
  const dark = app.theme === 'dark' || (app.theme === 'auto' && systemDark.matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
}

export function setTheme(theme) {
  app.theme = theme
  localStorage.setItem('piepen-theme', theme)
  applyTheme()
}

export function toggleAmounts() {
  app.hidden = !app.hidden
  localStorage.setItem('piepen-hidden', app.hidden ? '1' : '')
}

systemDark.addEventListener('change', applyTheme)
applyTheme()
