import test from 'node:test'
import assert from 'node:assert/strict'
import { changes } from '../server/store.mjs'
import {
  beginContract,
  day,
  hideNews,
  insightBase,
  looseId,
  month,
  news,
  paymentContracts,
  prepare,
  setContract,
  setPaymentExcluded,
  special,
} from '../shared/engine.mjs'
import { mergeStates } from '../shared/merge.mjs'

const today = '2026-12-16'
const account = (id, balance, more) => ({ id, name: id, kind: 'Girokonto', balance, ...more })
const booking = ([date, name, amount, more]) => ({ date, name, amount, account: 'main', ...more })
const state = (rows, extra = {}) =>
  prepare({
    accounts: [account('main', 900000)],
    tags: {},
    cycles: {},
    plans: {},
    availableUntil: 'month',
    shopSchema: 10,
    rows: rows.map(booking),
    ...extra,
  })
const all = (s, date = today) => news(insightBase(s, date, paymentContracts(s, date)))
const only = (s, kind, date) => all(s, date).filter((x) => x.kind === kind)
// One payment a month, the newest first.
const monthly = (name, last, amounts, more) =>
  amounts.map((amount, i) => [month(last, -i), name, amount, more])
const salary = (months = 6) => monthly('Gehalt Studio', '2026-12-01', Array(months).fill(300000))
const saving = { cat: special.savings }
const fuel = { cat: 'Tanken & Laden' }

test('A contract that became more expensive is told with both prices', () => {
  const prices = (amounts, more) => {
    const s = state(monthly('Cloudspeicher Plus', '2026-12-05', amounts, more))
    return only(s, 'price').map(({ contract, r, old }) => [contract.name, -r.amount, old])
  }
  const name = 'Cloudspeicher Plus'
  assert.deepEqual(prices([-1699, -1399, -1399, -1399, -1399]), [[name, 1699, 1399]])
  assert.deepEqual(prices([-1498, -1399, -1399, -1399, -1399]), [], 'less than 1 €')
  // After a discount the old price is back, or a new one on top of it.
  assert.deepEqual(prices([-1699, -399, -1699, -1699, -1699]), [])
  assert.deepEqual(prices([-2299, -399, -1499, -1499, -1499, -1499]), [[name, 2299, 1499]])
  // What follows the usage changes every month. More than twice as much is worth a word.
  assert.deepEqual(prices([-5410, -4890, -5120, -4710, -5030]), [])
  assert.deepEqual(prices([-12000, -4890, -5120, -4710, -5030]), [[name, 12000, 5120]])
  assert.deepEqual(prices([-6000, -5000, -5000, -5000], saving), [])
  assert.deepEqual(prices([290000, 300000, 300000, 300000]), [], 'a lower income')
  // Exchange rates move by a few percent.
  const dollars = { note: 'Cloud 20,00 USD' }
  assert.deepEqual(prices([-2150, -2000, -2000, -2000], dollars), [])
  assert.deepEqual(prices([-2250, -2000, -2000, -2000], dollars), [[name, 2250, 2000]])
})
test('A price increase stays for 30 days or until the next debit', () => {
  const s = state(monthly('Cloudspeicher Plus', '2026-12-05', [-1699, -1399, -1399, -1399]))
  assert.equal(only(s, 'price', '2026-12-05').length, 1)
  assert.equal(only(s, 'price', '2027-01-03').length, 1)
  assert.equal(only(s, 'price', '2027-01-04').length, 0)
  s.rows.push(booking(['2026-12-28', 'Cloudspeicher Plus', -1699]))
  assert.equal(only(s, 'price', '2026-12-29').length, 0)
  // Whoever has canceled it knows.
  s.rows.pop()
  const [{ contract }] = only(s, 'price')
  s.cycles[contract.id] = 1
  s.plans[contract.id] = { end: '2026-12-31' }
  assert.equal(only(s, 'price').length, 0)
})

