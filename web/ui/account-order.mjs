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

export function balanceInfo(type) {
  switch (type) {
    case 'ITBD':
    case 'CLBD':
      return {
        label: 'Gebuchter Kontostand',
        hint:
          'Dieser Betrag umfasst die bereits gebuchten Umsätze' +
          (type === 'CLBD' ? ' zum Tagesabschluss' : '') +
          '. Piepen berücksichtigt Vormerkungen zusätzlich in der Saldenprognose.',
      }
    case 'ITAV':
    case 'CLAV':
      return {
        label: 'Verfügbarer Kontostand',
        hint:
          'Die Bank meldet den verfügbaren Betrag' +
          (type === 'CLAV' ? ' zum Tagesabschluss' : '') +
          '. Er kann einen Dispokredit enthalten. Piepen geht in der Saldenprognose davon aus, dass Vormerkungen bereits enthalten sind.',
      }
    case 'XPCD':
      return {
        label: 'Erwarteter Kontostand',
        hint: 'Die Bank meldet einen vorläufigen Saldo. Piepen geht in der Saldenprognose davon aus, dass Vormerkungen bereits enthalten sind.',
      }
    default:
      return { label: 'Kontostand', hint: 'Zu diesem Saldo liegt keine Angabe zur Saldoart vor.' }
  }
}
