export const byKind = { '@daily': 'Tägliche Konten', '@saving': 'Sparkonten' }
export const kindKey = (a) => (a.kind === 'Sparkonto' ? '@saving' : '@daily')

export function accountGroups(accounts) {
  return Object.entries(byKind)
    .map(([id, title]) => ({ title, list: accounts.filter((a) => kindKey(a) === id) }))
    .filter((g) => g.list.length)
}
