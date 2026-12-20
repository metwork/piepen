import { app } from './state.mjs'

// Display preferences belong to this device and are never synchronized.
const systemDark = matchMedia('(prefers-color-scheme: dark)')

function applyTheme() {
  const dark = app.theme === 'dark' || (app.theme === 'auto' && systemDark.matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  // Colors the status bar of the installed app like the header.
  document.querySelector('meta[name=theme-color]').content = dark ? '#1c1e20' : '#0d3534'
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
