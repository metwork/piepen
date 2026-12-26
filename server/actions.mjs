// What a signed-in browser can ask for. Every action gets the body of the request and returns its
// answer. One without an answer of its own returns nothing, one that is not possible throws.
import { historyRanges, syncIntervals } from '../shared/engine.mjs'
import { languages } from '../shared/language.mjs'
import { languageOf } from './access.mjs'
import { checkAccess } from './bank-access.mjs'
import { validBackfill } from './bank-bookings.mjs'
import { toBank } from './bank-return.mjs'
import { historyRange, inBackground, syncInterval } from './bank-service.mjs'
import { RequestError } from './errors.mjs'
import { logError } from './log.mjs'
import { visitor } from './visitor.mjs'

function check(valid, message, status = 400) {
  if (!valid) throw new RequestError(message, status)
}
const isOffered = (choices, value) => typeof value === 'string' && Object.hasOwn(choices, value)
const bankErrors = {
  busy: 'A bank sync is already running. Please try again later.',
  'not connected': 'This account is no longer connected.',
  'consent expired': 'The consent has expired. Renew it under “Accounts”.',
  'Enable Banking HTTP 503': 'The bank service is temporarily unavailable.',
  'Enable Banking HTTP 429': 'The limit for syncs has been reached. Please try again later.',
}
// Tells known reasons. The log only gets those and the status of an answer, never other text.
function bankFailure(e, title, other) {
  const known = Object.hasOwn(bankErrors, e.message)
  const safe = known || /^Enable Banking HTTP \d{3}$/.test(e.message)
  logError(title, Error(safe ? e.message : 'Bank download failed'), 'warn')
  return new RequestError(known ? bankErrors[e.message] : other, 502)
}

export function createActions({ program, db, push, banks, secure }) {
  // The bank connections, for actions that cannot do without.
  function bank() {
    check(banks.open, 'Enable Banking is not set up yet.', 503)
    return banks.open
  }
  return {
    state(args, req) {
      const { links = [], progress = null } = banks.open?.snapshot() || {}
      const version = db.version()
      return {
        program,
        version,
        language: languageOf(db),
        historyRange: historyRange(db),
        syncInterval: syncInterval(db),
        openingRefresh: db.read('openingRefresh', true),
        attended: !!visitor(req),
        state: version === args.version ? undefined : db.read('finance'),
        unseen: db.unseen(),
        links,
        progress,
        bank: !!banks.open,
        accessInEnv: banks.accessInEnv,
        publicKey: push.publicKey,
      }
    },
    save(args) {
      check(
        db.commit(args.state, args.version),
        'The data has been updated in the meantime. Please enter your change again.',
        409,
      )
      return {
        version: db.version(),
        mlStats: args.state.mlStats,
        clearModel: db.version() !== args.version + 1 || !args.state.rows.some((r) => r.ml),
      }
    },
    // New bookings stay marked on all devices until one of them has listed them.
    seen({ bookings }) {
      const valid = Array.isArray(bookings) && bookings.every((key) => typeof key === 'string')
      check(valid, 'Invalid transactions.')
      db.markSeen(bookings)
    },
    backup() {
      const { name, bytes } = db.backup()
      return { name, content: bytes.toString('base64') }
    },
    'last-backup': () => ({ at: db.lastBackup() }),

    // Settings for all devices
    language({ language }) {
      check(isOffered(languages, language), 'Invalid setting.')
      db.put('language', language)
    },
    'history-range'({ range }) {
      check(isOffered(historyRanges(), range), 'Invalid period.')
      db.put('historyRange', range)
    },
    'sync-interval'({ interval }) {
      check(isOffered(syncIntervals(), interval), 'Invalid interval.')
      db.put('syncInterval', interval)
    },
    'opening-refresh'({ enabled }) {
      check(typeof enabled === 'boolean', 'Invalid setting.')
      db.put('openingRefresh', enabled)
    },

    // Notifications on this device
    subscribe(args) {
      push.subscribe(args)
    },
    unsubscribe(args) {
      push.remove(args.endpoint)
    },
    async 'test-push'(args) {
      await push.notify(['test'], args.endpoint)
    },

    // The access to Enable Banking. Without arguments it checks the stored one again.
    async 'check-bank-access'(args) {
      check(
        !banks.accessInEnv,
        'The access is set on the server in the file .env. Change it there.',
        409,
      )
      const result = await checkAccess(db, args, banks.callback)
      if (result.ready) banks.use(db.read('bankAccess'))
      return result
    },
    'skip-bank-access'() {
      db.put('bankStep', false)
    },

    // The bank connections
    banks: (args) => bank().list(args.country),
    connect: async (args, req, res) =>
      toBank(res, await bank().start(args.name, args.country), secure),
    renew: async (args, req, res) => toBank(res, await bank().renew(args.id), secure),
    async disconnect(args) {
      await bank().disconnect(args.id)
    },
    excludeBank({ id }) {
      const { links } = bank().snapshot()
      const state = db.read('finance') || { accounts: [], rows: [], tags: {}, cycles: {} }
      check(
        links.some((l) => l.accounts.some((a) => a.id === id)) &&
          !state.accounts.some((a) => a.id === id),
        'The account is already imported or no longer connected.',
        409,
      )
      state.excludedBankIds = [...new Set([...(state.excludedBankIds || []), id])]
      db.commit(state, db.version())
    },
    async describeAccount(args, req) {
      const open = bank()
      try {
        return await open.describe(args.id, visitor(req))
      } catch (e) {
        throw bankFailure(
          e,
          'Account details failed',
          'The bank provides no further details at the moment.',
        )
      }
    },
    // Answers at once. The device follows the progress through its status, so a lost connection
    // hides nothing, and a second device joins the sync that is already running.
    sync({ failedOnly = false }, req) {
      const open = bank()
      check(typeof failedOnly === 'boolean', 'Invalid sync mode.')
      inBackground(open.sync(true, failedOnly, visitor(req)), 'Bank sync failed')
      return open.status()
    },
    opened(args, req) {
      const open = bank()
      if (db.read('openingRefresh', true))
        inBackground(open.opened(visitor(req)), 'Bank sync on opening failed')
      return open.status()
    },
    status: () => bank().status(),
    async backfill({ id, range }, req) {
      check(validBackfill(range), 'Invalid period.')
      const open = bank()
      try {
        return await open.backfill(id, range, visitor(req))
      } catch (e) {
        throw bankFailure(
          e,
          'Backfill failed',
          'Older transactions could not be loaded. Check the bank consent or choose a shorter period.',
        )
      }
    },
  }
}
