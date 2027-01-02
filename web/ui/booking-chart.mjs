// What the partner of a booking paid or got over twelve months.
import { month, payeeName, sum } from '../../shared/engine.mjs'
import { t } from '../../shared/language.mjs'
import { btn, date, dialog, esc, fmt, scaleMoney } from './dom.mjs'
import { app, isListed } from './state.mjs'
import { ofPartner } from './transactions.mjs'

// What a month's bar is made of, for example "Dezember: 4,50 € + 4,50 € = 9,00 €".
function monthDetail({ d, items, total }) {
  const month = date(d, { month: 'long' })
  if (!items.length) return t('{month}: no transactions', { month })
  const parts =
    items.length > 4
      ? t('{n} transactions', { n: items.length }) + ' · '
      : items.length > 1
        ? items.map((item) => fmt(Math.abs(item.amount))).join(' + ') + ' = '
        : ''
  return month + ': ' + parts + fmt(total)
}
function monthChart(data, { income, first, selected, others }) {
  // Income mostly comes once a month. Until then the current month would only lower the average.
  const waiting = income && !data.at(-1).total
  // The average of a single month would only repeat its bar.
  const months = data.length - first - (waiting ? 1 : 0)
  const average = months > 1 && data.reduce((n, m) => n + m.total, 0) / months
  const max = Math.max(...data.map((m) => m.total))
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(max / 4)))
  const step = [1, 2, 2.5, 5, 10]
    .map((n) => unit * n)
    .find((n) => Number.isInteger(n) && n * 4 >= max)
  const ticks = Math.ceil(max / step)
  const height = (n) => (100 * n) / (ticks * step) + '%'
  const grid = Array.from(
    { length: ticks + 1 },
    (_, i) =>
      '<div style="bottom:' +
      height(i * step) +
      '"><span>' +
      scaleMoney(i * step) +
      '</span></div>',
  ).join('')
  const columns = data
    .map((m, i) => {
      const { d, total } = m
      const detail = esc(monthDetail(m))
      return (
        '<span role="button" tabindex="0" aria-pressed="' +
        (i === selected) +
        '" aria-label="' +
        detail +
        '" data-detail="' +
        detail +
        '"><i style="height:' +
        height(total) +
        '"></i><small>' +
        date(d, { month: 'short' }).slice(0, 1) +
        (d.slice(5, 7) === '01' ? '<br>' + d.slice(0, 4) : '') +
        '</small></span>'
      )
    })
    .join('')
  return (
    '<div class="txBox merchantTrend"><div class="trendLine"><b>' +
    (income ? t('Income per month') : t('Spending per month')) +
    '</b>' +
    (average
      ? '<small>' +
        t('Ø {amount} since {month}', {
          amount: fmt(Math.round(average)),
          month: date(data[first].d, { month: 'long' }),
        }) +
        '</small>'
      : '') +
    '</div><div class="txBars' +
    (selected >= 0 ? ' chosen' : '') +
    '">' +
    grid +
    (average ? '<div class="txAverage" style="bottom:' + height(average) + '"></div>' : '') +
    columns +
    '</div><div class="trendLine"><b class="txMonth" aria-live="polite">' +
    esc(selected >= 0 ? monthDetail(data[selected]) : t('Tap a month to see its transactions.')) +
    '</b>' +
    others +
    '</div></div>'
  )
}

// What this partner paid or got over twelve months, in the direction of this booking. Without
// anything to draw only the way to the other bookings is left, and transfers have neither.
export function merchantHistory(r) {
  if (r.transfer) return {}
  const same = ofPartner(payeeName(r, app.data))
  const income = r.amount > 0
  const matches = app.data.rows.filter((item) => !item.transfer && isListed(item) && same(item))
  const data = Array.from({ length: 12 }, (_, i) => {
    const d = month(app.today, i - 11, 1)
    const items = matches.filter(
      (item) => item.date.startsWith(d.slice(0, 7)) && (income ? item.amount > 0 : item.amount < 0),
    )
    return { d, items, total: Math.abs(sum(items)) }
  })
  const first = data.findIndex((m) => m.total)
  // The month of the opened booking is selected, so its bar explains itself.
  const selected = data.findIndex((m) => m.items.includes(r))
  const others =
    matches.length > 1
      ? btn('merchantHistory', t('All {n} transactions', { n: matches.length }), 'link')
      : '<small>' + t('Only transaction') + '</small>'
  return first < 0 || app.hidden
    ? { others }
    : { chart: monthChart(data, { income, first, selected, others }) }
}
// A tap or a key on a bar shows what it is made of.
export function wireChart() {
  const bars = dialog.querySelector('.txBars')
  if (!bars) return
  const choose = (bar) => {
    if (!bar?.dataset.detail) return
    for (const other of bars.children)
      if (other.dataset.detail) other.setAttribute('aria-pressed', other === bar)
    bars.classList.add('chosen')
    dialog.querySelector('.txMonth').textContent = bar.dataset.detail
  }
  bars.onclick = (e) => choose(e.target.closest('[data-detail]'))
  bars.onkeydown = (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    choose(e.target.closest('[data-detail]'))
  }
}
