import { coverage, day, expenseGroups, forecast, sum } from '../../shared/engine.mjs'
import { labelText, paint } from './categories.mjs'
import { $, btn, date, esc, fmt, icon, pick, signed } from './dom.mjs'
import { app } from './state.mjs'

export function chart(n, futureOnly = false, dataSet = app.data, projectionData = null) {
  const past = futureOnly ? 0 : Math.round(n / 2)
  const { points } = projectionData || forecast(dataSet, app.today, n)
  const data = [{ date: app.today, balance: dataSet.balance }]
  const totals = new Map()
  for (const r of dataSet.rows) totals.set(r.date, (totals.get(r.date) || 0) + r.amount)
  for (let i = 0; i < past; i++) {
    const p = data[0]
    data.unshift({ date: day(p.date, -1), balance: p.balance - (totals.get(p.date) || 0) })
  }
  data.push(...points)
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
      (app.hidden
        ? '•••'
        : ((top - i * step) / 100).toLocaleString('de-DE', { maximumFractionDigits: 2 }) + ' €') +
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
    (i === past ? 'Heute' : date(data[i].date)) +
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
        (p.events?.some((e) => e.amount < 0) ? dot('debit', 'Ausgabe') : '') +
        (p.events?.some((e) => e.amount > 0)
          ? dot(p === payday ? 'payday' : 'credit', p === payday ? 'Nächstes Gehalt' : 'Einnahme')
          : '') +
        (lowest === p || (!lowest.date && i === past) ? dot('bottom', 'Tiefster Stand') : '')
      )
    })
    .join('')
  window.graph = data
  return (
    '<div class="graph" tabindex="0" role="slider" aria-label="Kontostand pro Tag" aria-valuemin="0" aria-valuemax="' +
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
          esc(r.name) +
          ' <small>' +
          (i >= p.events.length
            ? 'geschätzt'
            : r.pending
              ? 'vorgemerkt'
              : r.overdue
                ? 'überfällig · ' + date(r.date)
                : r.date === app.today
                  ? 'heute fällig'
                  : r.salary
                    ? 'Gehalt'
                    : 'regelmäßig') +
          '</small></span><b class="' +
          (r.amount > 0 ? 'green' : '') +
          '">' +
          (app.hidden ? fmt(0) : signed(r.amount)) +
          '</b></div>',
      )
      .join('') || '<p>Keine Zahlungen erwartet.</p>'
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
        ? 'Heute'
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

export function stats(n) {
  const rows = app.data.rows.filter((r) => !r.transfer && r.date > day(app.today, -n))
  const inc = sum(rows.filter((r) => r.amount > 0))
  return (
    '<div class="stats">' +
    [
      ['in', 'Einnahmen', inc],
      ['out', 'Ausgaben', inc - sum(rows)],
      ['Prognose', 'In ' + n + ' Tagen', forecast(app.data, app.today, n).points.at(-1).balance],
    ]
      .map(
        ([k, t, v]) =>
          '<div><i class="' +
          k +
          '">' +
          icon(k) +
          '</i><div>' +
          t +
          '<strong>' +
          fmt(v) +
          '</strong></div></div>',
      )
      .join('') +
    '</div>'
  )
}

export const periodsShown = { 0: '30 Tage', 1: '90 Tage', 2: '1 Jahr' }
export function donut() {
  app.expenseList = expenseGroups(app.data, app.today, [30, 90, 365][app.period])
  const total = sum(app.expenseList)
  let offset = 0
  const point = (t) =>
    [50 + 43 * Math.cos(t * 2 * Math.PI), 50 + 43 * Math.sin(t * 2 * Math.PI)].join(' ')
  const segments = app.expenseList
    .map(({ name, amount }, i) => {
      const fraction = amount / total
      const length = fraction - Math.min(0.006, fraction * 0.12)
      const d =
        'M' + point(offset) + ' A43 43 0 ' + (length > 0.5 ? 1 : 0) + ' 1 ' + point(offset + length)
      offset += fraction
      const shape =
        app.expenseList.length === 1 ? 'circle cx="50" cy="50" r="43"' : 'path d="' + d + '"'
      return (
        '<' +
        shape +
        ' data-act="expense-' +
        i +
        '" stroke="' +
        paint(name) +
        '" pathLength="100" />'
      )
    })
    .join('')
  const legend = app.expenseList
    .map(({ name, amount }, i) =>
      btn(
        'expense-' + i,
        '<i style="background:' +
          paint(name) +
          '"></i><span>' +
          esc(labelText(name)) +
          '</span><b>' +
          fmt(amount) +
          '</b>' +
          icon('right'),
        'legend',
      ),
    )
    .join('')
  return (
    '<section class="expenses"><div class="flex"><h2>Ausgaben</h2>' +
    pick('period', periodsShown, app.period) +
    '</div><div class="ring"><svg viewBox="0 0 100 100" fill="none" stroke-width="11" aria-hidden="true">' +
    segments +
    '</svg><div>Gesamt<strong>' +
    fmt(total) +
    '</strong></div></div><div class="legendList">' +
    (legend || '<p>Keine Ausgaben im Zeitraum.</p>') +
    '</div></section>'
  )
}
