// How the app looks on this device: language, colors and whether amounts are shown.
import { language, setLanguage } from '../../shared/language.mjs'
import { example } from './example.mjs'
import { app } from './state.mjs'

// The language applies to all devices. Each one remembers it for the screens before the sign-in,
// and without a server it is kept nowhere else.
export const rememberedLanguage = () => localStorage.getItem('piepen-language')
export async function useLanguage(id) {
  await setLanguage(id)
  localStorage.setItem('piepen-language', language)
  document.documentElement.lang = language
  // The accounts of the example have translated names.
  if (app.demo) app.data = example()
}

// The other display preferences belong to this device and are never synchronized.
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
