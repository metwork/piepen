import test from 'node:test'
import assert from 'node:assert/strict'
import {
  budgetStatus,
  categoryComparison,
  categoryTrend,
  changeLabel,
  emergencyFund,
  fixedCosts,
  insightBase,
  month,
  paymentContracts,
  prepare,
  savingsHistory,
  unusual,
  yearReview,
} from '../shared/engine.mjs'

const today = '2026-12-15'
const account = (id, kind, balance) => ({ id, name: id, kind, balance })
function state(rows, extra = {}) {
  return prepare({
    accounts: [account('main', 'Girokonto', 100000), account('save', 'Sparkonto', 450000)],
    cycles: {},
    tags: {},
    availableUntil: 'month',
    rows: rows.map(([date, name, amount, more]) => ({
      date,
      name,
      amount,
      account: 'main',
      ...more,
    })),
    ...extra,
  })
}
const base = (s, d = today) => insightBase(s, d, paymentContracts(s, d))
// Salary and rent every month, groceries on the 5th and the 20th.
function household(months = 12) {
  const rows = []
  for (let i = 0; i < months; i++) {
    const m = month(today, -i, 1).slice(0, 8)
    rows.push([m + '01', 'Gehalt Studio', 300000], [m + '03', 'Wohnungsmiete', -100000])
    rows.push([m + '05', 'REWE', -10000 - i])
    if (i) rows.push([m + '20', 'EDEKA', -6000 - 7 * i])
  }
  return rows
}
const food = { cat: 'Restaurants' }

