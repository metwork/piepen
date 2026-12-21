import { shopBadge } from './categories.mjs'
import { app } from './state.mjs'

// Banks with a compact symbol in web/logos.mjs. Others show the logo from Enable Banking.
const symbols = [
  [/sparkasse/i, 'Sparkasse'],
  [/^commerzbank/i, 'Commerzbank'],
  [/^deutsche bank/i, 'Deutsche Bank'],
  [/^n26\b/i, 'N26'],
  [/^revolut\b/i, 'Revolut'],
  [/^bunq\b/i, 'bunq'],
  [/^wise\b/i, 'Wise'],
  [/^paypal\b/i, 'PayPal'],
  [/^american express\b/i, 'American Express'],
  [/^hsbc\b/i, 'HSBC'],
  [/^barclays\b/i, 'Barclays'],
]
export const bankSymbol = (name) => symbols.find(([pattern]) => pattern.test(name))?.[1]

export function bankBadge(link) {
  const symbol = bankSymbol(link.name)
  if (!symbol && link.logo)
    return (
      '<span class="logo bankLogo" aria-hidden="true"><img src="/bank-logo/' +
      encodeURIComponent(link.id) +
      '" alt=""></span>'
    )
  return shopBadge(link.name, symbol)
}
// Accounts without a bank connection keep the general account icon.
export function accountBadge(id) {
  const link = app.links.find((l) => l.accounts?.some((a) => a.id === id))
  return link ? bankBadge(link) : ''
}
