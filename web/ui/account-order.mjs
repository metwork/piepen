export const byKind = { '@daily': 'Tägliche Konten', '@saving': 'Sparkonten' }
export const kindKey = (a) => (a.kind === 'Sparkonto' ? '@saving' : '@daily')

export function accountGroups(accounts) {
  return Object.entries(byKind)
    .map(([id, title]) => ({ title, list: accounts.filter((a) => kindKey(a) === id) }))
    .filter((g) => g.list.length)
}

export function placeAccount(accounts, id, kind, position) {
  const a = accounts.find((a) => a.id === id)
  if (!a || !['Girokonto', 'Sparkonto'].includes(kind)) return accounts
  const moved = { ...a, kind }
  const rest = accounts.filter((item) => item !== a)
  return Object.keys(byKind).flatMap((key) => {
    const list = rest.filter((item) => kindKey(item) === key)
    if (key === kindKey(moved)) list.splice(position ?? list.length, 0, moved)
    return list
  })
}
