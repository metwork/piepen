// The course of the balance: the chart with the payments of each day and its small picture for the
// start page.
import { categoryName } from '../../shared/category-names.mjs'
import { coverage, day, sum } from '../../shared/engine.mjs'
import { t } from '../../shared/language.mjs'
import { $, amountTag, date, esc, fmt, scaleMoney } from './dom.mjs'
import { shopTitle } from './shops.mjs'
import { app } from './state.mjs'

// The balance per day: the past worked back from the bookings, today and the forecast.
function dailyBalances({ balance, rows }, past, points) {
  const totals = new Map()
  for (const r of rows) {
    // The balance of today contains what the bank has booked for a later day.
    const d = r.date > app.today ? app.today : r.date
    totals.set(d, (totals.get(d) || 0) + r.amount)
  }
  const data = [{ date: app.today, balance }]
  for (let i = 0; i < past; i++) {
    const p = data[0]
    data.unshift({ date: day(p.date, -1), balance: p.balance - (totals.get(p.date) || 0) })
  }
  return [...data, ...points]
}

// The same course as a small picture without a scale.
export function sparkline(dataSet, past, points) {
  const data = dailyBalances(dataSet, past, points)
  const values = data.map((p) => p.balance)
  const [min, max] = [Math.min(...values), Math.max(...values)]
  const x = (i) => (100 * i) / (data.length - 1)
  const y = (i) => (max === min ? 50 : 92 - (84 * (values[i] - min)) / (max - min))
  const line = (from, to, color, dash = '') =>
    '<path d="M' +
    Array.from({ length: to - from + 1 }, (_, i) =>
      [x(from + i), y(from + i)].map((v) => v.toFixed(1)).join(' '),
    ).join(' L') +
    '" stroke="var(' +
    color +
    ')" vector-effect="non-scaling-stroke"' +
    dash +
    '/>'
  return (
    '<span class="sparkline" aria-hidden="true">' +
    '<svg viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" stroke-width="2">' +
    line(past, data.length - 1, '--forecast', ' stroke-dasharray="5 4"') +
    line(0, past, '--history') +
    '</svg><i style="left:' +
    x(past) +
    '%;top:' +
    y(past) +
    '%"></i></span>'
  )
}

