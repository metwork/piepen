// Accounts that are excluded from syncing: their list below the bank connections and the window
// with what is known about one of them.
import { bankBadge } from './bank-icons.mjs'
import { accountName, clock, isExcluded } from './bank-status.mjs'
import {
  boxAction,
  btn,
  date,
  dialog,
  esc,
  fact,
  icon,
  modal,
  nameHeader,
  notice,
  offerRenaming,
  ownNumber,
} from './dom.mjs'
import { foldState } from './figures.mjs'
import { render } from './render.mjs'
import { app } from './state.mjs'
import { api, loadBank, save } from './sync.mjs'

// The kinds of accounts a bank can report (ISO 20022).
const types = {
  CACC: 'Girokonto',
  CARD: 'Kartenkonto',
  CASH: 'Zahlungskonto',
  LOAN: 'Kreditkonto',
  OTHR: 'Sonstiges Konto',
  SVGS: 'Sparkonto',
}
const linkedAccounts = () => app.links.flatMap((link) => link.accounts.map((a) => ({ link, a })))

export function excludedAccounts() {
  const list = linkedAccounts().filter(({ a }) => isExcluded(a))
  if (!list.length) return ''
  return (
    '<details class="inactiveBanks"' +
    foldState('excluded') +
    '><summary>Vom Abruf ausgeschlossen (' +
    list.length +
    ')' +
    icon('down') +
    '</summary>' +
    list
      .map(({ link, a }) =>
        btn(
          'excluded-' + esc(a.id),
          bankBadge(link) +
            '<span class="bankName"><b>' +
            esc(accountName(a)) +
            '</b><small>' +
            [esc(link.name), types[a.about?.type]].filter(Boolean).join(' · ') +
            '</small></span>' +
            icon('right'),
          'row excludedAccount',
        ),
      )
      .join('') +
    '</details>'
  )
}

// Keeps the name of an account that is not part of the finances. Without one of its own it is
// called what the bank calls it.
export function keepName(id, name) {
  const bankName = linkedAccounts().find(({ a }) => a.id === id)?.a.name
  const names = (app.data.accountNames ??= {})
  const own = name.trim()
  if (own && own !== bankName) names[id] = own
  else delete names[id]
}

function consentText({ until, expired, consent }) {
  const day = date(until.slice(0, 10), { dateStyle: 'medium' })
  if (expired) return 'Abgelaufen am ' + day
  return consent === 'ended' ? 'Beendet' : 'Bis ' + day
}
// The last attempt. What went wrong then may be the reason to exclude the account.
function lastFetch([event]) {
  const failed = event.status || event.code
  return clock(event.at) + (failed ? '<small>' + esc(event.message) + '</small>' : '')
}
function facts(link, a) {
  const { about, diagnostics } = a
  const { type, label, product, iban, number, holder } = about || {}
  const end = (digits) => 'Endet auf ' + esc(digits)
  const numberFact = iban
    ? fact('IBAN', a.iban ? ownNumber(a.iban) : end(iban))
    : number
      ? fact(type === 'CARD' ? 'Kartennummer' : 'Kontonummer', end(number))
      : fact('IBAN', 'Nennt die Bank nicht')
  return (
    fact('Bank', esc(link.name)) +
    (types[type] ? fact('Kontoart', types[type]) : '') +
    (label ? fact('Bezeichnung', esc(label)) : '') +
    (product && product !== label ? fact('Produkt', esc(product)) : '') +
    (about ? numberFact : '') +
    (holder ? fact('Inhaber', esc(holder)) : '') +
    fact('Freigabe', consentText(link)) +
    (diagnostics?.length ? fact('Letzter Abruf', lastFetch(diagnostics)) : '')
  )
}
// Connections from before Piepen stored what a bank says about its accounts. If only the full number
// is missing, there is nothing to say about it.
async function askBank(form, link, a) {
  const note = form.querySelector('.accountNote')
  note.textContent = 'Weitere Angaben werden bei der Bank abgefragt …'
  note.hidden = !!a.about
  try {
    Object.assign(a, await api('describeAccount', { id: a.id }))
    form.querySelector('.txFacts').innerHTML = facts(link, a)
    note.hidden = true
    // The list behind the window names the type as well. Once the window is closed, the person may
    // already be typing on the page.
    if (dialog.open && form.isConnected) render()
  } catch (e) {
    note.textContent = e.message
  }
}
async function reactivate(id) {
  app.data.excludedBankIds = app.data.excludedBankIds.filter((item) => item !== id)
  await save('Konto aktiviert. Beim nächsten Bankabruf wird es erneut geladen.')
  await loadBank()
}

export function excludedDialog(id) {
  const { link, a } = linkedAccounts().find((x) => x.a.id === id) || {}
  if (!a) return
  const name = accountName(a)
  modal(
    'Konto',
    nameHeader({
      badge: bankBadge(link),
      name,
      note: 'Vom Abruf ausgeschlossen',
      label: 'Name des Kontos',
      value: name,
      automatic: a.name,
    }) +
      '<dl class="txBox txFacts">' +
      facts(link, a) +
      '</dl><p class="accountNote" aria-live="polite" hidden></p>' +
      boxAction(
        btn('reactivate', 'Konto wieder aktivieren', 'link'),
        'Piepen ruft dann wieder Saldo und Buchungen ab und rechnet das Konto mit.',
      ),
    (f) => {
      keepName(id, f.title)
      return save('Name gespeichert')
    },
  )
  const form = dialog.querySelector('form')
  form.querySelector(':scope > .primary').hidden = true
  offerRenaming(form)
  form.querySelector('[data-act=reactivate]').onclick = () => {
    keepName(id, form.elements.title.value)
    reactivate(id).catch((e) => notice(e.message))
  }
  if (!a.about || a.iban === undefined) askBank(form, link, a)
}