test('An unusually high expense names what is usual there', () => {
  const visits = (usual, amount, date = '2026-12-14') => [
    ...[70, 55, 41, 26].map((n) => [day(today, -n), 'Tankstelle Muster', usual - n]),
    [date, 'Tankstelle Muster', amount],
  ]
  const [item, ...others] = only(state(visits(-6000, -16100)), 'expense')
  assert.deepEqual([item.r.amount, others.length], [-16100, 0])
  assert.ok(Math.abs(item.usual - 6048) <= 1, String(item.usual))
  assert.equal(only(state(visits(-2000, -9900)), 'expense').length, 0, 'below 100 €')
  // Nobody needs to be told about it for longer than two weeks.
  assert.equal(only(state(visits(-6000, -16100, '2026-12-03')), 'expense').length, 1)
  assert.equal(only(state(visits(-6000, -16100, '2026-12-02')), 'expense').length, 0)
})
test('With nothing to compare an expense counts from 300 €, but savings and contracts never', () => {
  const single = (amount, more) =>
    only(state([['2026-12-14', 'Testladen', amount, more]]), 'expense')
  assert.deepEqual(
    single(-30000).map((x) => [x.r.amount, x.usual]),
    [[-30000, 0]],
  )
  assert.equal(single(-29999).length, 0)
  assert.equal(single(-90000, saving).length, 0)
  const rent = state(monthly('Vermieter Muster', '2026-12-14', [-90000, -90000, -90000]))
  assert.equal(only(rent, 'expense').length, 0)
  // Several purchases of the category show what is usual there, but not at this merchant.
  const purchases = Array.from({ length: 9 }, (_, i) => [
    day(today, -20 - 9 * i),
    'Cafe ' + 'ABCDEFGHI'[i],
    -3000 - i,
    { cat: 'Restaurants' },
  ])
  const dinner = ['2026-12-13', 'Cafe Muster', -15000, { cat: 'Restaurants' }]
  assert.deepEqual(
    only(state([...purchases, dinner]), 'expense').map((x) => [x.r.name, x.usual]),
    [['Cafe Muster', 0]],
  )
})

test('Two equal debits within three days are told once', () => {
  const twice = (amount) =>
    state([
      ['2026-12-14', 'Testladen', amount],
      ['2026-12-12', 'Testladen', amount],
    ])
  const [{ pair }, ...others] = all(twice(-4990))
  assert.deepEqual([pair.map((r) => r.date), others], [['2026-12-14', '2026-12-12'], []])
  assert.deepEqual(
    all(twice(-40000)).map((x) => x.kind),
    ['double'],
    'not as two high expenses as well',
  )
})

test('A missing debit is told after a week, once the bank has delivered since', () => {
  const rows = monthly('Stadtwerke Muster', '2026-11-08', [-4500, -4500, -4500])
  const missing = (date, transactionsAt) => {
    const s = state(rows, { accounts: [account('main', 900000, { transactionsAt })] })
    return only(s, 'missing', date).map((x) => x.contract.date)
  }
  assert.deepEqual(missing('2026-12-14'), [])
  assert.deepEqual(missing('2026-12-15'), ['2026-12-08'])
  assert.deepEqual(missing(today, '2026-12-15T05:00:00.000Z'), ['2026-12-08'])
  assert.deepEqual(missing(today, '2026-12-14T05:00:00.000Z'), [])
  assert.deepEqual(missing(today, null), [])
})

test('A contract is new for 30 days after Piepen recognized it', () => {
  const contract = (dates, extra) =>
    only(
      state(
        dates.map((date) => [date, 'Cloudspeicher Plus', -499]),
        extra,
      ),
      'contract',
    )
  const [item] = contract(['2026-12-14', '2026-11-14'])
  assert.deepEqual([item.contract.amount, item.contract.interval], [-499, 1])
  // Bookings that were there before would have told it earlier, as with a bank that is new.
  assert.equal(contract(['2026-12-14', '2026-11-14', '2026-10-14']).length, 0)
  // So would they if one payment has been left out since.
  const summer = ['2026-10-09', '2026-09-09', '2026-08-09', '2026-07-09']
  assert.equal(contract(['2026-12-09', ...summer]).length, 0)
  // Nobody is asked again.
  const recent = ['2026-12-14', '2026-11-17']
  assert.equal(contract(recent).length, 1)
  for (const answer of [1, 0])
    assert.equal(contract(recent, { cycles: { [item.contract.id]: answer } }).length, 0)
})

