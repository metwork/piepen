// The icon of a bank, for a connection or an account.
import { bankSlug } from '../bank-list.mjs'
import { bankFiles } from '../bank-files.mjs'
import { icon } from './dom.mjs'
import { app } from './state.mjs'

// Icons ship with Piepen in web/banks/. Other banks show a general bank symbol.
export function bankBadge(link) {
  const slug = bankSlug(link.name, link.country)
  if (!slug || !Object.hasOwn(bankFiles, slug))
    return '<span class="badge" aria-hidden="true">' + icon('bank') + '</span>'
  return (
    '<span class="logo imageLogo ' +
    bankFiles[slug] +
    '" aria-hidden="true"><img src="/banks/' +
    slug +
    '.png" alt=""></span>'
  )
}
// Accounts without a bank connection keep the general account icon.
export function accountBadge(id) {
  const link = app.links.find((l) => l.accounts?.some((a) => a.id === id))
  return link ? bankBadge(link) : ''
}
