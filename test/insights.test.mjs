import test from 'node:test'
import assert from 'node:assert/strict'
import {
  budgetStatus,
  categoryComparison,
  categoryTrend,
  changeLabel,
  emergencyFund,
  fixedCosts,
  groupCategories,
  insightBase,
  month,
  paymentContracts,
  periodStatement,
  prepare,
  savingsHistory,
  unusual,
  yearReview,
} from '../shared/engine.mjs'
import { bankDay } from '../shared/dates.mjs'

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
test('A contract that is still due already counts as spent', () => {
  const rows = household().filter(([date, name]) => date !== '2026-12-03' || name === 'REWE')
  const b = base(state(rows), '2026-12-02')
  const home = categoryComparison(b).groups.find((g) => g.name === 'Wohnen')
  assert.deepEqual([home.amount, home.due, home.entries.length], [100000, 100000, 0])
  assert.equal(home.usual, 100000)
  assert.equal(home.delta, 0)
  assert.equal(categoryTrend(b, 'Wohnen').at(-1).total, 100000)
})
test('One large purchase does not shift what is usual', () => {
  const s = state([...household(), ['2026-10-10', 'Trattoria', -90000, food]])
  const { groups, total } = categoryComparison(base(s))
  assert.ok(groups.find((g) => g.name === 'Essen & Trinken').usual < 16100)
  assert.ok(total.usual < 116100, String(total.usual))
})
test('A yearly bill is no surprise, a higher price is', () => {
  const s = state([
    ...household(24),
    ['2024-12-10', 'Musterversicherung', -20000, { cat: 'Versicherungen' }],
    ['2025-12-10', 'Musterversicherung', -20000, { cat: 'Versicherungen' }],
    ['2026-12-10', 'Musterversicherung', -23000, { cat: 'Versicherungen' }],
  ])
  const b = base(s)
  assert.ok(b.active.some((c) => c.name === 'Musterversicherung' && c.interval === 12))
  const insurance = categoryComparison(b).groups.find((g) => g.name === 'Versicherungen')
  assert.deepEqual([insurance.amount, insurance.usual, insurance.delta], [23000, 20000, 3000])
})
test('After a single lower debit the usual price is still the usual one', () => {
  const cat = 'Versicherungen'
  const paid = (...amounts) =>
    amounts.map((n, i) => [
      month('2026-12-10', i - amounts.length),
      'Musterversicherung',
      n,
      { cat },
    ])
  const insurance = (rows, day) => {
    const { groups } = categoryComparison(base(state([...household(), ...rows]), day))
    const { amount, due, usual, delta } = groups.find((g) => g.name === cat)
    return [amount, due, usual, delta]
  }
  const rows = paid(-2000, -2000, -2000, -1500)
  assert.deepEqual(insurance(rows, '2026-12-04'), [2000, 2000, 2000, 0])
  const booked = (n) => ['2026-12-10', 'Musterversicherung', n, { cat }]
  assert.deepEqual(insurance([...rows, booked(-2000)]), [2000, 0, 2000, 0])
  assert.deepEqual(insurance([...rows, booked(-2300)]), [2300, 0, 2000, 300])
  assert.deepEqual(insurance([...rows, booked(-1500)]), [1500, 0, 2000, -500])
  // The second one in a row is the new price.
  const lower = paid(-2000, -2000, -1500, -1500)
  assert.deepEqual(insurance([...lower, booked(-1500)]), [1500, 0, 1500, 0])
})
test('Statement and categories name the same spending in every period', () => {
  const s = state(
    [
      ...household(),
      ['2026-12-10', 'Trattoria', -5000, food],
      ['2026-12-11', 'Fondssparen', -7000, { cat: 'Fonds' }],
      ['2026-11-11', 'Sparplan', -8000, { cat: 'Sparen' }],
    ],
    { labels: { Fonds: { parent: 'Sparen' } } },
  )
  const hold = { account: 'main', name: 'Bistro', pending: true, status: 'PDNG', amount: -1250 }
  s.accounts[0].pending = [
    { ...hold, date: '2026-12-16', purchaseDate: '2026-12-14' },
    { ...hold, date: '2026-12-16', purchaseDate: '2026-11-30', amount: -900 },
  ]
  // Before the rent is paid on the 3rd as well as after it.
  for (const d of ['2026-12-02', today]) {
    const b = base(s, d)
    for (const offset of [0, -1, -2]) {
      const statement = periodStatement(b, offset)
      const { groups, total } = categoryComparison(b, offset)
      const label = d + ' ' + offset
      assert.equal(statement.spent, total.amount, label)
      assert.equal(
        groups.reduce((n, g) => n + g.amount, 0),
        total.amount,
        label,
      )
      assert.equal(statement.left, statement.income - statement.spent - statement.saved, label)
      // The course of each category names the same amount and the same bookings.
      for (const g of groups) {
        const { total, entries } = categoryTrend(b, g.name).find((p) => p.offset === offset)
        assert.deepEqual([total, entries.length], [g.amount, g.entries.length], label + g.name)
      }
      // The categories of the other spending hold each of its bookings once.
      const { other } = statement.groups
      const parts = groupCategories(b, other)
      for (const state of ['booked', 'pending', 'expected']) {
        const rows = parts.flatMap((p) => p[state])
        assert.equal(rows.length, other[state].length, label)
        assert.deepEqual(new Set(rows), new Set(other[state]), label)
      }
    }
  }
  const b = base(s)
  assert.equal(periodStatement(b).saved, 7000)
  assert.equal(periodStatement(b).left, b.now.free)
  assert.equal(periodStatement(b, -1).saved, 8000)
})
test('Other spending is split into its main categories, the largest first', () => {
  const s = state(
    [
      ...household(1),
      ['2026-12-04', 'Trattoria', -4000, food],
      ['2026-12-06', 'Musikhaus Muster', -12500, { cat: 'Instrumente' }],
      ['2026-12-07', 'Testladen', -9000, { cat: 'Elektronik' }],
      ['2026-12-08', 'Testladen', -4500, { cat: 'Lifestyle' }],
      ['2026-12-09', 'Erstattung', 2000],
      ['2026-12-10', 'Fondssparen', -7000, { cat: 'Sparen' }],
      ['2026-11-30', 'Testladen', -800, { cat: 'Elektronik' }],
    ],
    { labels: { Instrumente: { parent: 'Freizeit' } } },
  )
  const hold = {
    account: 'main',
    name: 'Bistro',
    pending: true,
    status: 'PDNG',
    cat: 'Restaurants',
  }
  s.accounts[0].pending = [{ ...hold, date: '2026-12-16', amount: -1250 }]
  const b = base(s)
  const names = (list) => list.map((r) => r.name).sort()
  const { other } = periodStatement(b).groups
  assert.deepEqual(
    groupCategories(b, other).map((p) => [p.name, names(p.booked), names(p.pending)]),
    [
      ['Wohnen', ['Wohnungsmiete'], []],
      ['Essen & Trinken', ['REWE', 'Trattoria'], ['Bistro']],
      ['Lifestyle', ['Testladen', 'Testladen'], []],
      ['Freizeit', ['Musikhaus Muster'], []],
    ],
  )
  assert.deepEqual(groupCategories(b, periodStatement(b, -5).groups.other), [])
})
test('Bookings and reservations of 0.00 are in no group of the statement', () => {
  const s = state([
    ['2026-12-03', 'Kiosk', -500],
    ['2026-12-04', 'Musterbank', 0],
    ['2026-12-05', 'Testshop', 0, { transfer: true }],
  ])
  const hold = { account: 'main', pending: true, status: 'PDNG', date: '2026-12-16' }
  s.accounts[0].pending = [
    { ...hold, name: 'Testshop', amount: 0 },
    { ...hold, name: 'Bistro', amount: -1250 },
  ]
  const { groups } = periodStatement(base(s))
  const names = Object.values(groups).map(({ booked, pending, expected }) =>
    [booked, pending, expected].flat().map((r) => r.name),
  )
  assert.deepEqual(names, [[], [], [], ['Kiosk', 'Bistro'], []])
})
test('A group of the statement can be split by another rule as well', () => {
  const s = state(
    [
      ['2026-12-03', 'Musterbank', -15000, { cat: 'Sparen' }],
      ['2026-12-10', 'Testdepot', -20000, { cat: 'Fonds' }],
      ['2026-12-12', 'Musterbank', -9000, { cat: 'Sparen' }],
      ['2026-12-14', 'Goldhaus Muster', -3000, { cat: 'Fonds' }],
    ],
    { labels: { Fonds: { parent: 'Sparen' } } },
  )
  const hold = { account: 'main', name: 'Musterbank', pending: true, status: 'PDNG', cat: 'Sparen' }
  s.accounts[0].pending = [{ ...hold, date: '2026-12-16', amount: -1000 }]
  const b = base(s)
  const { savings } = periodStatement(b).groups
  const split = (rule) =>
    groupCategories(b, savings, rule).map((p) => [
      p.name,
      ...['booked', 'pending'].map((state) => p[state].map((r) => r.amount / 100).sort()),
    ])
  assert.deepEqual(split(), [['Sparen', [-150, -200, -30, -90], [-10]]])
  assert.deepEqual(
    split((cat, r) => (cat === 'Fonds' ? cat : r.name)),
    [
      ['Musterbank', [-150, -90], [-10]],
      ['Fonds', [-200, -30], []],
    ],
  )
})
test('Pay cycles in a row carry the names of consecutive months', () => {
  const cycles = (days) => {
    const rows = days.map((date) => [date, 'Gehalt Studio', 300000])
    return base(state(rows, { availableUntil: 'salary' }), days.at(-1))
  }
  const names = (days) => {
    const { at } = cycles(days)
    return days.map((_, i) => at(i + 1 - days.length).month.slice(0, 7))
  }
  // Weekends and holidays move the salary, short months the end of the cycle.
  for (let payday = 1; payday <= 31; payday++)
    for (const direction of [-1, 1]) {
      const nominal = Array.from({ length: 14 }, (_, i) => month('2025-10-01', i, payday))
      const found = names(nominal.map((d) => bankDay(d, direction)))
      const expected = nominal.map((_, i) => month(found[0] + '-01', i).slice(0, 7))
      assert.deepEqual(found, expected, 'salary on the ' + payday + ', moved by ' + direction)
    }
  // Most of the cycle falls in the month it is named after.
  assert.deepEqual(names(['2026-08-03', '2026-09-01']), ['2026-08', '2026-09'])
  assert.deepEqual(names(['2026-08-14', '2026-09-15']), ['2026-08', '2026-09'])
  assert.deepEqual(names(['2026-08-20', '2026-09-18']), ['2026-09', '2026-10'])
  assert.deepEqual(names(['2026-08-31', '2026-09-30']), ['2026-09', '2026-10'])
  // The names go on when the next employer pays on another day.
  const moved = ['2026-07-28', '2026-08-28', '2026-09-15', '2026-10-15', '2026-11-13']
  assert.deepEqual(names(moved), ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12'])
  // Two salaries in one month make two cycles of that month.
  const halves = ['2026-09-01', '2026-09-15', '2026-10-01', '2026-10-15', '2026-11-02']
  assert.deepEqual(names(halves), ['2026-09', '2026-09', '2026-10', '2026-10', '2026-11'])
  // Before the first known salary the names go back one by one.
  const { at } = cycles(['2026-10-16', '2026-11-16'])
  assert.deepEqual(
    [0, -1, -2, -3, -4].map((offset) => at(offset).month),
    ['2026-11-01', '2026-10-01', '2026-09-01', '2026-08-01', '2026-07-01'],
  )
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
  // It is taken off before it is paid.
  const early = state(household().slice(4), { budgets: { Wohnen: 90000 } })
  const [home] = budgetStatus(base(early, '2026-12-02'))
  assert.deepEqual([home.spent, home.due], [100000, 100000])
})
test('A renamed category keeps its budget', () => {
  const s = state([], { labels: { Hobby: { parent: '' } }, budgets: { Hobby: 5000 } })
  changeLabel(s, 'Hobby', 'Basteln', { parent: '' })
  assert.deepEqual({ ...s.budgets }, { Basteln: 5000 })
})
test('The savings rate leaves out savings plans and single large purchases', () => {
  const rows = []
  for (const m of ['09', '10', '11', '12'])
    rows.push(
      ['2026-' + m + '-01', 'Gehalt Studio', 200000],
      ['2026-' + m + '-02', 'Einkauf', -120000, { cat: 'Shopping' }],
      ['2026-' + m + '-03', 'Depot', -20000, { cat: 'Sparen' }],
      ['2026-' + m + '-04', 'Umbuchung', -30000, { cat: 'Umbuchung' }],
      ['2026-' + m + '-04', 'Umbuchung', 30000, { cat: 'Umbuchung', account: 'save' }],
    )
  const { periods, rate } = savingsHistory(base(state(rows)))
  assert.deepEqual(
    periods.map((p) => [p.start, p.kept, p.rate]),
    ['2026-09-01', '2026-10-01', '2026-11-01'].map((start) => [start, 80000, 0.4]),
  )
  assert.equal(rate, 0.4)
  rows.push(['2026-10-20', 'Autohaus', -900000, { cat: 'Shopping' }])
  assert.equal(savingsHistory(base(state(rows))).rate, 0.4)
})
test('Fixed costs show their course and price increases per year', () => {
  const rows = household()
  for (let i = 0; i < 12; i++)
    rows.push(
      [month(today, -i, 7), 'Netflix', i < 3 ? -1799 : -1399, { note: 'Abo' }],
      // Neither a larger savings plan nor a changing exchange rate is a price increase.
      [month(today, -i, 9), 'Depot', i < 3 ? -20000 : -15000, { cat: 'Sparen' }],
      [month(today, -i, 11), 'Hosting Inc', -1000 - 7 * ((13 - i) % 12), { cat: 'Streaming' }],
    )
  const { total, yearly, savings, months, raised, share } = fixedCosts(base(state(rows)))
  assert.equal(total, 101799 + 20000 + 1007)
  assert.equal(yearly, total * 12)
  assert.equal(savings, 20000)
  assert.equal(months.at(-1).total, total)
  assert.equal(months.find((m) => m.start === '2026-06-01').total, 101399 + 15000 + 1049)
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
    ['2026-12-09', 'Kiosk Neu', -300],
    // PayPal collects for many merchants, so its usual amount means nothing.
    ...['03', '04', '05', '06', '07'].map((m) => ['2026-' + m + '-13', 'PayPal', -1000 - +m]),
    ['2026-12-13', 'PayPal', -30000],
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
    ['2026-07-07', 'Reisebüro', -150000, { cat: 'Urlaub' }],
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
test('The emergency fund aims at three regular monthly incomes on all accounts', () => {
  const rows = household()
  rows.push(['2026-11-10', 'Gehalt Studio Bonus', 250000], ['2026-10-10', 'Kleinanzeigen', 40000])
  const fund = emergencyFund(base(state(rows)))
  // A single bonus and a private sale leave the monthly income unchanged.
  assert.equal(fund.income, 300000)
  assert.equal(fund.target, 900000)
  assert.equal(fund.saved, 550000)
  assert.equal(fund.missing, 350000)
  assert.equal(fund.selected, false)
  const own = emergencyFund(base(state(rows, { reserve: { accounts: ['save', 'gone'] } })))
  assert.equal(own.saved, 450000)
  assert.equal(own.share, 0.5)
  assert.equal(own.monthsLeft, null)
  assert.deepEqual(
    own.accounts.map((a) => a.id),
    ['save'],
  )
})
test('The target of the emergency fund is rounded up to the next 500 euros', () => {
  const target = (salary) => {
    const rows = Array.from({ length: 6 }, (_, i) => [month(today, -i, 1), 'Gehalt Studio', salary])
    return emergencyFund(base(state(rows))).target
  }
  assert.equal(target(241234), 750000)
  assert.equal(target(250000), 750000)
  assert.equal(target(250001), 800000)
})
test('Without any booking every evaluation stays empty', () => {
  const b = base(state([]))
  assert.deepEqual(categoryComparison(b).groups, [])
  assert.equal(periodStatement(b).left, 0)
  assert.equal(savingsHistory(b).rate, null)
  assert.equal(fixedCosts(b).total, 0)
  assert.equal(emergencyFund(b).target, 0)
  assert.equal(yearReview(b, 2026).priciest, null)
  assert.deepEqual(unusual(b).high, [])
})
