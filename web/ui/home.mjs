// The start page: available income, accounts, latest bookings and upcoming payments.
import { available, freeShare, openAccounts, pendingRows, sum } from '../../shared/engine.mjs'
import { accountBadge } from './bank-icons.mjs'
import { bankAlert, dataState, missingBalance } from './bank-status.mjs'
import { contractPayments } from './contracts.mjs'
import { btn, esc, fmt, icon, panel } from './dom.mjs'
import { foldState, plural } from './figures.mjs'
import { app } from './state.mjs'
import { byKind, kindKey, paymentRows, rows, signedAmount } from './transactions.mjs'
import { countCircle, newCounts, withCircle } from './unseen.mjs'

// Reservations of the bank take one line, so the next debits stay in sight.
function reservations() {
  const held = pendingRows(app.data, app.today)
  if (!held.length) return ''
  const total = sum(held)
  return (
    '<div class="paymentItem">' +
    btn(
      'goto-transactions',
      '<span class="badge round">' +
        icon('clock') +
        '</span><span>' +
        plural(held.length, 'vorgemerkter Umsatz', 'vorgemerkte Umsätze') +
        '<small>Noch nicht endgültig gebucht</small></span><b class="' +
        (total > 0 ? 'green' : '') +
        '">' +
        signedAmount({ amount: total }) +
        '</b>' +
        icon('right'),
      'row paymentLink',
    ) +
    '</div>'
  )
}

export function overview() {
  const fresh = newCounts()
  const accounts = openAccounts(app.data)
  const kinds = new Set(accounts.map(kindKey))
  const groups = Object.entries(byKind)
    .map(([id, title]) => {
      const list = accounts.filter((a) => kindKey(a) === id)
      if (!list.length) return ''
      const line = (key, name, balance, symbol, item) =>
        btn(
          'ledger-' + key,
          withCircle(
            (item && accountBadge(item.id)) || '<span class="badge">' + icon(symbol) + '</span>',
            countCircle(key, fresh),
          ) +
            '<span>' +
            esc(name) +
            (item?.partial ? '<small style="display:block">Teilweise synchronisiert</small>' : '') +
            '</span><b class="' +
            (balance >= 0 ? 'green' : 'negative') +
            '">' +
            (item?.balanceAt === null ? '–' : fmt(balance)) +
            '</b>',
          'row',
        )
      return (
        '<details class="accounts"' +
        foldState(id) +
        '><summary>' +
        title +
        countCircle(id, fresh) +
        icon('down') +
        '</summary><section>' +
        (list.length > 1
          ? line(
              id,
              id === '@saving' ? 'Alle Sparkonten' : 'Alle täglichen Konten',
              list.reduce((v, a) => v + a.balance, 0),
              'list',
            )
          : '') +
        list.map((a) => line(a.id, a.name, a.balance, 'accounts', a)).join('') +
        '</section></details>'
      )
    })
    .join('')
  return (
    dataState() +
    bankAlert() +
    missingBalance() +
    summary() +
    '<div class="homeGrid"><div>' +
    groups +
    (kinds.size > 1
      ? '<section class="totals">' +
        btn(
          'goto-transactions',
          'Gesamtsumme<b>' + fmt(app.data.balance) + '</b>' + icon('right'),
          'row',
        ) +
        '</section>'
      : '') +
    '<div class="manageBar">' +
    btn('goto-accounts', 'Konten verwalten', 'link') +
    (app.bankReady && app.links.length
      ? btn('connect', icon('plus') + 'Konto hinzufügen', 'link')
      : '') +
    '</div></div>' +
    '<div>' +
    panel('Letzte Buchungen', 'transactions', rows(app.data.rows.slice(0, 5))) +
    panel(
      'Anstehende Zahlungen',
      'calendar',
      reservations() +
        (paymentRows(
          contractPayments()
            .filter((c) => !c.excluded && c.amount < 0)
            .slice(0, 5),
        ) || '<p>Keine anstehenden Abbuchungen in den nächsten 90 Tagen.</p>'),
    ) +
    '</div></div>'
  )
}

// The money left in the current period, or why it cannot be named.
const missingSalary =
  'Kein Gehaltseingang erkannt. Wähle in den Einstellungen den Kalendermonat oder ordne eine Buchung der Kategorie Gehalt zu.'
export const missingSalarySection = () =>
  '<section><h2>Verfügbar bis zum Gehalt</h2><p>' +
  missingSalary +
  '</p>' +
  btn('settings', 'Zeitraum ändern', 'link') +
  '</section>'
function summary() {
  const v = available(app.data, app.today)
  const title =
    'Verfügbar bis ' + (app.data.availableUntil === 'month' ? 'Monatsende' : 'zum Gehalt')
  const remaining = !v
    ? 'Zeitraum wählen'
    : !v.days
      ? 'Gehalt ausstehend'
      : v.days + ' ' + (v.days === 1 ? 'Tag' : 'Tage')
  const content =
    '<span class="flex"><b>' +
    title +
    '</b><span>' +
    remaining +
    icon('right') +
    '</span></span>' +
    '<span class="freeValue"><strong>' +
    (v ? fmt(v.free) : '–') +
    '</strong></span>' +
    (v
      ? '<span class="meter' +
        (!app.hidden && v.free < 0 ? ' deficit' : '') +
        '"><i style="width:' +
        (app.hidden ? 0 : 100 * freeShare(app.data, app.active, v, app.contractOf)) +
        '%"></i></span>'
      : '<small>' + missingSalary + '</small>')
  return btn('goto-statistics', content, 'summaryCard')
}
