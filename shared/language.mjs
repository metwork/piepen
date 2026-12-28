// The texts of the app are written in English in the code. Every other language has a file with its
// translations in languages/, and t() looks a text up when it is shown. The language can change
// while the app is open, so a translated text must not be kept in a constant.

// Each language under its own name.
export const languages = { en: 'English', de: 'Deutsch' }
const files = { de: () => import('./languages/de.mjs') }
// How dates, amounts and lists are written. English puts the day before the month, as in Europe.
const locales = { en: 'en-GB', de: 'de-DE' }

const load = async (id) => (files[id] ? (await files[id]()).default : {})
// "{name}" in a text stands for a value. What follows "|" tells two meanings of the same English
// text apart and is never shown.
function translate(texts, text, values) {
  const found = Object.hasOwn(texts, text) ? texts[text] : text.replace(/\|.*$/, '')
  return values ? found.replace(/\{(\w+)\}/g, (_, name) => values[name]) : found
}
// For the server, which speaks the language of the installation only now and then.
export async function translator(id) {
  const texts = await load(id)
  return (text, values) => translate(texts, text, values)
}

let texts = {}
export let language = 'en'
export let locale = locales.en
export async function setLanguage(id) {
  if (!Object.hasOwn(languages, id)) id = 'en'
  texts = await load(id)
  language = id
  locale = locales[id]
}
export const t = (text, values) => translate(texts, text, values)

// "." or ",", as in "1.50" and "1,50".
export const decimalSign = () => (1.5).toLocaleString(locale)[1]

// "1,234" or "1.234", for a count.
export const number = (n) => n.toLocaleString(locale)
// "1 account" or "3 accounts". Both texts hold "{n}".
export const plural = (n, one, many, values) => t(n === 1 ? one : many, { n: number(n), ...values })
// "1st" or "1.", for a day of the month. Which ending follows is a matter of the English text.
const endings = new Intl.PluralRules('en', { type: 'ordinal' })
export const ordinal = (n) =>
  t({ one: '{n}st', two: '{n}nd', few: '{n}rd', other: '{n}th' }[endings.select(n)], { n })
// "A, B and C"
export const listed = (parts) => new Intl.ListFormat(locale).format(parts)
export const byName = (a, b) => a.localeCompare(b, locale)
// "Switzerland" for the code CH.
export const countryName = (code) => new Intl.DisplayNames(locale, { type: 'region' }).of(code)
