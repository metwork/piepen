// The password rule, shared so the browser can explain it before the server rejects it.
export const passwordLength = { min: 16, max: 200 }
export const passwordHint =
  'Mindestens ' + passwordLength.min + ' Zeichen mit Buchstaben, Zahlen und Sonderzeichen.'

// Returns what is missing in German, or an empty string when the password is fine.
// Length counts characters as people see them, so "ä" or an emoji counts once.
export function passwordProblem(password) {
  if (typeof password !== 'string') return 'Bitte ein Passwort eingeben.'
  const length = [...password].length
  if (length > passwordLength.max)
    return 'Das Passwort darf höchstens ' + passwordLength.max + ' Zeichen lang sein.'
  const missing = []
  if (length < passwordLength.min) missing.push('mindestens ' + passwordLength.min + ' Zeichen')
  if (!/\p{L}/u.test(password)) missing.push('Buchstaben')
  if (!/\p{N}/u.test(password)) missing.push('Zahlen')
  // Spaces are allowed but do not count as special characters.
  if (!/[^\p{L}\p{N}\s]/u.test(password)) missing.push('Sonderzeichen')
  if (!missing.length) return ''
  const list =
    missing.length === 1 ? missing[0] : missing.slice(0, -1).join(', ') + ' und ' + missing.at(-1)
  return 'Das Passwort braucht ' + list + '.'
}
