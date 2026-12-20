import { day, iso, month } from '../../shared/engine.mjs'

export function localDay() {
  const now = new Date()
  return iso(new Date(+now - now.getTimezoneOffset() * 60000))
}

const empty = () => ({ rows: [], tags: Object.create(null), cycles: {}, balance: 0 })
export function example() {
  const s = empty(),
    today = localDay()
  s.balance = 482635
  const add = (name, amt, d) => s.rows.push({ name, amount: amt, date: d })
  for (const [name, amt, offset] of [
    ['Spotify Premium', -1299, 2],
    ['Vodafone', -3999, 4],
    ['Netflix', -1399, 6],
    ['Stadtwerke', -8900, 8],
    ['Allianz', -5420, 11],
    ['Gehalt · Studio Nord', 325000, 15],
    ['Wohnungsmiete', -108000, 17],
    ['FitX', -2490, 19],
  ]) {
    for (let i = 1; i <= 5; i++) add(name, amt, month(day(today, offset), -i))
  }
  for (const [n, a, i] of [
    ['REWE', -5462, 0],
    ['Amazon', -3299, 1],
    ['Deutsche Bahn', -4990, 2],
    ['Café Central', -860, 2],
    ['Lidl', -6820, 3],
    ['Kleinanzeigen', 24500, 4],
    ['Zalando', -12900, 5],
    ['Aral', -7230, 6],
    ['IKEA', -22460, 7],
    ['Rückerstattung', 18300, 9],
    ['EDEKA', -8845, 10],
    ['Restaurant Roma', -6240, 11],
    ['dm Drogerie', -2810, 13],
    ['Lidl', -4320, 16],
    ['Amazon', -15340, 17],
    ['Deutsche Bahn', -7900, 18],
    ['Kleinanzeigen', 36800, 20],
    ['REWE', -8144, 21],
    ['Apple Store', -35000, 23],
    ['Shell', -6520, 24],
    ['Hotel Berlin', -42000, 29],
  ])
    add(n, a, day(today, -i))
  s.accounts = [
    { id: 'main', name: 'Girokonto', kind: 'Girokonto', balance: s.balance + 18423 },
    { id: 'card', name: 'Visa', kind: 'Girokonto', balance: -18423 },
  ]
  s.accounts[0].pending = [
    {
      name: 'Bistro am Markt',
      account: 'main',
      date: today,
      amount: -1250,
      pending: true,
      status: 'PDNG',
      mcc: '5812',
    },
  ]
  s.rows.find((r) => r.name === 'Amazon').account = 'card'
  s.rows.find((r) => r.name === 'Netflix').amount = -1699
  for (const [account, amount] of [
    ['main', -32000],
    ['card', 32000],
  ])
    s.rows.push({ name: 'Kartenabrechnung', date: day(today, -6), amount, account })
  return s
}

export const storage =
  localStorage.getItem('finanzmomo-v1') !== null ? 'finanzmomo-v1' : 'piepen-v1'
const saved = JSON.parse(localStorage.getItem(storage) || 'null')
// Shared UI state. Local variables of a single view stay in their module.
export const app = {
  today: localDay(),
  saved,
  demo: !saved,
  data: saved || example(),
  page: undefined,
  active: undefined,
  span: 30,
  period: 0,
  horizon: 30,
  hidden: localStorage.getItem('piepen-hidden') === '1',
  theme: localStorage.getItem('piepen-theme') || 'auto',
  query: '',
  filter: '',
  expenseSelection: '',
  // null opens the filters on small screens only while one is active.
  filtersOpen: null,
  rowLimit: 50,
  expenseList: [],
  scope: '',
  suggestions: [],
  categoryList: [],
  contractOrder: 'interval',
  contractFilter: 'all',
  monthOffset: 0,
  merchantFilter: '',
  mode: 'real',
  calendarPage: 0,
  accountFilter: '',
  links: [],
  bankBusy: false,
  historyRange: '1y',
  trainingStatus: 'idle',
  reviewOnly: false,
  hasPasskey: false,
  codeLogin: true,
  passwordSet: false,
  totp: false,
  managed: false,
  token: false,
  version: -1,
  pushKey: '',
  bankReady: false,
  saving: false,
  locked: false,
}
Object.setPrototypeOf(app.data.tags, null)
