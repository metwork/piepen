import { bookingContracts, day, iso, month, reservedPayments } from '../../shared/engine.mjs'
import { t } from '../../shared/language.mjs'
import { byKind } from './account-order.mjs'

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
  ]) {
    add(n, a, day(today, -i))
    // Everyday purchases of earlier months, never at the same price or on the same day.
    if (['REWE', 'Lidl', 'EDEKA', 'Restaurant Roma', 'Shell', 'Zalando', 'dm Drogerie'].includes(n))
      for (let m = 1; m <= 4; m++)
        add(
          n,
          Math.round(a * (0.7 + ((i * 7 + m * 13) % 10) / 20)),
          day(today, -i - 30 * m - ((i * m) % 9)),
        )
  }
  s.accounts = [
    { id: 'main', name: t('Current account'), kind: 'Girokonto', balance: s.balance + 18423 },
    { id: 'card', name: 'Visa', kind: 'Girokonto', balance: -18423 },
    { id: 'savings', name: t('Savings'), kind: 'Sparkonto', balance: 240000 },
  ]
  s.budgets = { 'Essen & Trinken': 45000, Mobilität: 20000 }
  for (let i = 0; i <= 4; i++)
    for (const [account, amount] of [
      ['main', -30000 - 1000 * i],
      ['savings', 30000 + 1000 * i],
    ])
      s.rows.push({
        name: 'Umbuchung Tagesgeld',
        date: month(day(today, -12), -i),
        amount,
        account,
      })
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
// The account groups are open from the start, all other parts once somebody unfolds them.
export const unfolded = () => new Set(Object.keys(byKind()))
// Shared UI state. Local variables of a single view stay in their module.
export const app = {
  today: localDay(),
  saved,
  demo: !saved,
  data: saved || example(),
  page: undefined,
  active: undefined,
  // The id of the contract for each booking that belongs to one.
  contractOf: new Map(),
  // The payments of contracts that the bank has reserved, by their key.
  reserved: new Map(),
  // The tab a detail page was opened from, and the parts that are unfolded.
  origin: '',
  folds: unfolded(),
  horizon: 30,
  hidden: localStorage.getItem('piepen-hidden') === '1',
  theme: localStorage.getItem('piepen-theme') || 'auto',
  query: '',
  filter: '',
  expenseSelection: '',
  // null opens the filters on small screens only while one is active.
  filtersOpen: null,
  rowLimit: 50,
  // Shows only what is new in the list of bookings.
  newOnly: false,
  scope: '',
  suggestions: [],
  // Contracts whose last debit did not arrive.
  missing: [],
  // What the start page tells, and whether all of it is on screen.
  news: [],
  allNews: false,
  contractOrder: 'interval',
  contractFilter: 'all',
  monthOffset: 0,
  year: 0,
  comparison: [],
  merchantFilter: '',
  mode: 'real',
  calendarPage: 0,
  accountFilter: '',
  links: [],
  bankBusy: false,
  // Keys of the bookings that nobody has looked at yet.
  unseen: new Set(),
  // What the running sync has done so far. Null while none is running.
  progress: null,
  // How often the server fetches on its own.
  syncInterval: '8h',
  openingRefresh: true,
  // Whether the server sees a public address, so that a fetch counts as asked for.
  attended: false,
  historyRange: '1y',
  reviewOnly: false,
  twoFactor: false,
  managed: false,
  token: false,
  version: -1,
  pushKey: '',
  bankReady: false,
  // Whether the access to Enable Banking is set on the server and not in the app.
  accessInEnv: false,
  saving: false,
  locked: false,
  // The version of the program on the server, and when somebody last used this page.
  program: '',
  lastUse: Date.now(),
}
Object.setPrototypeOf(app.data.tags, null)
// Reservations are copied on every read, so they are compared by content.
export const holdKey = (r) =>
  JSON.stringify([r.account, r.name, r.amount, r.originalDate || r.date])
export function setContracts(active) {
  app.active = active
  app.contractOf = bookingContracts(app.data, app.today, active)
  app.reserved = reservedPayments(app.data, app.today, active)
  for (const r of app.reserved.values()) app.contractOf.set(holdKey(r), r.matchedContract)
}
export const contractIdOf = (r) => app.contractOf.get(r.pending ? holdKey(r) : r)
export const bookingsOf = (id) => app.data.rows.filter((r) => app.contractOf.get(r) === id)
export const account = (id) => app.data.accounts.find((a) => a.id === id)