test('A category is compared with the usual amount by the same day', () => {
  const s = state([...household(), ['2026-12-10', 'Trattoria', -5000, food]])
  const { groups, periods, uneven } = categoryComparison(base(s))
  assert.equal(periods, 6)
  assert.equal(uneven, false)
  const eating = groups.find((g) => g.name === 'Essen & Trinken')
  assert.equal(eating.amount, 15000)
  // The purchases on the 20th belong to the whole period, not to the first 15 days.
  assert.ok(eating.usual > 16000 && eating.usual < 16100, String(eating.usual))
  assert.ok(eating.pace > 10000 && eating.pace < 10010, String(eating.pace))
  assert.equal(eating.delta, eating.amount - eating.pace)
  assert.deepEqual(eating.children.map((c) => c.name).sort(), ['Lebensmittel', 'Restaurants'])
  assert.equal(groups.find((g) => g.name === 'Wohnen').delta, 0)
  // A finished period compares whole periods.
  const past = categoryComparison(base(s), -1).groups.find((g) => g.name === 'Essen & Trinken')
  assert.equal(past.pace, past.usual)
  const trend = categoryTrend(base(s), 'Restaurants')
  assert.deepEqual(
    trend.map((p) => p.total),
    [0, 0, 0, 0, 0, 5000],
  )
})
test('A contract that is still due does not look like a saving', () => {
  const rows = household().filter(([date, name]) => date !== '2026-12-03' || name === 'REWE')
  const s = state(rows)
  const home = categoryComparison(base(s, '2026-12-02')).groups.find((g) => g.name === 'Wohnen')
  assert.equal(home.amount, 0)
  assert.equal(home.usual, 100000)
  assert.equal(home.delta, 0)
})
test('An account with a short history does not make earlier periods look cheap', () => {
  const rows = household()
  for (const d of ['10-01', '10-15', '11-02', '11-15', '12-02', '12-10'])
    rows.push(['2026-' + d, 'Trattoria', -9000, { ...food, account: 'card' }])
  const s = state(rows, {
    accounts: [account('main', 'Girokonto', 0), account('card', 'Girokonto', 0)],
  })
  const { periods, uneven, groups } = categoryComparison(base(s))
  assert.equal(periods, 2)
  assert.equal(uneven, false)
  const eating = groups.find((g) => g.name === 'Essen & Trinken')
  assert.equal(eating.children.find((c) => c.name === 'Restaurants').usual, 18000)
})
test('Budgets cover subcategories and name the day they run out', () => {
  const s = state([...household(), ['2026-12-10', 'Trattoria', -5000, food]], {
    budgets: { 'Essen & Trinken': 20000, Restaurants: 4000, Wohnen: 120000 },
  })
  const status = Object.fromEntries(budgetStatus(base(s)).map((b) => [b.name, b]))
  assert.equal(status.Restaurants.spent, 5000)
  assert.equal(status.Restaurants.until, null)
  assert.equal(status['Essen & Trinken'].spent, 15000)
  // 150 € in 15 days: another 50 € last five days, the sixth exceeds the limit.
  assert.equal(status['Essen & Trinken'].until, '2026-12-21')
  assert.equal(status['Essen & Trinken'].projected, 31000)
  // The rent is a contract, so it is not extrapolated.
  assert.equal(status.Wohnen.projected, 100000)
  assert.equal(status.Wohnen.until, null)
})
test('A renamed category keeps its budget', () => {
  const s = state([], { labels: { Hobby: { parent: '' } }, budgets: { Hobby: 5000 } })
  changeLabel(s, 'Hobby', 'Basteln', { parent: '' })
  assert.deepEqual({ ...s.budgets }, { Basteln: 5000 })
})
test('The savings rate leaves out savings plans and names what was put aside', () => {
  const rows = []
  for (const m of ['09', '10', '11', '12'])
    rows.push(
      ['2026-' + m + '-01', 'Gehalt Studio', 200000],
      ['2026-' + m + '-02', 'Einkauf', -120000, { cat: 'Shopping' }],
      ['2026-' + m + '-03', 'Depot', -20000, { cat: 'Sparen' }],
      ['2026-' + m + '-04', 'Umbuchung', -30000, { cat: 'Umbuchung' }],
      ['2026-' + m + '-04', 'Umbuchung', 30000, { cat: 'Umbuchung', account: 'save' }],
    )
  const { periods, rate, current } = savingsHistory(base(state(rows)))
  assert.equal(periods.length, 3)
  assert.equal(rate, 0.4)
  assert.equal(periods[0].aside, 50000)
  assert.equal(current.start, '2026-12-01')
})
test('Fixed costs show their course and price increases per year', () => {
  const rows = household()
  for (let i = 0; i < 12; i++)
    rows.push([month(today, -i, 7), 'Netflix', i < 3 ? -1799 : -1399, { note: 'Abo' }])
  const { total, yearly, months, raised, share } = fixedCosts(base(state(rows)))
  assert.equal(total, 101799)
  assert.equal(yearly, 101799 * 12)
  assert.equal(months.at(-1).total, total)
  assert.equal(months.find((m) => m.start === '2026-06-01').total, 101399)
  assert.equal(raised.length, 1)
  assert.equal(raised[0].yearly, 4800)
  assert.equal(raised[0].since, '2026-10-07')
  assert.ok(Math.abs(share - total / 300000) < 1e-9)
})
test('High amounts, double debits and new merchants stand out', () => {
  const s = state([
    ...household(),
    ...['03', '04', '05', '06', '07'].map((m) => ['2026-' + m + '-11', 'Aral', -5000 - +m]),
    ['2026-12-11', 'Aral', -21000],
    ['2026-12-08', 'Buchhandlung Neu', -4500],
    ['2026-12-09', 'Buchhandlung Neu', -4500],
  ])
  const { high, doubled, fresh, known } = unusual(base(s))
  assert.deepEqual(
    high.map((h) => [h.r.name, h.partner]),
    [['Aral', true]],
  )
  assert.equal(doubled.length, 1)
  assert.equal(doubled[0][0].date, '2026-12-09')
  assert.equal(known, true)
  assert.deepEqual(
    fresh.map((f) => [f.rows.length, f.total]),
    [[2, 9000]],
  )
  // Every merchant is new to a short history, so none is listed.
  assert.equal(unusual(base(state(household(2)))).known, false)
})
test('The year in review compares the same days of the year before', () => {
  const s = state([
    ...household(24),
    ['2026-07-07', 'Reisebüro', -150000, { cat: 'Reisen' }],
    ['2025-12-20', 'Trattoria', -7000, food],
  ])
  const review = yearReview(base(s), 2026)
  assert.equal(review.from, null)
  assert.equal(review.comparable, true)
  assert.equal(review.income, 12 * 300000)
  assert.equal(review.priciest.start, '2026-07-01')
  assert.equal(review.largest[0].name, 'Reisebüro')
  assert.equal(
    review.categories.reduce((n, c) => n + c.total, 0),
    review.spent,
  )
  // The booking after 15 December 2025 is not part of the comparison.
  assert.equal(
    review.categories.reduce((n, c) => n + c.previous, 0),
    review.previous,
  )
  const last = yearReview(base(s), 2025)
  assert.equal(last.end, '2025-12-31')
  assert.equal(last.comparable, false)
})
test('The emergency fund aims at three regular monthly incomes', () => {
  const rows = household()
  rows.push(['2026-11-10', 'Gehalt Studio Bonus', 250000], ['2026-10-10', 'Kleinanzeigen', 40000])
  const fund = emergencyFund(base(state(rows)))
  // A single bonus and a private sale leave the monthly income unchanged.
  assert.equal(fund.income, 300000)
  assert.equal(fund.target, 900000)
  assert.equal(fund.saved, 450000)
  assert.equal(fund.share, 0.5)
  assert.equal(fund.monthsLeft, null)
  const both = emergencyFund(base(state(rows, { reserve: { accounts: ['main', 'save', 'gone'] } })))
  assert.equal(both.saved, 550000)
  assert.deepEqual(
    both.accounts.map((a) => a.id),
    ['main', 'save'],
  )
})
test('Without any booking every evaluation stays empty', () => {
  const b = base(state([]))
  assert.deepEqual(categoryComparison(b).groups, [])
  assert.equal(savingsHistory(b).rate, null)
  assert.equal(fixedCosts(b).total, 0)
  assert.equal(emergencyFund(b).target, 0)
  assert.equal(yearReview(b, 2026).priciest, null)
  assert.deepEqual(unusual(b).high, [])
})
