// The page with all bookings: the list by day, what it shows at the moment and what is new in it.
import { needsReview } from '../../shared/classifier.mjs'
import { bankNotice } from '../../shared/contracts.mjs'
import { day, dayGroups, parentOf, payeeName, pendingRows, sum } from '../../shared/engine.mjs'
import { plural, t } from '../../shared/language.mjs'
import { matchesAmount, matchesSearch } from '../../shared/search.mjs'
import { kindKey } from './account-order.mjs'
import { bookingCategory, rows } from './bookings.mjs'
import { btn, date, esc, fmt, icon, signed } from './dom.mjs'
import { filterBar, filtering, noFilters } from './filter-bar.mjs'
import { shopTitle } from './shops.mjs'
import { account, app, contractIdOf, holdKey } from './state.mjs'
import { transferPanel } from './transfers.mjs'
import { isNew, showList } from './unseen.mjs'

export function clearFilters() {
  app.merchantFilter = ''
  app.reviewOnly = app.newOnly = false
  app.rowLimit = 50
  app.query = app.expenseSelection = ''
  Object.assign(app, noFilters)
}

// Shows the bookings an evaluation is made of. "find" returns them anew after each edit.
export function openSelection(selection) {
  clearFilters()
  app.expenseSelection = selection
  location.hash = 'transactions'
  window.scrollTo(0, 0)
}

function dayTitle(value) {
  if (value === app.today) return t('Today')
  if (value === day(app.today, -1)) return t('Yesterday')
  const year = value.slice(0, 4) === app.today.slice(0, 4) ? {} : { year: 'numeric' }
  return date(value, { weekday: 'short', day: 'numeric', month: 'long', ...year })
}

function ledger(list) {
  if (!list.length) return rows(list)
  const { groups, remaining } = dayGroups(list, app.rowLimit)
  return (
    groups
      .map(
        (g) =>
          '<h3 class="dayHead"><span>' +
          dayTitle(g.date) +
          '</span>' +
          (g.total === null || g.rows.length === 1
            ? ''
            : '<span title="' +
              t('Total of the day without transfers') +
              '">' +
              signed(g.total) +
              '</span>') +
          '</h3>' +
          rows(g.rows, false),
      )
      .join('') +
    (remaining
      ? btn('moreRows', t('Show more transactions ({n})', { n: remaining }), 'moreRows')
      : '')
  )
}

// The line above the list that says what it shows, with the way to the others.
const listTitle = (title, ...buttons) =>
  '<div class="expenseFilter"><span>' + title + '</span>' + buttons.join('') + '</div>'
const resetFilters = () => btn('clearFilters', t('Reset filters'), 'link')
// What the filters of the bar leave over. For an account alone the total would look like its balance.
const foundLine = (list) =>
  '<div class="flex found"><span><b>' +
  plural(list.length, '{n} transaction', '{n} transactions') +
  '</b>' +
  (list.length && (app.filter || app.amountFilter || app.query)
    ? ' · <span>' + signed(sum(list)) + '</span>'
    : '') +
  '</span>' +
  btn('dropFilters', t('Reset filters'), 'link') +
  '</div>'
// Names what is new in the list and shows it on its own. New bookings can be days old.
function newLine(fresh, all) {
  if (!app.newOnly && (!fresh || fresh === all)) return ''
  return listTitle(
    fresh ? plural(fresh, '{n} new transaction', '{n} new transactions') : t('No new transactions'),
    btn('newOnly', app.newOnly ? t('Show all|again') : t('Show new ones only'), 'link'),
  )
}

export const ofPartner = (name) => (r) => payeeName(r, app.data) === name
function partnerTitle(name) {
  const r = app.data.rows.find(ofPartner(name))
  return r ? shopTitle(r) : name
}
export function filtered() {
  const selection = app.expenseSelection
  const selected = selection ? new Set(selection.find()) : null
  const heldKeys = new Set([...(selected || [])].filter((r) => r.pending).map(holdKey))
  const matches = [...pendingRows(app.data, app.today), ...app.data.rows].filter(
    (r) =>
      (app.data.showNotices || !bankNotice(r)) &&
      (!app.merchantFilter || ofPartner(app.merchantFilter)(r)) &&
      (!app.reviewOnly || (!r.pending && needsReview(r, app.data, contractIdOf(r)))) &&
      (!app.accountFilter ||
        r.account === app.accountFilter ||
        app.accountFilter === kindKey(account(r.account))) &&
      (selected
        ? selected.has(r) || (r.pending && heldKeys.has(holdKey(r)))
        : !app.filter ||
          bookingCategory(r) === app.filter ||
          parentOf(app.data, bookingCategory(r)) === app.filter) &&
      (!app.amountFilter || matchesAmount(r.amount, app.amountFilter)) &&
      matchesSearch(r, [shopTitle(r), r.name, r.note || '', r.memo || ''].join(' '), app.query),
  )
  const narrowed = app.merchantFilter || app.reviewOnly || selected
  const fresh = narrowed ? [] : matches.filter((r) => !r.pending && isNew(r))
  const shown = app.newOnly ? fresh : matches
  const summary = app.merchantFilter
    ? listTitle(esc(partnerTitle(app.merchantFilter)) + ' · ' + matches.length, resetFilters())
    : app.reviewOnly
      ? listTitle(t('To review') + ' · ' + matches.length, resetFilters())
      : selected
        ? listTitle(
            [esc(selection.title), esc(selection.note), fmt(Math.abs(sum(matches)))].join(' · '),
            btn('goto-' + selection.back, icon('back') + t('Back'), 'link'),
            resetFilters(),
          )
        : (filtering() ? foundLine(shown) : '') + newLine(fresh.length, matches.length)
  const holds = shown.filter((r) => r.pending)
  const booked = shown.filter((r) => !r.pending)
  showList(booked)
  return (
    summary +
    (holds.length ? '<h3 class="dayHead">' + t('Pending') + '</h3>' + rows(holds) : '') +
    (booked.length || !holds.length ? ledger(booked) : '')
  )
}

export const transactionsPage = () =>
  (app.expenseSelection ? '' : transferPanel()) +
  '<section>' +
  filterBar() +
  '<div id="results">' +
  filtered() +
  '</div></section>'
