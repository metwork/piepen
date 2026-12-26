// The two groups in which accounts are shown and offered.
import { t } from '../../shared/language.mjs'

export const byKind = () => ({ '@daily': t('Everyday accounts'), '@saving': t('Savings accounts') })
export const kindKey = (a) => (a.kind === 'Sparkonto' ? '@saving' : '@daily')

export function accountGroups(accounts) {
  return Object.entries(byKind())
    .map(([id, title]) => ({ title, list: accounts.filter((a) => kindKey(a) === id) }))
    .filter((g) => g.list.length)
}
// All accounts for a choice. Closed ones stand at the end and say so.
export function accountChoices(accounts) {
  const names = (closed, note) =>
    accounts.filter((a) => !!a.closed === closed).map((a) => [a.id, a.name + note])
  return Object.fromEntries([...names(false, ''), ...names(true, ' ' + t('(closed)'))])
}
