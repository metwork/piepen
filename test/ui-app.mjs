// The app in Firefox, for the tests named ui-*. Each file has a server and a browser of its own, so
// they can run at the same time.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { browser, BrowserUnavailable, firefox, output, stop } from './firefox.mjs'
import { freePort } from './free-port.mjs'

const required = process.env.PIEPEN_UI_TESTS === 'required'

// Starts the server and waits for the text that says it is ready.
export async function startServer(t, ready, env, args = () => []) {
  for (let attempt = 1; ; attempt++) {
    const port = await freePort()
    const origin = 'http://localhost:' + port
    const server = spawn(process.execPath, [...args(origin), 'server.mjs'], {
      env: {
        ...process.env,
        FM_ORIGIN: origin,
        FM_PORT: String(port),
        FM_BIND: '127.0.0.1',
        FM_KEY: '',
        EB_APP_ID: '',
        EB_KEY_FILE: '',
        ...env,
      },
      windowsHide: true,
    })
    t.after(() => stop(server))
    try {
      return { origin, server, found: await output(server, ready) }
    } catch (error) {
      // Another program can have taken the port in the meantime.
      if (attempt === 3 || !error.message.includes('EADDRINUSE')) throw error
    }
  }
}

// Opens bookings that a test adds to the demo.
export const withBookings = `
  const { app } = await import('/ui/state.mjs')
  const { render } = await import('/ui/render.mjs')
  const { edit, pendingDialog } = await import('/ui/booking-dialog.mjs')
  const { prepare, month, day, setContract, unnamed } = await import('/shared/engine.mjs')
  const { date } = await import('/ui/dom.mjs')
  const q = (selector) => document.querySelector(selector)
  const longDate = (d) => date(d, { day: 'numeric', month: 'short', year: 'numeric' })
  const booking = (extra) => {
    const r = { account: 'main', date: app.today, amount: -1000, name: 'Testladen', note: '', ...extra }
    app.data.rows.push(r)
    return r
  }
  const show = (r) => {
    prepare(app.data)
    render()
    edit(app.data.rows.indexOf(r))
  }
  const hold = (extra) => {
    const main = app.data.accounts.find((a) => a.id === 'main')
    main.pending = [{ ...booking({ pending: true, ...extra }) }]
    app.data.rows.pop()
    pendingDialog(0)
  }
  // Two bookings that cancel each other out, so Piepen takes them for a transfer.
  const transferOf = (name) => {
    booking({ name, account: 'savings', amount: 12300 })
    return booking({ name, amount: -12300 })
  }
  // The lines below the header, for example "Von: Girokonto".
  const facts = () =>
    [...document.querySelectorAll('dialog .txFacts .txRow')].map((row) =>
      [...row.children].map((el) => el.innerText).join(': '),
    )
`
// Purchases through PayPal, whose purpose names the shop or leaves a gap where it belongs.
export const withPurchases = `
  const service = 'PayPal Europe S.a.r.l. et Cie S.C.A'
  const bought = (shop, extra) =>
    booking({
      name: service,
      note: '1234567890123/PP.1234.PP/. ' + shop + ', Ihr Einkauf bei ' + shop,
      ...extra,
    })
  const noBookings = () => {
    Object.assign(app.data, { rows: [], plans: {}, cycles: {} })
    for (const account of app.data.accounts) delete account.pending
  }
  const title = (el) => el.querySelector('span:nth-child(2)').firstChild.textContent
  // The icon in front of a name or the letters in its place.
  const icon = (el) => {
    const logo = el.querySelector('.logo')
    return logo.querySelector('img')?.src.match(/([\\w-]+)\\.\\w+$/)[1] ?? logo.innerText
  }
`
export const withPayPal =
  withBookings +
  withPurchases +
  `
  const { category } = await import('/shared/engine.mjs')
  const { changeShop, removeShop } = await import('/shared/merchants.mjs')
  const { shopTitle } = await import('/ui/shops.mjs')
  const addPurchases = () => {
    noBookings()
    const before = (n) => ({ date: day(app.today, -n), amount: -1000 - 100 * n })
    bought('Testladen')
    bought('TESTLADEN', before(1))
    booking({ name: 'Testladen', ...before(2) })
    bought('Musterwerk', before(3))
    bought('', before(4))
    bought('', before(5))
    booking({ name: 'PayPal', note: 'PP.1234.PP/ABBUCHUNG VOM PAYPAL-KONTO', ...before(6) })
    bought('Netflix', before(7))
    bought('Testladen', { ...before(8), amount: 1000 })
    prepare(app.data)
    render()
  }
  // Name and icon of every booking in the list.
  const listed = () => [...document.querySelectorAll('#results .row')].map((el) => [title(el), icon(el)])
  // What the bookings of each shop count as.
  const categories = () =>
    Object.fromEntries(
      Object.entries(Object.groupBy(app.data.rows, shopTitle)).map(([name, list]) => [
        name,
        list.map((r) => category(r, app.data)),
      ]),
    )
`
// The window of a contract. A year of rent joins the contracts of the demo.
export const withContracts =
  withBookings +
  `
  const { planForm } = await import('/ui/contract-dialog.mjs')
  const contract = (name) => [...app.active, ...app.suggestions].find((c) => c.name === name)
  const openContract = (name) => {
    prepare(app.data)
    render()
    planForm(contract(name))
  }
  const rent = 'Lena und Jonas Muster'
  const openRent = ({ confirmed } = {}) => {
    const last = day(app.today, -5)
    for (let i = 0; i < 13; i++)
      booking({ name: rent, amount: i ? -90000 : -95000, date: month(last, -i), note: 'Miete' })
    prepare(app.data)
    render()
    if (confirmed) app.data.cycles[contract(rent).id] = 1
    openContract(rent)
  }
  const press = (act) => q('dialog [data-act=' + act + ']').click()
  const set = (name, value) => {
    const el = q('dialog form').elements[name]
    el.value = value
    for (const type of ['input', 'change']) el.dispatchEvent(new Event(type, { bubbles: true }))
  }
  // Saves and returns the message if that was not possible.
  const submit = () => {
    q('dialog form').requestSubmit()
    return q('dialog').open && q('dialog [role=alert]').textContent
  }
  const search = (query) => {
    if (q('.contractAdd').hidden) press('addBooking')
    q('#contractSearch').value = query
    q('#contractSearch').dispatchEvent(new Event('input', { bubbles: true }))
  }
  const take = (query) => {
    search(query)
    q('.contractAdd [data-pay^="take-"]').click()
  }
  const drop = (n) => document.querySelectorAll('.contractBookings [data-pay^="drop-"]')[n].click()
  const states = () =>
    [...document.querySelectorAll('.contractList')]
      .map((list) => [...list.children].map((line) => line.dataset.state))
      .map((list) => Object.fromEntries(Object.entries(Object.groupBy(list, (x) => x)).map(([k, v]) => [k, v.length])))
  const count = () => q('.contractCount').innerText
  // Name, next payment, amount, category and the day of the month.
  const header = () => [
    ...['.nameHead strong', '.nameHead small', '.nameHead > b', '.catPick'].map((s) => q(s).textContent),
    q('[name=dom]')?.selectedOptions[0].text,
  ]
`
// Somebody who pays the same amount every month and something else in between.
export const withPerson =
  withContracts +
  `
  const { category, cycleKey, partnerName } = await import('/shared/engine.mjs')
  const { contractIdOf } = await import('/ui/state.mjs')
  const person = 'Alex Beispiel'
  const pay = (amount, date) => booking({ name: person, amount, date })
  const payments = (name = person) => app.data.rows.filter((r) => r.name === name)
  const rents = () => payments().filter((r) => r.amount === 50000)
  const others = () => payments().filter((r) => r.amount !== 50000)
  const addPerson = (last = day(app.today, -5)) => {
    for (let i = 0; i < 6; i++) pay(50000, month(last, -i))
    pay(2300, day(app.today, -12))
    pay(4100, day(app.today, -50))
    pay(-900, day(app.today, -20))
    prepare(app.data)
    render()
  }
  // How often the list names each category for the payments of this person.
  const listed = (filter = '') => {
    Object.assign(app, { merchantFilter: partnerName(payments()[0], app.data), filter })
    render()
    Object.assign(app, { merchantFilter: '', filter: '' })
    const names = [...document.querySelectorAll('main .row small')].map((el) => el.innerText.split(' · ')[0])
    return Object.fromEntries(Object.entries(Object.groupBy(names, (x) => x)).map(([k, v]) => [k, v.length]))
  }
  const plans = () => structuredClone(Object.values(app.data.plans))
  // Rules that are there since the test began.
  const rules = () =>
    Object.fromEntries(Object.entries(app.data.tags).filter(([k, v]) => window.saved.tags[k] !== v))
  // The category, where it comes from, and whom the switch below it reaches.
  const state = () => [
    q('.txCategory .catPick button').innerText.trim(),
    q('.txHint').hidden ? '' : q('#txSource').innerText,
    q('.txOthers').hidden ? '' : q('.txOthers').innerText.replace(/^Auch für andere Buchungen /, ''),
  ]
  const choose = (name, value) => {
    set(name, value)
    return state()
  }
  const closed = async () => {
    while (q('dialog[open]')) await new Promise((done) => setTimeout(done, 20))
    return [listed(), plans()]
  }
  const save = () => {
    q('dialog form').requestSubmit()
    return closed()
  }
`
// The list of the bookings that follow a new category, below its switch.
export const withFollowers =
  withPerson +
  `
  const { needsReview } = await import('/shared/classifier.mjs')
  const addRates = () => {
    for (const [days, amount, note] of [
      [0, -15000, 'Rate 3'],
      [43, -12000, 'Rate 2'],
      [118, -48000, 'Urlaub Ostsee'],
      [240, -9000, 'Rate 1'],
    ])
      booking({ name: person, date: day(app.today, -days), amount, note })
  }
  // The amount and the visible texts of each line.
  const followers = () => {
    const list = q('.followerList')
    if (!list.checkVisibility()) return null
    return [...list.children].map((line) =>
      [...line.querySelectorAll('b, small')].filter((x) => x.checkVisibility()).map((x) => x.innerText),
    )
  }
  // The category of each booking. A question mark stands for one that still needs a check.
  const found = (name) =>
    payments(name)
      .map((r) => {
        const id = contractIdOf(r)
        return category(r, app.data, id) + (needsReview(r, app.data, id) ? '?' : '')
      })
      .join()
`
// Something of every kind for the news on the start page, and nothing else.
export const withNews =
  withBookings +
  withPurchases +
  `
  const add = (name, days, amount, extra) =>
    booking({ name, date: day(app.today, days), amount, account: 'card', ...extra })
  const every = (step, count, name, days, amount, extra) => {
    for (let i = 0; i < count; i++)
      add(name, 0, amount, { date: month(day(app.today, days), -i * step), ...extra })
  }
  const addNews = () => {
    noBookings()
    app.data.budgets = { Mobilität: 10000 }
    app.data.accounts.find((a) => a.id === 'main').balance = 60000
    every(1, 6, 'Gehalt · Studio Muster', -4, 50000, { account: 'main' })
    every(1, 5, 'Vermieter Muster', -26, -90000, { account: 'main' })
    add('Testladen', -1, -4990)
    add('Testladen', -2, -4990)
    every(1, 4, 'Stadtwerke Muster', -41, -8900)
    every(1, 2, 'Cloudspeicher Plus', -8, -499)
    add('Netflix', -6, -1699)
    every(1, 4, 'Netflix', -37, -1399)
    for (const [i, days] of [15, 40, 47, 71, 80, 101].entries())
      add('Tankstelle Muster', -days, -5800 - 100 * i)
    add('Tankstelle Muster', -1, -16200)
    every(12, 2, 'Testversicherung', -356, -48000)
    prepare(app.data)
    render()
  }
`
// A signed-in app with invented banks. Its requests end at window.server instead of the network.
export const withBanks = `
  const { app } = await import('/ui/state.mjs')
  const { example } = await import('/ui/example.mjs')
  const { render } = await import('/ui/render.mjs')
  const hour = 3600000
  const iso = (hours) => new Date(Date.now() + hours * hour).toISOString()
  Object.assign(app, {
    data: example(), demo: false, managed: true, token: true, bankReady: true, links: [], version: 1,
    syncInterval: '8h',
  })
  const bank = (name, link = {}, age = 0) => {
    const id = 'bank' + app.links.length
    const at = iso(-age)
    app.data.accounts.push({
      id, name: 'Konto ' + name, kind: 'Girokonto', bank: true, balance: 100,
      updated: at, balanceAt: at, transactionsAt: at,
    })
    app.links.push({
      id, name, until: iso(2400), consent: 'valid', failedCount: 0, nextSync: Date.now() + 8 * hour,
      accounts: [{ id, name, failed: !!link.failedCount }], ...link,
    })
  }
  const connect = () => {
    app.base = JSON.stringify(app.data)
    const server = (window.server = {
      version: 1, state: JSON.parse(app.base), progress: null, last: null, unseen: [], answers: {},
      settings: { language: 'de' },
    })
    window.network ??= window.fetch
    window.fetch = async (url, { body }) => {
      const path = url.split('/api/')[1]
      const packed = body instanceof Blob
      const unpacked = () => body.stream().pipeThrough(new DecompressionStream('gzip'))
      const args = JSON.parse(packed ? await new Response(unpacked()).text() : body)
      if (path === 'save') server.packed = packed
      const { progress, last, version, state } = server
      const answer = (await server.answers[path]?.(args)) ?? {
        progress,
        last,
        ...(path === 'state' && {
          version, bank: true, links: server.links ?? app.links, unseen: server.unseen,
          state: args.version === version ? undefined : state, ...server.settings,
        }),
      }
      if (path === 'seen') server.unseen = server.unseen.filter((key) => !args.bookings.includes(key))
      return new Response(JSON.stringify(answer), {
        status: answer.status, headers: { 'Content-Type': 'application/json' },
      })
    }
    render()
  }
`
// Lets that server keep what the page saves.
export const saves = `
  window.server.answers.save = ({ state }) => {
    window.server.state = state
    return { version: ++window.server.version }
  }`
