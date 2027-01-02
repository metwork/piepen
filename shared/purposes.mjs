// Finds out what a payment is for by words such as "Loyer" or "Salaris".
import { fold } from './letters.mjs'
import { fees, keptBack, offices, otherMeanings, purposeWords } from './purpose-words.mjs'
import { isCardPayment } from './purchases.mjs'
import { shopWords, spokenIn } from './shop-words.mjs'

// Statements leave out these words, so they are skipped.
const links = new Set(
  (
    'a af al am apo au aux av az d da de dei del della delle den der des di do du e el em en et for ' +
    'gia het i il im in ja kai l la las le les los na o och of og on ot pa par para per po por pour ' +
    's se si sta sti sto sur the til till to ton tou tis u un und uz v van vom von w y z za ze zu zum zur'
  ).split(' '),
)
// A number next to a word belongs to it, as in "LOYER2026". Next to a short one it is a reference,
// as in "7ZUS12", apart from the form "F24".
const word = /^(?:\d*(\p{L}{5,})\d*|(\p{L}+)|(\p{L}\d\d))$/u
// Bookings repeat the same words, so each is only folded once.
const foldedWords = new Map()
function foldedWord(part) {
  let folded = foldedWords.get(part)
  if (folded === undefined) {
    const [, ...found] = word.exec(part) || []
    folded = fold(found.find(Boolean) || '')
    if (links.has(folded)) folded = ''
    foldedWords.set(part, folded)
  }
  return folded
}
function wordsOf(text) {
  const words = []
  for (const { 0: part, index } of text.matchAll(/[\p{L}\d]+/gu)) {
    const folded = foldedWord(part)
    if (folded) words.push({ folded, start: index, end: index + part.length })
  }
  return words
}

// All phrases by their first word, and the words that also count at the end of a longer one.
const phrases = new Map()
const endings = []
function add(kind, item, countries) {
  const [, atEnd, term, mark, codes] = /^(-?)([^?]+)(\??)(.*)$/.exec(item)
  const meaning = { kind, term, common: !!mark && !codes }
  if (codes) meaning.places = codes.split(' ')
  else if (mark && countries) meaning.places = countries
  const words = wordsOf(term).map((x) => x.folded)
  const [first] = words
  if (!phrases.has(first)) phrases.set(first, [])
  const list = phrases.get(first)
  const known = list.find((x) => x.words.join(' ') === words.join(' '))
  if (known) known.meanings.push(meaning)
  else list.push({ words, meanings: [meaning] })
  if (atEnd) endings.push({ ending: first, meanings: [meaning] })
}
for (const [language, kinds] of Object.entries(purposeWords)) {
  // English is written in every country.
  const countries = language === 'en' ? undefined : spokenIn[language].split(' ')
  for (const [kind, list] of Object.entries(kinds))
    for (const item of list.split(', ')) add(kind, item, countries)
}
for (const item of offices.split(', ')) add('offices', item)
for (const item of keptBack.split(', ')) add('keptBack', item)
for (const item of otherMeanings.split(', ')) add('', item)
// "Alquiler de Coches" is a kind of shop, not a rent.
for (const kinds of Object.values(shopWords))
  for (const item of Object.values(kinds).join(', ').split(', '))
    if (item.includes(' ')) add('', item)
for (const list of phrases.values()) list.sort((a, b) => b.words.length - a.words.length)
const byEnding = (folded) =>
  endings.find(({ ending }) => folded.length > ending.length + 1 && folded.endsWith(ending))

function find(text) {
  const words = wordsOf(text)
  const found = []
  for (let i = 0; i < words.length;) {
    const { folded, start } = words[i]
    const known = phrases
      .get(folded)
      ?.find((x) => x.words.every((other, n) => other === words[i + n]?.folded))
    const last = i + (known?.words.length || 1) - 1
    const match = text.slice(start, words[last].end)
    const meanings = (known || byEnding(folded))?.meanings || []
    found.push(...meanings.filter((x) => x.kind).map((x) => ({ ...x, match })))
    // "Échéance Prêt Immobilier" has two phrases in it, but "Pago Seguro" is no insurance and
    // "Caisse d'Allocations Familiales" pays more than child benefits.
    i = meanings.some((x) => !x.kind || x.kind === 'offices') ? last + 1 : i + 1
  }
  return found
}
// "Frais ..." and "... fee". A shop can end with such a word too, and "... fee 0.00" only says what
// another payment cost.
const feeWords = new Set(fees.split(', ').map(fold))
function ownFee(r, text) {
  const words = wordsOf(text)
  const atEnd = !isCardPayment(r) && !/\W\d+[.,]\d\d\W*$/.test(text)
  const fee = [words[0], atEnd && words.at(-1)].find((x) => feeWords.has(x?.folded))
  return fee ? [{ kind: 'Bankgebühren', match: text.slice(fee.start, fee.end) }] : []
}

// Without anybody on the other side, the bank repeats the purpose.
const unnamed = (r) => r.name === r.note
const byBank = ({ kind }) => kind === 'Bargeld' || kind === 'Bankgebühren'
const inName = (text) => find(text).filter((x) => !x.common)

// What the words of a purpose say. Each "kind" is a category, "offices" or "keptBack". With "places"
// it only counts there. The purpose of a card payment is the name of a shop, apart from what the
// bank does.
export function wordsInPurpose(r) {
  const note = (r.note || '').normalize('NFC')
  const found = find(note)
  if (!found.length && unnamed(r)) return ownFee(r, note)
  return isCardPayment(r) ? found.filter((x) => !x.common && byBank(x)) : found
}
// The same for the name of whoever is on the other side.
export function wordsInName(r) {
  const shop = isCardPayment(r) ? inName((r.note || '').normalize('NFC')) : []
  return [...(unnamed(r) ? [] : inName(r.name.normalize('NFC'))), ...shop.filter((x) => !byBank(x))]
}
