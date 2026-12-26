// Keeps the bank connections of this installation open and fetches them on time. That takes an
// access to Enable Banking, which either stands in .env or is set up in the app.
import { languageOf } from './access.mjs'
import { banking } from './bank.mjs'
import { client } from './enable-banking.mjs'
import { logError } from './log.mjs'

// Fetching goes on after the request that started it was answered.
export const inBackground = (fetching, failed) =>
  fetching.catch((e) => {
    // Another fetch is still running. The next check follows within a minute.
    if (e.message !== 'busy') logError(failed, e, 'warn')
  })
export const historyRange = (db) => db.read('historyRange', '1y')
export const syncInterval = (db) => db.read('syncInterval', '8h')

// "callback" is the address to which a bank sends the person back. An access in .env takes
// precedence over one that was set up in the app.
export function bankService(db, callback, accessInEnv) {
  let bank = null,
    ask // Sends a request to Enable Banking
  return {
    callback,
    accessInEnv,
    // The connections, or null without an access.
    get open() {
      return bank
    },
    // A new access takes the place of the one before while the connections are open.
    use({ id, key }, store) {
      ask = client(id, key)
      if (bank) return
      bank = banking(
        (...request) => ask(...request),
        store || db.bankStore(),
        callback,
        () => historyRange(db),
        () => syncInterval(db),
        () => languageOf(db),
      )
      const tick = () => inBackground(bank.sync(), 'Bank sync incomplete')
      tick()
      setInterval(tick, 60000).unref()
    },
  }
}
