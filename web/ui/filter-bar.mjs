// The bar above the bookings: the search and a filter each by account, category and amount.
import { t } from '../../shared/language.mjs'
import { accountChoices, byKind } from './account-order.mjs'
import { amountField } from './amount-filter.mjs'
import { categoryField } from './category-picker.mjs'
import { esc, icon, select } from './dom.mjs'
import { render } from './screens.mjs'
import { app } from './state.mjs'

// The filters of the bar, as they stand while all bookings are shown.
export const noFilters = { accountFilter: '', filter: '', amountFilter: null }
export const filtering = () => Object.keys(noFilters).some((key) => app[key])
const fields = () => [...document.querySelectorAll('.filter')]
// Takes back these filters, or all of them. The search stays as it is.
export function dropFilters(keys = Object.keys(noFilters)) {
  // On a phone the focus would open the list of accounts, so only the keyboard goes on in the field.
  const used = fields().findIndex((x) => x.querySelector(':focus-visible'))
  for (const key of keys) app[key] = noFilters[key]
  app.rowLimit = 50
  render()
  fields()[used]?.querySelector('select, button').focus()
}

// A closed list can only show one of its entries. So the name stands in its place, and the list
// lies over it unseen.
function accountField() {
  const choices = { '': t('All accounts'), ...byKind(), ...accountChoices(app.data.accounts) }
  return (
    '<span class="pick"><span aria-hidden="true">' +
    esc((app.accountFilter && choices[app.accountFilter]) || t('Account')) +
    '</span>' +
    select('accountFilter', choices, app.accountFilter, t('Account')) +
    icon('down') +
    '</span>'
  )
}
const categoryFilter = () =>
  categoryField('filter', app.filter, t('All categories'), {
    transfer: true,
    filter: true,
    plain: true,
    name: t('Category'),
  })

// At rest a filter only says its name. In use it shows its value, and a button removes it.
const filter = (key, name, field) =>
  '<span class="filter' +
  (app[key] ? ' used' : '') +
  '" role="group" aria-label="' +
  name +
  '">' +
  field +
  (app[key]
    ? '<button type="button" data-act="dropFilter-' +
      key +
      '" title="' +
      t('Remove filter') +
      '" aria-label="' +
      t('Remove filter') +
      '">' +
      icon('close') +
      '</button>'
    : '') +
  '</span>'

export const filterBar = () =>
  '<div class="filterBar"><span class="find">' +
  icon('search') +
  '<input type="search" id="query" aria-label="' +
  t('Search transactions by name, reference, amount or date') +
  '" placeholder="' +
  t('Name, amount, date…') +
  '" value="' +
  esc(app.query) +
  '"></span><div class="filters">' +
  filter('accountFilter', t('Account'), accountField()) +
  filter('filter', t('Category'), categoryFilter()) +
  filter('amountFilter', t('Amount'), amountField()) +
  '</div></div>'
