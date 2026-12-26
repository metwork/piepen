// The addresses and titles of all pages.
import { t } from '../../shared/language.mjs'

// Page identifiers appear in the address. The values are the titles shown in the app.
export const pages = () => ({
  overview: t('Overview'),
  transactions: t('Transactions'),
  contracts: t('Contracts'),
  accounts: t('Accounts'),
  calendar: t('Calendar'),
  review: t('Review'),
  analysis: t('Insights'),
  statistics: t('Monthly statement'),
  spending: t('Spending'),
  budgets: t('Budgets'),
  forecast: t('Forecast'),
  reserve: t('Emergency fund'),
  savings: t('Savings rate'),
  fixed: t('Fixed costs'),
  unusual: t('Unusual activity'),
  year: t('Year in review'),
})
// Addresses from older versions used the German titles.
const formerPages = {
  übersicht: 'overview',
  uebersicht: 'overview',
  buchungen: 'transactions',
  verträge: 'contracts',
  vertraege: 'contracts',
  konten: 'accounts',
  kalender: 'calendar',
  prüfen: 'review',
  pruefen: 'review',
  analysen: 'analysis',
  monatsbilanz: 'statistics',
  statistik: 'statistics',
  ausgaben: 'spending',
  prognose: 'forecast',
  notgroschen: 'reserve',
  sparquote: 'savings',
  fixkosten: 'fixed',
  auffälligkeiten: 'unusual',
  jahresrückblick: 'year',
}
export function currentPage() {
  const hash = decodeURIComponent(location.hash.slice(1)).toLowerCase()
  if (Object.hasOwn(pages(), hash)) return hash
  const id = formerPages[hash]
  if (id) history.replaceState(null, '', '#' + id)
  return id || 'overview'
}
