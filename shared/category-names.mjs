// Categories that the calculations treat specially. The names are stored in user data,
// so renaming one here needs a migration.
export const special = Object.freeze({
  transfer: 'Umbuchung',
  salary: 'Gehalt',
  refunds: 'Erstattungen',
  income: 'Einnahmen',
  savings: 'Sparen',
  cash: 'Bargeld',
  other: 'Sonstiges',
})