export const withoutBanks = `
  const { app, unfolded } = await import('/ui/state.mjs')
  const { example } = await import('/ui/example.mjs')
  const { render } = await import('/ui/render.mjs')
  const { clearFilters } = await import('/ui/transactions.mjs')
  if (window.network) window.fetch = window.network
  clearFilters()
  Object.assign(app, {
    data: example(), demo: true, managed: false, token: false, bankReady: false, links: [], version: -1,
    accessInEnv: false, locked: false,
  })
  app.folds = unfolded()
  document.querySelector('dialog').close()
  render()
`

// Amounts carry a no-break space.
export const spaced = (value) => JSON.parse(JSON.stringify(value).replaceAll('\u00a0', ' '))
export const mainDialog = 'dialog:not(.catPicker)'
export const saving = mainDialog + ' form > .primary'
export const category = '.txCategory .catPick button'
export const message = '[role=status]'
export const windowMessage = mainDialog + ' .settingsFeedback'
// What many tests do with the page.
const actions = ({ page, click, keys, text }) => {
  const inImport = async () => {
    await click('[data-act=settings]')
    await click('[data-act=dataPrefs]')
    await click('[data-act=importPage]')
  }
  // Chooses a file there without the window of the operating system.
  const chooseFile = async (bytes, act = 'import', type = '') => {
    await page(`
      const input = document.querySelector('dialog input[type=file]')
      input.click = () => {
        const list = new DataTransfer()
        const bytes = Uint8Array.from(atob('${bytes.toString('base64')}'), (c) => c.charCodeAt())
        list.items.add(new File([bytes], 'export.xlsx', { type: '${type}' }))
        input.files = list.files
        input.dispatchEvent(new Event('change'))
      }`)
    await click('dialog [data-act=' + act + ']')
  }
  const chooseCategory = async (term) => {
    await click(category)
    await keys(term + '\uE007')
  }
  const chooseAutomatic = async () => {
    await click(category)
    const offered = await text('.catList [data-cat=""]')
    await click('.catList [data-cat=""]')
    return offered
  }
  // Goes from window to window through their buttons and returns the title of each. None of them
  // may be wider than the screen.
  const walk = (...acts) =>
    page(`
      const titles = []
      for (const act of ${JSON.stringify(acts)}) {
        const form = document.querySelector('dialog form')
        form.querySelector('[data-act="' + act + '"]').click()
        for (let i = 0; i < 100 && document.querySelector('dialog form') === form; i++)
          await new Promise((done) => setTimeout(done, 20))
        const { scrollWidth, clientWidth } = document.querySelector('dialog')
        titles.push(
          document.querySelector('dialog h2').innerText + (scrollWidth > clientWidth ? ' is too wide' : ''),
        )
      }
      return titles`)
  // One entry per line of the settings: "title / hint → what is set".
  const settingLines = () =>
    page(`
      const set = (row) => {
        const control = row.querySelector('select, input')
        if (!control) return row.querySelector('b')?.innerText
        return control.selectedOptions?.[0].text ?? (control.checked ? 'an' : 'aus')
      }
      return [...document.querySelectorAll('dialog .prefRow')].map((row) =>
        [row.querySelector('span').innerText.replace('\\n', ' / '), set(row)].filter(Boolean).join(' → '),
      )`)
  const pageNames = () => page('return Object.keys((await import("/ui/pages.mjs")).pages())')
  return { inImport, chooseFile, chooseCategory, chooseAutomatic, walk, settingLines, pageNames }
}

