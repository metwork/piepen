// Bookings that two sources both know, such as a bank and a file.
import { day } from './dates.mjs'
import { key } from './rows.mjs'

// Finds for each booking the one of the others that is the same: an equal amount at most three days
// apart. The closest day counts, and on the same day an equal name.
export function pairUp(rows, others) {
  const place = (date, r) => date + '|' + r.amount
  const left = Map.groupBy(others, (r) => place(r.date, r))
  const pairs = new Map()
  for (const gap of [0, 1, -1, 2, -2, 3, -3])
    for (const named of [true, false])
      for (const r of rows) {
        const list = !pairs.has(r) && left.get(place(gap ? day(r.date, gap) : r.date, r))
        const at = list ? list.findIndex((x) => !named || key(x) === key(r)) : -1
        if (at >= 0) pairs.set(r, ...list.splice(at, 1))
      }
  return pairs
}
// The first and the last day of some bookings.
export function daysOf(rows) {
  const dates = rows.map((r) => r.date).sort()
  return { first: dates[0], last: dates.at(-1) }
}
// How many bookings show that both lists belong to one account. In the time that both cover, at
// least half of all have to be the same. A single one has to agree in its name as well.
export function sharedBookings(rows, others) {
  const [a, b] = [daysOf(rows), daysOf(others)]
  const covered = (r) =>
    r.date >= a.first && r.date >= b.first && r.date <= a.last && r.date <= b.last
  const [mine, theirs] = [rows.filter(covered), others.filter(covered)]
  const pairs = pairUp(mine, theirs)
  if (pairs.size * 3 < mine.length + theirs.length) return 0
  return pairs.size > 1 || [...pairs].some(([r, x]) => key(r) === key(x)) ? pairs.size : 0
}
