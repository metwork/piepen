// Fetches one account like the server does, without its schedule and its records.
import { combine, readBalance, readTransactions } from '../server/bank-bookings.mjs'

export async function download(api, a, old, today, range, historical) {
  const balance = await readBalance(api, a)
  const bookings = await readTransactions(api, a, old, { today, range, historical })
  return combine(a, old, balance, bookings)
}