// The invented banks, or the data that a test changes, are left behind even if it fails.
const wrappers = ({ t, page, open }) => ({
  bankTest: (name, run) =>
    t.test(name, async () => {
      try {
        await run()
      } finally {
        await page(withoutBanks)
      }
    }),
  bookingTest: (name, run) =>
    t.test(name, async () => {
      await open('transactions')
      await page(withBookings + 'window.saved = structuredClone(app.data)')
      try {
        await run()
      } finally {
        await page(
          withBookings +
            `
            const { clearFilters } = await import('/ui/transactions.mjs')
            for (const dialog of document.querySelectorAll('dialog')) dialog.close()
            Object.assign(app, { data: window.saved, hidden: false })
            clearFilters()
            prepare(app.data)
            render()`,
        )
      }
    }),
})
// Without a data folder the app shows the data of the demo.
const demo = async (t) => (await startServer(t, /localhost:\d+\s/)).origin
// Runs the tests of one topic with real clicks. They are skipped when no Firefox is installed,
// unless PIEPEN_UI_TESTS=required. Serve starts what the browser opens and resolves with its origin.
export const uiTest = (topic, run, serve = demo) =>
  test(
    'Firefox: ' + topic,
    { skip: !firefox && !required && 'Firefox not installed', timeout: 240000 },
    async (t) => {
      assert.ok(firefox, 'Firefox is required for the UI tests')
      const origin = await serve(t)
      let ui
      try {
        ui = { t, ...(await browser(t, origin)) }
      } catch (error) {
        // Only CI must run these tests. Locally a stuck browser is no app failure.
        if (!(error instanceof BrowserUnavailable) || required) throw error
        return t.skip('Firefox did not start: ' + error.message)
      }
      await ui.open('overview')
      await run({ ...ui, ...wrappers(ui), ...actions(ui) })
    },
  )