test('Contracts that somebody begins or enters are no news and leave the others alone', () => {
  const rows = [
    ...monthly('Musterwerk', '2026-12-02', [-2000, -2000, -2000, -2000]),
    ['2026-10-10', 'Musterwerk', -4500],
    ...monthly('Cloudspeicher Plus', '2026-12-14', [-499, -499]),
  ]
  const s = state(rows, { cycles: { 'musterwerk|-1': 1 } })
  const begun = s.rows.find((r) => r.amount === -4500)
  beginContract(s, looseId(s, begun, paymentContracts(s, today)), begun, 1, today)
  const plan = { name: 'Musterwerk', account: 'main', interval: 1, cat: '', title: 'Von Hand' }
  setContract(s, null, { ...plan, amount: -50000, start: '2026-10-15' })
  assert.deepEqual(
    only(s, 'contract').map(({ contract }) => contract.name),
    ['Cloudspeicher Plus'],
  )
})

test('A rare debit is announced two weeks ahead', () => {
  const insurance = (amount, dates = ['2025-12-28', '2024-12-28']) =>
    state(dates.map((date) => [date, 'Testversicherung', amount]))
  const s = insurance(-48000)
  const [{ payment }] = only(s, 'due')
  assert.deepEqual([payment.date, payment.amount, payment.interval], ['2026-12-28', -48000, 12])
  assert.equal(only(s, 'due', '2026-12-13').length, 0)
  assert.equal(only(s, 'due', '2026-12-14').length, 1)
  assert.equal(only(s, 'due', '2026-12-28').length, 1)
  assert.equal(only(s, 'due', '2026-12-29').length, 0, 'overdue')
  assert.equal(only(insurance(-4999), 'due').length, 0)
  const often = insurance(-48000, ['2026-10-28', '2026-08-28', '2026-06-28'])
  assert.equal(only(often, 'due').length, 0, 'every two months')
  // Neither one that is left out nor one that the bank has reserved already.
  setPaymentExcluded(s, payment, true)
  assert.equal(only(s, 'due').length, 0)
  setPaymentExcluded(s, payment, false)
  s.accounts[0].pending = [{ ...booking([today, 'Testversicherung', -48000]), pending: true }]
  assert.equal(only(s, 'due').length, 0)
})

