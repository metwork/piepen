// The page that asks what only a person can tell: whether a recognised contract is one, whether two
// alike are the same and why a debit did not arrive. The last two have windows of their own.
import { category, paymentKey } from '../../shared/engine.mjs'
import { decidePair, distinctBillingDays } from '../../shared/forecast.mjs'
import { bookingBadge, shopTitle } from './categories.mjs'
import { automaticText, categoryField } from './category-picker.mjs'
import { choice, planForm, rejectContract, typed } from './contract-dialog.mjs'
import { contractAt, contractLine, periods, placeOf } from './contracts.mjs'
import { answer, backLink, btn, date, esc, fmt, icon, modal, nearDate } from './dom.mjs'
import { group, pageLine } from './setting-lines.mjs'
import { account, app } from './state.mjs'
import { save } from './sync.mjs'
import { itemHeader } from './transactions.mjs'

const accountOf = (c) => esc(account(c.account).name)
const rhythm = (c) =>
  periods[c.interval] + (c.interval === 1 ? ' am\u00a0' + c.dom + '.' : ' · ' + date(c.next))

// A contract with both answers below it. The line itself opens the contract to change it.
function entry(c) {
  const place = placeOf(c)
  return (
    '<div class="reviewEntry">' +
    contractLine(c) +
    '<div class="pairActions">' +
    btn('rejectListed-' + place, 'Kein Vertrag') +
    btn('confirmListed-' + place, icon('check') + 'Bestätigen') +
    '</div></div>'
  )
}
export const confirmListed = (index) =>
  answer('confirmListed-' + index, () => {
    const { id, interval } = contractAt(index)
    app.data.cycles[id] = interval
    return save('Vertrag bestätigt')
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
    question('missed-' + i, c, shopTitle(c), [accountOf(c) + ' · erwartet am ' + date(c.date)]),
  )
  return (
    section(
      'Mögliche Doppelverträge',
      'Gleicher Anbieter und gleicher Betrag. Ist es ein Vertrag oder sind es zwei?',
      pairQuestions(false),
    ) +
      section(
        'Parallele Abos',
        'Derselbe Anbieter bucht zweimal im Monat den gleichen Betrag ab. Sind es zwei Verträge, gib ihnen eigene Namen.',
        pairQuestions(true),
      ) +
      section(
        'Abbuchung ausgeblieben?',
        'Seit mindestens sieben Tagen fehlt die erwartete Buchung.',
        missed,
      ) +
      section(
        'Vorschläge',
        'Zählen erst mit, wenn du sie bestätigst.',
        app.suggestions.map(entry),
      ) +
      section(
        'Schon eingeplant',
        'Automatisch erkannt. Stimmen Betrag und Termin?',
        app.active.filter((c) => !c.manual && !asked.has(c.id)).map(entry),
      ) || '<section><p>Alle Verträge geprüft.</p></section>'
  )
}

