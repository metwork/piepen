// What is new, right below the available income. The yellow lines need somebody and stay until it
// is done. All others can be closed, and then they are gone on every device.
import { categoryName } from '../../shared/category-names.mjs'
import { distance } from '../../shared/dates.mjs'
import { hideNews, news, rowKey, unusual } from '../../shared/engine.mjs'
import { plural, t } from '../../shared/language.mjs'
import { bankIssue } from './bank-status.mjs'
import { placeOf } from './contract-lines.mjs'
import { answer, btn, date, esc, fmt, icon, quick } from './dom.mjs'
import { base, listButton, resetLists } from './evaluations.mjs'
import { euros, periodTitle } from './figures.mjs'
import { render } from './screens.mjs'
import { bookingBadge, shopTitle } from './shops.mjs'
import { app } from './state.mjs'
import { save } from './sync.mjs'

// So many lines stand there at first. The others follow with a tap.
const atFirst = 3

const rhythm = (interval) =>
  ({
    1: t('a month'),
    2: t('every two months'),
    3: t('a quarter'),
    6: t('every six months'),
    12: t('a year'),
  })[interval]

// Each kind says what happened, most of them at a merchant or partner, and leads to where something
// can be done about it: with an action or to a list of bookings.
const kinds = {
  short: ({ account, missing, date: day }) => ({
    symbol: 'alert',
    title: t('{account}: not enough money', { account: esc(account.name) }),
    about: t('About {amount} short by {day}', { amount: euros(missing), day: date(day) }),
    act: 'outlook-' + account.id,
  }),
  double: ({ key, pair }, name) => ({
    title: t('Possibly charged twice'),
    about: t('{name}, {amount} twice', { name, amount: fmt(-pair[0].amount) }),
    find: () => unusual(base()).doubled.find(([r]) => key === 'double:' + rowKey(r)) || [],
  }),
  missing: ({ contract }, name) => ({
    title: t('Payment missing?'),
    about: t('{name}, expected on {day}', { name, day: date(contract.date) }),
    act: 'missed-' + app.missing.indexOf(contract),
  }),
  contract: ({ contract }, name) => ({
    title: t('New contract recognized'),
    about: name + ', ' + fmt(Math.abs(contract.amount)) + ' ' + rhythm(contract.interval),
    act: 'plan-' + placeOf(contract),
  }),
  price: ({ contract, r, old }, name) => ({
    title: t('{name} has become more expensive', { name }),
    about: t('{price} instead of {before} {rhythm}', {
      price: fmt(-r.amount),
      before: fmt(old),
      rhythm: rhythm(contract.interval),
    }),
    act: 'plan-' + placeOf(contract),
  }),
  expense({ r, usual }, name) {
    const amounts = { name, amount: euros(-r.amount), usual: euros(usual) }
    return {
      title: t('Unusually high expense'),
      about: usual
        ? t('{name}, {amount} instead of about {usual}', amounts)
        : name + ', ' + amounts.amount,
      act: 'edit-' + app.data.rows.indexOf(r),
    }
  },
  due: ({ payment }, name) => ({
    title: t('{name} is due soon', { name }),
    about: t('{amount} on {day}, once {rhythm}', {
      amount: euros(-payment.amount),
      day: date(payment.date),
      rhythm: rhythm(payment.interval),
    }),
    act: 'plan-' + placeOf(app.active.find((c) => c.id === payment.id)),
  }),
  budget({ name, spent, limit }) {
    const { now, at } = base()
    const left = now ? now.days : distance(at(0).end, app.today) + 1
    const amounts = { amount: euros(spent), total: euros(limit) }
    return {
      symbol: 'analysis',
      title: t('{name} budget used up', { name: esc(categoryName(name)) }),
      about:
        left > 0
          ? plural(
              left,
              '{amount} of {total}, {n} day to go',
              '{amount} of {total}, {n} days to go',
              amounts,
            )
          : t('{amount} of {total}', amounts),
      act: 'goto-budgets',
    }
  },
  period: (last) => ({
    symbol: 'calendar',
    title: t('{month} is over', { month: periodTitle(last, { month: 'long' }) }),
    about:
      last.left < 0
        ? t('You were {amount} short', { amount: euros(-last.left) })
        : t('{amount} left over', { amount: euros(last.left) }),
    act: 'lastPeriod',
  }),
}

const symbolBadge = (symbol) => '<span class="badge round">' + icon(symbol) + '</span>'
const content = (picture, { title, about }) =>
  picture + '<span><b>' + title + '</b><small>' + about + '</small></span>'
function line(item, index) {
  const { contract, payment, pair, r } = item
  const about = contract || payment || r || pair?.[0]
  const shop = about && shopTitle(about)
  const told = kinds[item.kind](item, shop && esc(shop))
  const { symbol, title, act, find } = told
  const text = content(symbol ? symbolBadge(symbol) : bookingBadge(about, shop), told)
  const urgent = item.kind === 'short'
  return (
    '<div class="newsLine' +
    (urgent ? ' urgent' : '') +
    '">' +
    (find ? listButton(title, shop, find, text, 'row') : btn(act, text, 'row')) +
    (urgent ? '' : quick('closeNews-' + index, t('Hide: {title}', { title }), 'close')) +
    // Whoever knows the contract need not open it.
    (item.kind === 'contract'
      ? '<div class="newsAnswers">' +
        btn('rejectListed-' + placeOf(contract), t('Not a contract')) +
        btn('confirmListed-' + placeOf(contract), icon('check') + t('Confirm')) +
        '</div>'
      : '') +
    '</div>'
  )
}
const bankLine = (issue) =>
  '<div class="newsLine urgent"><div class="row">' +
  content(symbolBadge(issue.symbol), issue) +
  '</div>' +
  issue.button +
  '</div>'

export function newsPanel() {
  resetLists()
  app.news = news(base())
  app.missing = app.news.filter((x) => x.kind === 'missing').map((x) => x.contract)
  const issue = bankIssue()
  const lines = [...(issue ? [bankLine(issue)] : []), ...app.news.map(line)]
  if (!lines.length) return ''
  const shown = app.allNews ? lines : lines.slice(0, atFirst)
  const others = lines.length - shown.length
  return (
    '<div class="news"><h2 class="subhead">' +
    t('News') +
    '</h2><section>' +
    shown.join('') +
    (others ? btn('allNews', t('Show {n} more', { n: others }), 'link') : '') +
    '</section></div>'
  )
}
export function showAllNews() {
  app.allNews = true
  render()
  const next = document.querySelectorAll('.newsLine')[atFirst]
  next?.querySelector('button').focus({ preventScroll: true })
}
export const closeNews = (index) =>
  answer('closeNews-' + index, () => {
    hideNews(app.data, app.news[index].key, app.today)
    return save(t('Notice hidden'))
  })
