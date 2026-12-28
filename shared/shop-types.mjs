// Finds out what kind of shop a name belongs to by words such as "Bäckerei" or "Boulangerie".
import { latin } from './letters.mjs'
import { shopWords, spokenIn } from './shop-words.mjs'

// Folds the spellings of banks, such as "Baeckerei". Only for the category, because the identifiers
// of merchants and contracts must stay the same.
const fold = (word) => latin(word.toLowerCase()).replace(/([aou])e/g, '$1')
const wordsOf = (text) => text.match(/\p{L}+/gu) || []
// Some languages join words, as in "Stadsbakkerij". They count by their ending.
const joining = new Set(['nl', 'da', 'no', 'sv', 'fi', 'et', 'hu', 'el'])
// Typos are only accepted in German words. With all languages too many words are alike.
const typeIndex = new Map(),
  endings = new Map(),
  similarTypes = new Map()
let longest = 1
for (const [language, categories] of Object.entries(shopWords)) {
  const places = spokenIn[language].split(' ')
  for (const [cat, list] of Object.entries(categories)) {
    for (const item of list.split(', ')) {
      const local = item.endsWith('?')
      const term = item.replace('?', '')
      const parts = wordsOf(term)
      const word = parts.map(fold).join('')
      longest = Math.max(longest, parts.length)
      const known = typeIndex.get(word) || { local: [] }
      typeIndex.set(word, known)
      if (local) {
        known.local.push({ cat, term, places })
        continue
      }
      const entry = (known.everywhere ??= { cat, term, word })
      if (joining.has(language) && word.length >= 6) endings.set(word, entry)
      if (language !== 'de' || word.length < 7) continue
      for (const size of [word.length - 1, word.length, word.length + 1]) {
        if (!similarTypes.has(size)) similarTypes.set(size, [])
        similarTypes.get(size).push(entry)
      }
    }
  }
}
function byEnding(word) {
  for (let i = 1; i <= word.length - 6; i++) {
    const entry = endings.get(word.slice(i))
    if (entry) return entry
  }
}
// Candidates already differ in length by at most one. Accept one typo or adjacent swap.
function oneTypo(a, b) {
  if (a.length > b.length) return oneTypo(b, a)
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (a.length < b.length) return a.slice(i) === b.slice(i + 1)
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  )
}
// The kinds of shops that a text can mean, up to the first one that is certain. Those before it
// have "places", because their words only count in some countries.
export function shopTypes(text) {
  const parts = wordsOf(text)
  const folded = parts.map(fold)
  const found = []
  let guess = null,
    ambiguous = false
  for (let i = 0; i < parts.length; i++) {
    const word = folded[i]
    if (word.length < 3 || word.length > 40) continue
    if (/^(str|strasse|straße|weg|platz)$/i.test(parts[i + 1])) continue
    // Several words can be written as one and the other way round.
    for (let j = Math.min(parts.length, i + longest); j > i; j--) {
      const known = typeIndex.get(folded.slice(i, j).join(''))
      if (!known) continue
      const match = parts.slice(i, j).join(' ')
      found.push(...known.local.map((entry) => ({ ...entry, match, exact: true })))
      if (!known.everywhere) continue
      const { cat, term } = known.everywhere
      return [...found, { cat, match, term, exact: true }]
    }
    // Common German compounds can have a local or regional prefix.
    const base = word.replace(
      /^(?:stadt|dorf|land|hof|bio|familien|meister|gross|klein|fein|markt|schloss|privat)(?=.{7})/,
      '',
    )
    const exact = typeIndex.get(base)?.everywhere || byEnding(word)
    if (exact) return [...found, { cat: exact.cat, match: parts[i], term: exact.term, exact: true }]
    if (word.length < 7) continue
    for (const entry of similarTypes.get(word.length) || []) {
      if (!oneTypo(word, entry.word)) continue
      if (guess && guess.cat !== entry.cat) ambiguous = true
      guess ??= { cat: entry.cat, match: parts[i], term: entry.term }
    }
  }
  return guess && !ambiguous ? [...found, guess] : found
}
