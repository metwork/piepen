// Writes the words of all European languages with the letters a to z, so that different spellings of
// a name can be compared.
const letters = new Map(
  [
    'ß ss æ ae œ oe ø o ł l đ d ð d þ th ı i ħ h',
    'α a β v γ g δ d ε e ζ z η i θ th ι i κ k λ l μ m ν n ξ x ο o π p ρ r σ s ς s τ t υ y φ f χ ch ψ ps ω o',
    'а a б b в v г g д d е e ж zh з z и i к k л l м m н n о o п p р r с s т t у u ф f х h ц ts ч ch ш sh щ sht ъ a ь y ю yu я ya',
  ].flatMap((line) =>
    [...line.matchAll(/(\S) (\S+)/g)].map(([, letter, latin]) => [letter, latin]),
  ),
)
// Expects lower case. Marks go as well, so "ü" becomes "u".
export function latin(text) {
  if (/^[\0-\x7f]*$/.test(text)) return text
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ου/g, 'ou')
    .replace(/[^\0-\x7f]/g, (letter) => letters.get(letter) ?? letter)
}
// The word as banks spell it, so "Bäckerei" is the same as "Baeckerei". Only for the category, because
// the identifiers of merchants and contracts must stay the same.
export const fold = (word) => latin(word.toLowerCase()).replace(/([aou])e/g, '$1')
