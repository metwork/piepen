// The password rule, shared so the browser can explain it before the server rejects it.
import { listed, t } from './language.mjs'

export const passwordLength = { min: 16, max: 200 }
export const passwordHint = () =>
  t('At least {n} characters with letters, numbers and symbols.', { n: passwordLength.min })

// Returns what is missing, or an empty string when the password is fine.
// Length counts characters as people see them, so "ä" or an emoji counts once.
export function passwordProblem(password) {
  if (typeof password !== 'string') return t('Please enter a password.')
  const length = [...password].length
  if (length > passwordLength.max)
    return t('The password can be at most {n} characters long.', { n: passwordLength.max })
  const missing = []
  if (length < passwordLength.min)
    missing.push(t('at least {n} characters', { n: passwordLength.min }))
  if (!/\p{L}/u.test(password)) missing.push(t('letters'))
  if (!/\p{N}/u.test(password)) missing.push(t('numbers'))
  // Spaces are allowed but do not count as symbols.
  if (!/[^\p{L}\p{N}\s]/u.test(password)) missing.push(t('symbols'))
  return missing.length ? t('The password needs {parts}.', { parts: listed(missing) }) : ''
}
