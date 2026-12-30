// The page that asks what only a person can tell: whether a recognised contract is one, whether two
// alike are the same and why a debit did not arrive. The last two have windows of their own.
import { category, confirmContract, paymentKey } from '../../shared/engine.mjs'
import { decidePair, distinctBillingDays } from '../../shared/forecast.mjs'
import { ordinal, t } from '../../shared/language.mjs'
import { itemHeader } from './bookings.mjs'
import { automaticText, categoryField } from './category-picker.mjs'
import { choice, planForm, rejectContract, typed } from './contract-dialog.mjs'
import { contractAt, contractLine, periods, placeOf } from './contract-lines.mjs'
import { answer, backLink, btn, date, esc, fmt, icon, modal, nearDate } from './dom.mjs'
import { group, pageLine } from './setting-lines.mjs'
import { bookingBadge, shopTitle } from './shops.mjs'
import { account, app } from './state.mjs'
import { save } from './sync.mjs'

const accountOf = (c) => esc(account(c.account).name)
const rhythm = (c) =>
  c.interval === 1
    ? t('Monthly on the\u00a0{day}', { day: ordinal(c.dom) })
    : periods()[c.interval] + ' · ' + date(c.next)

// A contract with both answers below it. The line itself opens the contract to change it.
function entry(c) {
  const place = placeOf(c)
  return (
    '<div class="reviewEntry">' +
    contractLine(c) +
    '<div class="pairActions">' +
    btn('rejectListed-' + place, t('Not a contract')) +
    btn('confirmListed-' + place, icon('check') + t('Confirm')) +
    '</div></div>'
  )
}
export const confirmListed = (index) =>
  answer('confirmListed-' + index, () => {
    const c = contractAt(index)
    confirmContract(app.data, c, c.interval, app.today)
    return save(t('Contract confirmed'))
  })
export const rejectListed = (index) =>
  answer('rejectListed-' + index, () => rejectContract(contractAt(index)))

const section = (title, text, entries) =>
  entries.length
    ? '<section><h2>' + title + '</h2><p>' + text + '</p>' + entries.join('') + '</section>'
    : ''
// A question about a contract, answered in its own window.
const question = (act, c, name, details) =>
  btn(
    act,
    bookingBadge(c, name) +
      '<span>' +
      esc(name) +
      details.map((text) => '<small>' + text + '</small>').join('') +
      '</span><b>' +
      fmt(c.amount) +
      '</b>' +
      icon('right'),
    'row contract',
  )
const pairName = (pair) => [...new Set(pair.map(shopTitle))].join(' / ')
function pairQuestions(parallel) {
  return app.contractPairs.flatMap((pair, i) =>
    distinctBillingDays(...pair) === parallel
      ? question(
          'compare-' + i,
          pair[0],
          pairName(pair),
          pair.map((c) => accountOf(c) + ' · ' + rhythm(c)),
        )
      : [],
  )
}

export function reviewPage() {
  // The questions at the top settle these contracts as well.
  const asked = new Set([...app.contractPairs.flat(), ...app.missing].map((c) => c.id))
  const missed = app.missing.map((c, i) =>
    question('missed-' + i, c, shopTitle(c), [
      accountOf(c) + ' · ' + t('expected on {day}', { day: date(c.date) }),
    ]),
  )
  return (
    section(
      t('Possible duplicates'),
      t('Same provider and same amount. Is it one contract or two?'),
      pairQuestions(false),
    ) +
      section(
        t('Parallel subscriptions'),
        t(
          'The same provider charges the same amount twice a month. If these are two contracts, give each its own name.',
        ),
        pairQuestions(true),
      ) +
      section(
        t('Payment missing?'),
        t('The expected transaction has been missing for at least seven days.'),
        missed,
      ) +
      section(
        t('Suggestions'),
        t('They only count once you confirm them.'),
        app.suggestions.map(entry),
      ) +
      section(
        t('Already planned'),
        t('Detected automatically. Are the amount and the date right?'),
        app.active.filter((c) => !c.manual && !asked.has(c.id)).map(entry),
      ) || '<section><p>' + t('All contracts reviewed.') + '</p></section>'
  )
}