test('An account without enough money for its contracts is told until it is filled', () => {
  const rent = monthly('Vermieter Muster', '2026-11-28', Array(5).fill(-90000))
  const short = (rows, balance = 50000, more = {}) => {
    const s = state(rows, { accounts: [account('main', balance, more)] })
    return only(s, 'short').map((x) => [x.missing, x.date])
  }
  assert.deepEqual(short(rent), [[40000, '2026-12-28']])
  assert.deepEqual(short(rent, 89950), [], 'half a euro is within the estimate')
  assert.deepEqual(short(rent, 90000), [])
  // A salary on the same day arrives in time, one a day later does not.
  const pay = (date) => monthly('Gehalt Studio', date, Array(5).fill(90000))
  assert.deepEqual(short([...rent, ...pay('2026-11-28')]), [])
  assert.deepEqual(short([...rent, ...pay('2026-11-30')]), [[40000, '2026-12-28']])
  // The balance has to be known and of these days.
  assert.deepEqual(short(rent, 50000, { balanceAt: null }), [])
  assert.deepEqual(short(rent, 50000, { balanceAt: '2026-12-13T08:00:00.000Z' }), [])
  assert.deepEqual(short(rent, 50000, { balanceAt: '2026-12-14T08:00:00.000Z' }).length, 1)
  assert.deepEqual(short(rent, -100), [], 'an overdraft in use')
  assert.deepEqual(short(rent, 50000, { closed: true }), [])
  // What is overdue may arrive today, together with what comes in.
  const late = monthly('Vermieter Muster', '2026-11-13', Array(5).fill(-90000))
  assert.deepEqual(short(late), [[40000, today]])
  assert.deepEqual(short([...late, ...pay('2026-11-16')]), [])
  // Some banks have taken off already what is reserved.
  const pending = [{ ...booking([today, 'Vermieter Muster', -90000]), pending: true }]
  assert.deepEqual(short(late, 50000, { pending, balanceType: 'ITBD' }), [[40000, today]])
  assert.deepEqual(short(late, 50000, { pending, balanceType: 'ITAV' }), [])
})
test('What usually comes in at this time counts, and cards may be below zero', () => {
  const rent = monthly('Vermieter Muster', '2026-11-28', Array(5).fill(-90000))
  const short = (rows, balance) =>
    only(state(rows, { accounts: [account('main', balance)] }), 'short').length
  // Somebody fills the account by hand, on different days and with different amounts.
  const [first, second] = [
    ['2026-11-26', 'Lena Muster', 70000],
    ['2026-10-19', 'Lena Muster', 45000],
  ]
  assert.equal(short([...rent, first, second], 50000), 0)
  assert.equal(short([...rent, first], 50000), 1, 'once is no habit')
  assert.equal(short([...rent, first, ['2026-10-19', 'Lena Muster', 39000]], 50000), 1)
  // A card has just been settled.
  const card = [
    ...monthly('Cloudspeicher Plus', '2026-11-20', Array(5).fill(-1999)),
    ...['2026-12-15', '2026-11-15', '2026-10-15', '2026-09-15'].map((date) => [
      date,
      'Ausgleich',
      30000,
    ]),
    ...['2026-12-02', '2026-11-02', '2026-10-02'].map((date) => [date, 'Testladen', -28001]),
  ]
  assert.equal(short(card, 0), 0)
  assert.equal(short(card.slice(0, 5), 0), 1)
  const insurance = ['2025-12-28', '2024-12-28'].map((date) => [date, 'Testversicherung', -48000])
  assert.equal(short([...insurance, ['2026-12-15', 'Ausgleich', 30000]], 0), 0)
})

test('A budget that is used up is told once per period', () => {
  const s = state([...salary(), ['2026-12-10', 'Tankstelle Muster', -15000, fuel]], {
    budgets: { Mobilität: 20000, 'Essen & Trinken': 0 },
  })
  assert.equal(only(s, 'budget').length, 0)
  s.rows.push(booking(['2026-12-12', 'Tankstelle Muster', -5000, fuel]))
  const [item, ...others] = only(s, 'budget')
  assert.deepEqual(
    [item.name, item.spent, item.limit, others.length],
    ['Mobilität', 20000, 20000, 0],
  )
  assert.equal(only(s, 'budget', '2027-01-04').length, 0)
  // Somebody who has closed it hears about the next period all the same.
  hideNews(s, item.key, today)
  assert.equal(only(s, 'budget').length, 0)
  s.rows.push(booking(['2027-01-03', 'Tankstelle Muster', -21000, fuel]))
  assert.equal(only(s, 'budget', '2027-01-04').length, 1)
})