export const rejectMissing = (index) => rejectContract(app.missing[index])
export function missedDialog(index) {
  const c = app.missing[index]
  const reason = (act, symbol, title, hint) => pageLine(act, { symbol, title, hint })
  const form = modal(
    'Abbuchung ausgeblieben?',
    itemHeader(c, 'Erwartet am ' + date(c.date, { day: 'numeric', month: 'long' })) +
      group(
        'Was ist passiert?',
        reason(
          'finishPlan',
          'check',
          'Der Vertrag ist beendet',
          'Keine weiteren Zahlungen einplanen',
        ),
        reason('dismissDue', 'clock', 'Die Zahlung kommt später', 'Diesen Hinweis ausblenden'),
        reason(
          'checkPlan',
          'pencil',
          'Etwas hat sich geändert',
          'Betrag, Tag oder Turnus anpassen',
        ),
        c.manual
          ? ''
          : reason(
              'rejectMissing-' + index,
              'close',
              'Es war nie ein Vertrag',
              'Nicht mehr einplanen',
            ),
      ),
  )
  const find = (act) => form.querySelector('[data-act=' + act + ']')
  find('finishPlan').onclick = () => endDialog(c, () => missedDialog(index))
  find('dismissDue').onclick = () => {
    app.data.dismissedDebits ??= []
    app.data.dismissedDebits.push(paymentKey(c))
    save('Hinweis ausgeblendet')
  }
  find('checkPlan').onclick = () => planForm(c)
}
function endDialog(c, back) {
  const last = c.rows[0]?.date
  const form = modal(
    'Vertrag beendet',
    backLink('back', 'Zurück') +
      itemHeader(c, last ? 'Zuletzt am ' + nearDate(last) : 'Noch keine Buchung') +
      '<div class="txBox txPlain">' +
      choice(
        'Vertragsende',
        '<span class="pick"><input type="date" name="until" required value="' +
          (last || app.today) +
          '" max="' +
          app.today +
          '"></span>',
        'Danach plant Piepen keine Zahlung mehr ein.',
      ) +
      '</div>',
    (f) => {
      app.data.plans[c.id] = { ...app.data.plans[c.id], end: f.until }
      app.data.cycles[c.id] = c.interval
      return save('Vertragsende gespeichert')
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
      .join('') || '<li>Noch keine Buchung</li>') +
    '</ul>' +
    btn('plan-' + placeOf(c), 'Öffnen ' + icon('right'), 'link') +
    '</div>'
  const form = modal(
    'Ein Vertrag oder zwei?',
    itemHeader(pair[0], 'Zweimal der gleiche Betrag', pairName(pair)) +
      '<div class="seriesCompare">' +
      pair.map(card).join('') +
      '</div><div class="pairActions">' +
      btn('keepSeparate', 'Zwei Verträge') +
      btn('joinPair', icon('check') + 'Ein Vertrag') +
      '</div><p class="accountNote">Bei „Ein Vertrag“ plant Piepen nur noch eine der beiden Abbuchungen ein.</p>',
  )
  const back = () => compareDialog(index)
  form.querySelector('[data-act=keepSeparate]').onclick = () => separateDialog(pair, back)
  form.querySelector('[data-act=joinPair]').onclick = () => joinDialog(pair, back)
}
// Both keep their bookings. Only the chosen one goes on, with its account and its day.
function joinDialog(pair, back) {
  const labels = pairLabels(pair)
  const form = modal(
    'Ein Vertrag',
    backLink('back', 'Zurück zum Vergleich') +
      itemHeader(pair[0], 'Alle Buchungen bleiben erhalten', pairName(pair)) +
      group(
        'Welche Abbuchung läuft weiter?',
        ...pair.map((c, i) => {
          const last = c.rows.length ? ' · zuletzt am ' + nearDate(c.rows[0].date) : ''
          return pageLine('keep-' + i, { ...labels[i], hint: labels[i].hint + last })
        }),
      ),
  )
  form.querySelector('[data-act=back]').onclick = back
  pair.forEach((c, i) => {
    form.querySelector('[data-act=keep-' + i + ']').onclick = () => {
      decidePair(app.data, c, pair[1 - i], true)
      save('Verträge zusammengeführt')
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
      choice('Name', typed('title' + i, shopTitle(c), 'required maxlength="200"')) +
      choice(
        'Kategorie',
        categoryField('planCat' + i, plan.cat || '', automaticText(automatic), {
          auto: automatic,
          plain: true,
        }),
      ) +
      '</div></div>'
    )
  }
  const form = modal(
    'Zwei Verträge',
    backLink('back', 'Zurück zum Vergleich') +
      itemHeader(pair[0], 'Gib beiden einen eigenen Namen', pairName(pair)) +
      pair.map(details).join(''),
    (f) => {
      const chosen = pair.map((c, i) => ({ title: f['title' + i], cat: f['planCat' + i] }))
      decidePair(app.data, ...pair, false, chosen)
      return save('Als zwei Verträge gespeichert')
    },
  )
  form.querySelector('[data-act=back]').onclick = back
}
