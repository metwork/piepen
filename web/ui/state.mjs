// The state that all parts of the interface share.
import { localDay } from '../../shared/dates.mjs'
import { bookingContracts, reservedPayments } from '../../shared/engine.mjs'
import { byKind } from './account-order.mjs'
import { example } from './example.mjs'

export const storage =
  localStorage.getItem('finanzmomo-v1') !== null ? 'finanzmomo-v1' : 'piepen-v1'
const saved = JSON.parse(localStorage.getItem(storage) || 'null')
// The account groups and the other spending of the statement are open from the start, everything else
// once somebody unfolds it.
export const unfolded = () => new Set([...Object.keys(byKind()), 'otherSpending'])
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
  // How many periods the history of the statement goes back, once older ones are asked for.
  historyBack: 0,
  year: 0,
  comparison: [],
  merchantFilter: '',
  mode: 'real',
  calendarPage: 0,
  accountFilter: '',
  // The direction, the kind of limit and its amounts, or null for all bookings.
  amountFilter: null,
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
// Notices of the bank and checks of a card come as bookings of 0.00. The lists leave them out unless
// the user wants to see them.
export const isListed = (r) => !!(r.amount || app.data.showNotices)
// For a window that stays open while it saves. It goes on with the data it was opened with: what is
// passed to the returned function runs with them.
export function keepData() {
  const current = () => (({ data, active, contractOf }) => ({ data, active, contractOf }))(app)
  const kept = current()
  return (work) => {
    const now = current()
    Object.assign(app, kept)
    try {
      return work()
    } finally {
      Object.assign(app, now)
    }
  }
}