test('A closed month is told from its third day on for about a week', () => {
  const s = state([...salary(), ['2026-11-20', 'Testladen', -120000]])
  const left = (date) => only(s, 'period', date).map((x) => [x.start, x.left])
  assert.deepEqual(left('2026-12-02'), [])
  assert.deepEqual(left('2026-12-03'), [['2026-11-01', 180000]])
  assert.deepEqual(left('2026-12-10'), [['2026-11-01', 180000]])
  assert.deepEqual(left('2026-12-11'), [])
  s.rows.push(booking(['2026-11-21', 'Testladen', -200000]))
  assert.deepEqual(left('2026-12-03'), [['2026-11-01', -20000]])
  // Somebody who has closed it hears about the next one all the same.
  hideNews(s, only(s, 'period', '2026-12-03')[0].key, '2026-12-03')
  assert.deepEqual(left('2026-12-03'), [])
  assert.deepEqual(left('2027-01-03'), [['2026-12-01', 300000]])
  // Half a month and one without income say nothing about what is left.
  const began = state([
    ['2026-12-01', 'Gehalt Studio', 300000],
    ['2026-11-20', 'Gehalt Studio', 300000],
  ])
  assert.equal(only(began, 'period', '2026-12-04').length, 0)
  const spent = state([
    ['2026-10-01', 'Testladen', -1000],
    ['2026-11-20', 'Testladen', -1200],
  ])
  assert.equal(only(spent, 'period', '2026-12-04').length, 0)
})

// Something of every rank, with the newest at the end of the bookings.
const mixed = () =>
  state(
    [
      ...monthly('Vermieter Muster', '2026-11-28', Array(5).fill(-90000)),
      ...monthly('Cloudspeicher Plus', '2026-12-05', [-1699, ...Array(6).fill(-1399)]),
      ['2026-12-15', 'Testladen', -45000],
      ['2026-12-08', 'Buchladen Muster', -4990],
      ['2026-12-07', 'Buchladen Muster', -4990],
    ],
    { accounts: [account('main', 50000)] },
  )
test('What needs somebody comes first, then the newest', () => {
  const kinds = (s) => all(s).map((x) => x.kind)
  const s = mixed()
  assert.deepEqual(kinds(s), ['short', 'double', 'expense', 'price'])
  // Closing works for all but the first.
  for (const { key } of all(s)) hideNews(s, key, today)
  assert.deepEqual(kinds(s), ['short'])
  // The next increase is a line of its own.
  s.rows.push(booking(['2027-01-05', 'Cloudspeicher Plus', -1999]))
  assert.deepEqual(
    only(prepare(s), 'price', '2027-01-06').map((x) => x.old),
    [1699],
  )
})
test('Closed lines are forgotten once nothing can bring them back, and devices share them', () => {
  const s = mixed()
  hideNews(s, 'price:a', '2026-09-16')
  hideNews(s, 'price:b', '2026-09-18')
  hideNews(s, 'price:c', today)
  assert.deepEqual(s.hiddenNews, { 'price:b': '2026-09-18', 'price:c': today })
  const base = JSON.parse(JSON.stringify(s))
  const [phone, desktop] = [structuredClone(base), structuredClone(base)]
  hideNews(phone, 'price:d', '2026-12-18')
  hideNews(desktop, 'double:e', '2026-12-17')
  assert.deepEqual(mergeStates(base, phone, desktop).hiddenNews, {
    'price:c': today,
    'double:e': '2026-12-17',
    'price:d': '2026-12-18',
  })
})

test('Every push has its line on the start page', () => {
  const before = state(monthly('Cloudspeicher Plus', '2026-11-14', [-1399, -1399, -1399]))
  const push = (...rows) => {
    const after = prepare({ ...before, rows: [...before.rows, ...rows.map(booking)] })
    return [changes(before, after, today), all(after).map((x) => x.kind)]
  }
  assert.deepEqual(push(['2026-12-14', 'Cloudspeicher Plus', -1699]), [['price'], ['price']])
  assert.deepEqual(push(['2026-12-14', 'Cloudspeicher Plus', -1409]), [[], []])
  assert.deepEqual(push(['2026-12-14', 'Testladen', -30000]), [['expense'], ['expense']])
  assert.deepEqual(push(['2026-12-14', 'Testladen', -20000]), [[], []])
  assert.deepEqual(push(['2026-12-14', 'Sparplan', -90000, saving]), [[], []])
  const twice = ['2026-12-14', 'Testladen', -40000]
  assert.deepEqual(push(twice, twice), [['expense'], ['double']])
  // What a bank delivers late stands on the page, but nobody is woken for it.
  assert.deepEqual(push(['2026-12-08', 'Testladen', -30000]), [[], ['expense']])
})
