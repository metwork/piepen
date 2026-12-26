// Accounts that are excluded from syncing: their list below the bank connections and the window
// with what is known about one of them.
import { t } from '../../shared/language.mjs'
import { api } from './api.mjs'
import { bankBadge } from './bank-icons.mjs'
import { accountName, clock, failureText, isExcluded } from './bank-status.mjs'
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
import { render } from './screens.mjs'
import { app } from './state.mjs'
import { loadBank, save } from './sync.mjs'

// The kinds of accounts a bank can report (ISO 20022).
const types = () => ({
  CACC: t('Current account'),
  CARD: t('Card account'),
  CASH: t('Payment account'),
  LOAN: t('Loan account'),
  OTHR: t('Other account'),
  SVGS: t('Savings account'),
})
const linkedAccounts = () => app.links.flatMap((link) => link.accounts.map((a) => ({ link, a })))

export function excludedAccounts() {
  const list = linkedAccounts().filter(({ a }) => isExcluded(a))
  if (!list.length) return ''
  return (
    '<details class="inactiveBanks"' +
    foldState('excluded') +
    '><summary>' +
    t('Excluded accounts ({n})', { n: list.length }) +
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
            [esc(link.name), types()[a.about?.type]].filter(Boolean).join(' · ') +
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
  if (expired) return t('Expired on {day}', { day })
  return consent === 'ended' ? t('Ended') : t('Until {day}', { day })
}
// The last attempt. What went wrong then may be the reason to exclude the account.
function lastFetch([event]) {
  const failed = event.status || event.code
  return clock(event.at) + (failed ? '<small>' + esc(failureText(event)) + '</small>' : '')
}
function facts(link, a) {
  const { about, diagnostics } = a
  const { type, label, product, iban, number, holder } = about || {}
  const end = (digits) => t('Ends in {digits}', { digits: esc(digits) })
  const numberFact = iban
    ? fact('IBAN', a.iban ? ownNumber(a.iban) : end(iban))
    : number
      ? fact(type === 'CARD' ? t('Card number') : t('Account number'), end(number))
      : fact('IBAN', t('Not given by the bank'))
  return (
    fact(t('Bank'), esc(link.name)) +
    (types()[type] ? fact(t('Account type'), types()[type]) : '') +
    (label ? fact(t('Description'), esc(label)) : '') +
    (product && product !== label ? fact(t('Product'), esc(product)) : '') +
    (about ? numberFact : '') +
    (holder ? fact(t('Holder'), esc(holder)) : '') +
    fact(t('Consent'), consentText(link)) +
    (diagnostics?.length ? fact(t('Last sync'), lastFetch(diagnostics)) : '')
  )
}
// Connections from before Piepen stored what a bank says about its accounts. If only the full number
// is missing, there is nothing to say about it.
async function askBank(form, link, a) {
  const note = form.querySelector('.accountNote')
  note.textContent = t('Asking the bank for more details…')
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
  await save(t('Account activated. The next bank sync loads it again.'))
  await loadBank()
}

export function excludedDialog(id) {
  const { link, a } = linkedAccounts().find((x) => x.a.id === id) || {}
  if (!a) return
  const name = accountName(a)
  modal(
    t('Account'),
    nameHeader({
      badge: bankBadge(link),
      name,
      note: t('Excluded from the sync'),
      label: t('Name of the account'),
      value: name,
      automatic: a.name,
    }) +
      '<dl class="txBox txFacts">' +
      facts(link, a) +
      '</dl><p class="accountNote" aria-live="polite" hidden></p>' +
      boxAction(
        btn('reactivate', t('Activate account again'), 'link'),
        t('Piepen will fetch its balance and transactions again and include the account.'),
      ),
    (f) => {
      keepName(id, f.title)
      return save(t('Name saved'))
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
