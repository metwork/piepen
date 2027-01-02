// What the window of a booking changes in the data and how it saves that.
import { intervals } from '../../shared/contract-groups.mjs'
import {
  beginContract,
  bookingContracts,
  choosePending,
  counterpart,
  dropContract,
  isSaving,
  paymentContracts,
  pendingRows,
  prepare,
  setTransfer,
  special,
  withGroupCache,
} from '../../shared/engine.mjs'
import { t } from '../../shared/language.mjs'
import { mergeStates } from '../../shared/merge.mjs'
import { passOn } from './booking-category.mjs'
import { dialog, notice } from './dom.mjs'
import { app, contractIdOf } from './state.mjs'
import { inTurn, save } from './sync.mjs'

// Only a choice in the dialog, never the identifier of a saved contract.
export const createAssignment = 'new'
const sameAssignment = (r, f) => f.assignment === (r.contractId || '')
// The interval belongs to the contract, so it only changes with an unchanged assignment.
const newInterval = (r, k, f) =>
  sameAssignment(r, f) &&
  f.cycle !== undefined &&
  f.cycle !== String(app.data.cycles[k] ?? '') &&
  !app.data.plans[k]?.source
// Puts assignment and interval into a copy of the data, whose rows are in the same order.
function writeContract(s, item, r, k, f) {
  if (f.assignment === createAssignment && !f.transfer) {
    // The preview also runs while the interval is still open.
    if (!intervals.includes(+f.cycle)) return
    delete item.contractId
    beginContract(s, k, item, +f.cycle, app.today)
    return
  }
  if (f.assignment && !f.transfer) item.contractId = f.assignment
  else delete item.contractId
  if (!newInterval(r, k, f)) return
  if (f.cycle === '0')
    dropContract(
      s,
      k,
      s.rows.filter((x, i) => app.contractOf.get(app.data.rows[i]) === k),
      app.today,
    )
  else if (f.cycle && (contractIdOf(r) || app.active.some((c) => c.id === k)))
    s.cycles[k] = +f.cycle
  else if (f.cycle) beginContract(s, k, item, +f.cycle, app.today)
  else {
    // Piepen finds the interval itself again. Only the category stays.
    const { cat } = s.plans[k] || {}
    delete s.cycles[k]
    delete s.plans[k]
    if (cat) s.plans[k] = { cat }
  }
}
// The contract of each booking once this one is saved. Payments that become no contract any more
// keep their category, so they still count as one here.
export function contractsAfter(r, k, { cycle, ...f }) {
  if (cycle !== '0') f.cycle = cycle
  const item = { ...r, transfer: !!f.transfer, cat: r.transfer ? '' : r.cat }
  const moved = item.transfer !== !!r.transfer || !sameAssignment(r, f)
  if (!moved && !newInterval(r, k, f)) return app.contractOf
  const { cycles, plans, refunds, rows } = app.data
  const s = { ...app.data, refunds, cycles: { ...cycles }, plans: { ...plans } }
  s.rows = rows.map((x) => (x === r ? item : x))
  writeContract(s, item, r, k, f)
  const contractOf = withGroupCache(() =>
    bookingContracts(s, app.today, paymentContracts(s, app.today)),
  )
  return contractOf.set(r, contractOf.get(item))
}
// Whether the answer for a booking can go for the other side too. One that was different stays so.
export const changesAlong = (r, p, transfer) =>
  !!transfer !== !!r.transfer && !!p.transfer === !!r.transfer
// Puts the choices for a booking into a copy of the data. "left" are the ones that do not follow.
export function writeBooking(s, r, k, f, left) {
  const copyOf = (x) => s.rows[app.data.rows.indexOf(x)]
  const item = copyOf(r)
  item.memo = f.memo.trim()
  if (f.transfer && !r.transfer) f.cat = special.transfer
  if (!f.transfer && f.cat === special.transfer) f.cat = ''
  item.cat = f.cat
  item.noTransfer = !f.transfer && (r.noTransfer || r.transfer || !!f.cat)
  if (f.cat !== (r.cat || '')) {
    const contractOf = contractsAfter(r, k, f)
    item.cat = passOn(s, r, f, left, contractOf.get(r), contractOf)
    item.noTraining = !f.remember
    delete item.noRule
  }
  // Both answers are kept. Otherwise Piepen would pair or part the two again on its own.
  const p = counterpart(app.data, r)
  if (p && changesAlong(r, p, f.transfer))
    setTransfer(copyOf(p), f.pairTransfer && !isSaving(f.cat, s) ? f.transfer : p.transfer)
  writeContract(s, item, r, k, f)
}
// The same for a payment that the bank has only reserved.
export function writePending(s, index, f, left) {
  const r = pendingRows(app.data, app.today)[index]
  if (f.cat === (r.cat || '')) return
  const cat = passOn(s, r, f, left, contractIdOf(r), app.contractOf)
  choosePending(s, pendingRows(s, app.today)[index], cat, !f.remember)
}

// Saves the choices in a window, as often as there is a new one while it stays open. They always go
// into the data as they were when it opened, so a choice that is taken back leaves nothing behind.
// "opened" runs something with those data, and "write" puts the choices into a copy of them. "then"
// follows once they are saved. Without it the window closes. If saving fails, "redraw" shows what is
// really there.
export function choiceSaver({ opened, write, redraw }) {
  let last
  return (then) =>
    inTurn(() => {
      const mine = opened(() => {
        const s = prepare(JSON.parse(JSON.stringify(app.data)))
        write(s)
        return s
      })
      const text = JSON.stringify(mine)
      // Of several quick choices the first one that gets its turn takes the others along.
      if (text === last) return then ? then() : dialog.close()
      try {
        // Something else can have been saved since the last choice.
        app.data = last ? mergeStates(JSON.parse(last), mine, app.data) : mine
      } catch {
        redraw()
        return notice(
          t('The data has been updated in the meantime. Please enter your change again.'),
        )
      }
      last = text
      return save(t('Transaction saved'), then && ((failed) => (failed ? redraw() : then())))
    })
}