export const rejectMissing = (index) => rejectContract(app.missing[index])
export function missedDialog(index) {
  const c = app.missing[index]
  const reason = (act, symbol, title, hint) => pageLine(act, { symbol, title, hint })
  const form = modal(
    t('Payment missing?'),
    itemHeader(
      c,
      t('Expected on {day}', {
        day: date(c.date, { day: 'numeric', month: 'long' }),
      }),
    ) +
      group(
        t('What happened?'),
        reason('finishPlan', 'check', t('The contract has ended'), t('Plan no further payments')),
        reason('dismissDue', 'clock', t('The payment comes later'), t('Hide this notice')),
        reason(
          'checkPlan',
          'pencil',
          t('Something has changed'),
          t('Adjust amount, day or interval'),
        ),
        c.manual
          ? ''
          : reason(
              'rejectMissing-' + index,
              'close',
              t('It was never a contract'),
              t('Stop planning it'),
            ),
      ),
  )
  const find = (act) => form.querySelector('[data-act=' + act + ']')
  find('finishPlan').onclick = () => endDialog(c, () => missedDialog(index))
  find('dismissDue').onclick = () => {
    app.data.dismissedDebits ??= []
    app.data.dismissedDebits.push(paymentKey(c))
    save(t('Notice hidden'))
  }
  find('checkPlan').onclick = () => planForm(c)
}
function endDialog(c, back) {
  const last = c.rows[0]?.date
  const form = modal(
    t('Contract ended'),
    backLink('back', t('Back')) +
      itemHeader(c, last ? t('Last on {day}', { day: nearDate(last) }) : t('No transaction yet')) +
      '<div class="txBox txPlain">' +
      choice(
        t('End of contract'),
        '<span class="pick"><input type="date" name="until" required value="' +
          (last || app.today) +
          '" max="' +
          app.today +
          '"></span>',
        t('Piepen will not plan any payments after that.'),
      ) +
      '</div>',
    (f) => {
      app.data.plans[c.id] = { ...app.data.plans[c.id], end: f.until }
      app.data.cycles[c.id] = c.interval
      return save(t('End of contract saved'))
    },
  )
  form.querySelector('[data-act=back]').onclick = back
}

// Two contracts of one provider with the same amount. Their accounts tell them apart, unless they
// already have names of their own.
function pairLabels(pair) {
  const named = shopTitle(pair[0]) !== shopTitle(pair[1])
  return pair.map((c) =>
    named
      ? { title: esc(shopTitle(c)), hint: accountOf(c) + ' · ' + rhythm(c) }
      : { title: accountOf(c), hint: rhythm(c) },
  )
}
export function compareDialog(index) {
  const pair = app.contractPairs[index]
  const labels = pairLabels(pair)
  const card = (c, i) =>
    '<div><strong>' +
    labels[i].title +
    '</strong><small>' +
    labels[i].hint +
    '</small><ul>' +
    (c.rows
      .slice(0, 4)
      .map((r) => '<li>' + nearDate(r.date) + '</li>')
      .join('') || '<li>' + t('No transaction yet') + '</li>') +
    '</ul>' +
    btn('plan-' + placeOf(c), t('Open') + ' ' + icon('right'), 'link') +
    '</div>'
  const form = modal(
    t('One contract or two?'),
    itemHeader(pair[0], t('The same amount twice'), pairName(pair)) +
      '<div class="seriesCompare">' +
      pair.map(card).join('') +
      '</div><div class="pairActions">' +
      btn('keepSeparate', t('Two contracts')) +
      btn('joinPair', icon('check') + t('One contract')) +
      '</div><p class="accountNote">' +
      t('With “One contract”, Piepen will only plan one of the two payments.') +
      '</p>',
  )
  const back = () => compareDialog(index)
  form.querySelector('[data-act=keepSeparate]').onclick = () => separateDialog(pair, back)
  form.querySelector('[data-act=joinPair]').onclick = () => joinDialog(pair, back)
}
// Both keep their bookings. Only the chosen one goes on, with its account and its day.
function joinDialog(pair, back) {
  const labels = pairLabels(pair)
  const form = modal(
    t('One contract'),
    backLink('back', t('Back to comparison')) +
      itemHeader(pair[0], t('All transactions are kept'), pairName(pair)) +
      group(
        t('Which payment continues?'),
        ...pair.map((c, i) => {
          const last = c.rows.length
            ? ' · ' + t('last on {day}', { day: nearDate(c.rows[0].date) })
            : ''
          return pageLine('keep-' + i, { ...labels[i], hint: labels[i].hint + last })
        }),
      ),
  )
  form.querySelector('[data-act=back]').onclick = back
  pair.forEach((c, i) => {
    form.querySelector('[data-act=keep-' + i + ']').onclick = () => {
      decidePair(app.data, c, pair[1 - i], true)
      save(t('Contracts merged'))
    }
  })
}
function separateDialog(pair, back) {
  const details = (c, i) => {
    const plan = app.data.plans[c.id] || {}
    const automatic = category(c.rows[0] || plan.source, app.data)
    return (
      '<div class="seriesDetails"><h3>' +
      accountOf(c) +
      ' · ' +
      rhythm(c) +
      '</h3><div class="txBox txPlain">' +
      choice(t('Name'), typed('title' + i, shopTitle(c), 'required maxlength="200"')) +
      choice(
        t('Category'),
        categoryField('planCat' + i, plan.cat || '', automaticText(automatic), {
          auto: automatic,
          plain: true,
        }),
      ) +
      '</div></div>'
    )
  }
  const form = modal(
    t('Two contracts'),
    backLink('back', t('Back to comparison')) +
      itemHeader(pair[0], t('Give each its own name'), pairName(pair)) +
      pair.map(details).join(''),
    (f) => {
      const chosen = pair.map((c, i) => ({ title: f['title' + i], cat: f['planCat' + i] }))
      decidePair(app.data, ...pair, false, chosen)
      return save(t('Saved as two contracts'))
    },
  )
  form.querySelector('[data-act=back]').onclick = back
}