// The balance over half of the chosen days before today and all of them after it.
export function chart(n, dataSet, points) {
  const past = Math.round(n / 2)
  const data = dailyBalances(dataSet, past, points)
  const end = data.length - 1
  const bounds = data.flatMap((p) => [
    p.low ?? p.balance,
    p.high ?? p.balance,
    p.events ? p.low - sum(p.events) : p.balance,
  ])
  const min = Math.min(...bounds),
    max = Math.max(...bounds)
  const unit = 10 ** Math.floor(Math.log10(Math.max(1, (max - min) / 4)))
  const step = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12.5, 15, 20]
    .map((v) => Math.ceil(v * unit))
    .find((v) => Math.ceil(max / v) - Math.floor(min / v) <= 4)
  const top = Math.ceil(max / step) * step + (max === min ? 2 * step : 0)
  const x = (i) => (i / end) * 600,
    y = (v) => 14 + ((top - v) / step) * 44
  function path(start, finish, k = 'balance') {
    const value = (i) => data[i][k] ?? data[i].balance
    let d = 'M' + x(start) + ' ' + y(value(start))
    for (let i = start + 1; i <= finish; i++) {
      const event = sum(data[i].events || [])
      d += ' L' + x(i) + ' ' + y(value(i) - event)
      if (event) d += ' V' + y(value(i))
    }
    return d
  }
  const ticks = Array.from(
    { length: 5 },
    (_, i) =>
      '<small style="top:' +
      (14 + 44 * i) / 2.05 +
      '%">' +
      (app.hidden ? '•••' : scaleMoney(top - i * step)) +
      '</small><i style="top:' +
      (14 + 44 * i) / 2.05 +
      '%"></i>',
  ).join('')
  const line = (d, attr = '') =>
    '<path d="' +
    d +
    '" stroke="var(' +
    (attr ? '--forecast' : '--history') +
    ')" stroke-width="2.5" vector-effect="non-scaling-stroke" fill="none" ' +
    attr +
    '/>'
  const times = Array.from({ length: 6 }, (_, i) => Math.round((i * end) / 5)).filter(
    (i) => !past || Math.abs(i - past) > end * 0.09,
  )
  if (past) times.push(past)
  times.sort((a, b) => a - b)
  const label = (i) =>
    '<em style="left:' +
    (i / end) * 100 +
    '%" class="' +
    (i === past ? 'blue' : i === end ? 'end' : '') +
    '">' +
    (i === past ? t('Today') : date(data[i].date)) +
    '</em>'
  const band =
    path(past, end, 'high') +
    points
      .slice()
      .reverse()
      .map((p, j) => ' L' + x(end - j) + ' ' + y(p.low) + ' V' + y(p.low - sum(p.events)))
      .join('') +
    ' Z'
  const payday = points.find((p) => p.events.some((e) => e.salary))
  const lowest = coverage(dataSet.balance, points).low
  const markers = data
    .map((p, i) => {
      if (!p.events && i !== past) return ''
      const pos = ' style="left:' + (i / end) * 100 + '%;top:' + y(p.balance) / 2.05 + '%"'
      const dot = (kind, title) =>
        '<span class="mark ' + kind + '" title="' + title + '"' + pos + '></span>'
      return (
        (p.events?.some((e) => e.amount < 0) ? dot('debit', t('Expense')) : '') +
        (p.events?.some((e) => e.amount > 0)
          ? dot(
              p === payday ? 'payday' : 'credit',
              p === payday ? t('Next salary') : t('Income|one payment'),
            )
          : '') +
        (lowest === p || (!lowest.date && i === past) ? dot('bottom', t('Lowest balance')) : '')
      )
    })
    .join('')
  window.graph = data
  return (
    '<div class="graph" tabindex="0" role="slider" aria-label="' +
    t('Balance per day') +
    '" aria-valuemin="0" aria-valuemax="' +
    end +
    '" aria-valuenow="' +
    past +
    '">' +
    ticks +
    '<svg viewBox="0 0 600 205" preserveAspectRatio="none" aria-hidden="true"><path d="' +
    band +
    '" fill="var(--forecast)" opacity=".17"/>' +
    line(path(0, past)) +
    line(path(past, end), 'stroke-dasharray="6 5"') +
    '</svg><div class="today" style="left:' +
    (past / end) * 100 +
    '%"><b style="top:' +
    y(dataSet.balance) / 2.05 +
    '%"></b></div>' +
    markers +
    times.map(label).join('') +
    '<div class="pointer" hidden></div></div><div class="readout" aria-live="polite" hidden></div>'
  )
}

export function dayItems(p) {
  return (
    [...p.events, ...p.estimates]
      .map(
        (r, i) =>
          '<div class="dayitem"><span>' +
          esc(i < p.events.length ? shopTitle(r) : categoryName(r.name)) +
          ' <small>' +
          (i >= p.events.length
            ? t('estimated')
            : r.pending
              ? t('pending')
              : r.overdue
                ? t('overdue') + ' · ' + date(r.date)
                : r.date === app.today
                  ? t('due today')
                  : r.salary
                    ? t('salary')
                    : t('regular')) +
          '</small></span>' +
          amountTag(r.amount) +
          '</div>',
      )
      .join('') || '<p>' + t('No payments expected.') + '</p>'
  )
}

export function bindChart(g) {
  const data = window.graph,
    last = data.length - 1,
    readout = $('.readout'),
    pointer = $('.pointer')
  function show(index) {
    const i = Math.min(last, Math.max(0, index)),
      p = data[i]
    g.setAttribute('aria-valuenow', i)
    const title =
      (p.date === app.today
        ? t('Today')
        : date(p.date, { weekday: 'short', day: 'numeric', month: 'short' })) +
      ' · ' +
      fmt(p.balance)
    g.setAttribute('aria-valuetext', title)
    pointer.hidden = false
    pointer.style.left = (i / last) * 100 + '%'
    readout.hidden = false
    readout.innerHTML = '<strong>' + title + '</strong>' + (p.events ? dayItems(p) : '')
  }
  g.onpointermove = g.onpointerdown = (e) => {
    if (e.type === 'pointerdown') g.setPointerCapture(e.pointerId)
    show(Math.round(((e.clientX - g.getBoundingClientRect().left) / g.clientWidth) * last))
  }
  g.onkeydown = (e) => {
    if (e.key === 'Escape') {
      pointer.hidden = readout.hidden = true
      return
    }
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
    e.preventDefault()
    show(
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? last
          : +g.getAttribute('aria-valuenow') + (e.key === 'ArrowRight' ? 1 : -1),
    )
  }
}
