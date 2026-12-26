// Real clicks in headless Firefox through WebDriver BiDi. Pages, dialogs and the
// category picker broke in Firefox before while every unit test still passed.
// Skipped when no Firefox is installed, unless PIEPEN_UI_TESTS=required.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { copyFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { totpCode } from '../server/credentials.mjs'
import { day, distance, month } from '../shared/dates.mjs'
import { excelFile, finanzguruFile } from './excel-file.mjs'

const firefox = [
  process.env.FIREFOX,
  'C:/Program Files/Mozilla Firefox/firefox.exe',
  '/usr/bin/firefox',
  '/Applications/Firefox.app/Contents/MacOS/firefox',
].find((path) => path && existsSync(path))
const required = process.env.PIEPEN_UI_TESTS === 'required'
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
// Names the step that hangs instead of waiting for the overall test timeout.
function within(promise, label, ms = 20000) {
  // Made here, so it tells which line of a test waits.
  const error = Error('Timed out: ' + label)
  let timer
  const limit = new Promise((_, reject) => {
    timer = setTimeout(reject, ms, error)
  })
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer))
}

function stop(child) {
  if (child.exitCode !== null) return
  if (process.platform === 'win32')
    try {
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    } catch {}
  else child.kill('SIGKILL')
}

function output(child, pattern) {
  const found = new Promise((resolve, reject) => {
    let text = ''
    const read = (chunk) => {
      text += chunk
      const match = pattern.exec(text)
      if (match) resolve(match)
    }
    child.stdout.on('data', read)
    child.stderr.on('data', read)
    child.once('exit', () => reject(Error('Process ended early:\n' + text.slice(-2000))))
  })
  return within(found, 'output ' + pattern)
}

class BrowserUnavailable extends Error {}
const prefs = [
  'browser.shell.checkDefaultBrowser", false',
  'datareporting.policy.dataSubmissionEnabled", false',
  'toolkit.telemetry.reportingpolicy.firstRun", false',
  'app.update.disabledForTesting", true',
]
// Opens a session in a Firefox that was just started.
async function connect(t, fox) {
  const [, address] = await output(fox, /WebDriver BiDi listening on (ws:\/\/\S+)\s/)
  const socket = new WebSocket(address + '/session')
  t.after(() => socket.close())
  await within(once(socket, 'open'), 'WebSocket')
  let id = 0
  const pending = new Map(),
    errors = []
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data)
    if (message.method === 'log.entryAdded' && message.params.level === 'error')
      errors.push(message.params.text)
    if (!message.id || !pending.has(message.id)) return
    const [resolve, reject] = pending.get(message.id)
    pending.delete(message.id)
    if (message.type === 'error') reject(Error(message.error + ': ' + message.message))
    else resolve(message.result)
  }
  const send = (method, params, ms) =>
    within(
      new Promise((resolve, reject) => {
        pending.set(++id, [resolve, reject])
        socket.send(JSON.stringify({ id, method, params }))
      }),
      method,
      ms,
    )
  await send('session.new', { capabilities: {} }, 8000)
  return { send, errors }
}
// Headless Firefox sometimes never names its address or never answers the first command, so a
// stuck start is retried with a fresh process and profile.
async function launch(t) {
  for (let attempt = 1; ; attempt++) {
    const profile = mkdtempSync(join(tmpdir(), 'piepen-firefox-'))
    writeFileSync(join(profile, 'user.js'), prefs.map((p) => 'user_pref("' + p + ');\n').join(''))
    const fox = spawn(
      firefox,
      [
        '--headless',
        '--no-remote',
        '--profile',
        profile,
        '--remote-debugging-port',
        '0',
        // On a blank page the address bar has the focus, and no field would notice being left.
        'data:text/html,<p>Piepen',
      ],
      { windowsHide: true, env: { ...process.env, MOZ_CRASHREPORTER_DISABLE: '1' } },
    )
    t.after(async () => {
      stop(fox)
      for (let i = 0; i < 20; i++)
        try {
          rmSync(profile, { recursive: true, force: true })
          break
        } catch {
          await sleep(250)
        }
    })
    try {
      return await connect(t, fox)
    } catch (error) {
      stop(fox)
      if (attempt === 3) throw new BrowserUnavailable(error.message)
      t.diagnostic('Firefox is started again: ' + error.message)
      await sleep(3000)
    }
  }
}

// A new installation with a data folder of its own. Enable Banking knows one application, which is
// complete when it is asked for the third time.
async function newInstallation(t) {
  const port = 55600 + Math.floor(Math.random() * 400)
  const origin = 'http://localhost:' + port
  const data = mkdtempSync(join(tmpdir(), 'piepen-setup-'))
  const enableBanking = `
    let asked = 0
    globalThis.fetch = async (url) => {
      if (!url.endsWith('/application')) return Response.json({ aspsps: [{ name: 'Nordbank' }] })
      const active = ++asked > 2
      const redirect_urls = active ? ['${origin}/callback'] : []
      return Response.json({ name: 'Testfirma', environment: 'PRODUCTION', redirect_urls, active })
    }`
  const server = spawn(
    process.execPath,
    ['--import', 'data:text/javascript,' + encodeURIComponent(enableBanking), 'server.mjs'],
    {
      env: {
        ...process.env,
        FM_ORIGIN: origin,
        FM_PORT: String(port),
        FM_BIND: '127.0.0.1',
        FM_DATA: data,
        FM_KEY: randomBytes(32).toString('hex'),
        EB_APP_ID: '',
        EB_KEY_FILE: '',
      },
      windowsHide: true,
    },
  )
  t.after(async () => {
    const ended = server.exitCode ?? server.signalCode ?? once(server, 'exit')
    stop(server)
    await ended
    rmSync(data, { recursive: true, force: true, maxRetries: 10 })
  })
  const [, token] = await output(server, /#setup=(\S+)/)
  return { address: origin + '/', token }
}

async function browser(t) {
  const port = 55190 + Math.floor(Math.random() * 400)
  const server = spawn(process.execPath, ['server.mjs'], {
    env: {
      ...process.env,
      FM_ORIGIN: 'http://localhost:' + port,
      FM_PORT: String(port),
      FM_BIND: '127.0.0.1',
      FM_KEY: '',
      EB_APP_ID: '',
      EB_KEY_FILE: '',
    },
    windowsHide: true,
  })
  t.after(() => stop(server))
  await output(server, /localhost:\d+\s/)

  const { send, errors } = await launch(t)
  await send('session.subscribe', { events: ['log.entryAdded'] })
  const context = (await send('browsingContext.getTree', {})).contexts[0].context
  const resize = (width = 1000, height = 900) =>
    send('browsingContext.setViewport', { context, viewport: { width, height } })
  await resize()
  // The app checks the server every 15 seconds, which could happen between any two steps of a
  // test. Tests that need a check start it themselves.
  // Most tests look at the German texts. A new installation starts without a language, and so does
  // a browser that opens the app for the first time.
  await send('script.addPreloadScript', {
    functionDeclaration: `() => {
      window.setInterval = () => 0
      const known = location.protocol === 'file:' || location.port === '${port}'
      if (known && !sessionStorage.newcomer) localStorage['piepen-language'] ??= 'de'
    }`,
  })

  // Runs an async function body in the page and returns its JSON result.
  const page = async (body) => {
    const result = await send('script.evaluate', {
      expression: '(async () => JSON.stringify(await (async () => {' + body + '})()))()',
      target: { context },
      awaitPromise: true,
    })
    if (result.type === 'exception') throw Error(result.exceptionDetails.text)
    return JSON.parse(result.result.value ?? 'null')
  }
  const settle = () => page('await new Promise((r) => setTimeout(r, 300))')
  const pointer = async (x, y) => {
    await send('input.performActions', {
      context,
      actions: [
        {
          type: 'pointer',
          id: 'mouse',
          parameters: { pointerType: 'mouse' },
          actions: [
            { type: 'pointerMove', x, y },
            { type: 'pointerDown', button: 0 },
            { type: 'pointerUp', button: 0 },
          ],
        },
      ],
    })
    await settle()
  }
  const click = async (selector) => {
    // The page may be drawn anew during the wait, so the element is looked up again.
    const box = await page(
      'const find = () => document.querySelector(' +
        JSON.stringify(selector) +
        ');' +
        'if (!find()) return null; find().scrollIntoView({ block: "nearest" });' +
        'await new Promise((r) => setTimeout(r, 200)); const b = find().getBoundingClientRect();' +
        'return [Math.round(b.left + b.width / 2), Math.round(b.top + b.height / 2)]',
    )
    assert.ok(box, 'Element not found: ' + selector)
    await pointer(...box)
  }
  const keys = async (text) => {
    await send('input.performActions', {
      context,
      actions: [
        {
          type: 'key',
          id: 'keyboard',
          actions: [...text].flatMap((value) => [
            { type: 'keyDown', value },
            { type: 'keyUp', value },
          ]),
        },
      ],
    })
    await settle()
  }
  const load = async (method, params) => {
    // A picture that is broken off while it loads counts as an error of the page.
    await page('await Promise.allSettled([...document.images].map((img) => img.decode()))')
    await send('browsingContext.' + method, { context, wait: 'complete', ...params })
    await page(
      'for (let i = 0; i < 100 && !document.querySelector("main")?.children.length; i++)' +
        ' await new Promise((r) => setTimeout(r, 50))',
    )
  }
  const open = (hash, address = 'http://localhost:' + port + '/') =>
    load('navigate', { url: address + '#' + hash })
  const reload = () => load('reload')
  return { page, click, pointer, keys, open, reload, resize, errors }
}

// Opens bookings that a test adds to the demo.
const withBookings = `
  const { app } = await import('/ui/state.mjs')
  const { render } = await import('/ui/render.mjs')
  const { edit, pendingDialog } = await import('/ui/transactions.mjs')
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
const withPurchases = `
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
const withPayPal =
  withBookings +
  withPurchases +
  `
  const { category } = await import('/shared/engine.mjs')
  const { changeShop, removeShop } = await import('/shared/merchants.mjs')
  const { shopTitle } = await import('/ui/categories.mjs')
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
const withContracts =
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
const withPerson =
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
const withFollowers =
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
const withNews =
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
const withBanks = `
  const { app, example } = await import('/ui/state.mjs')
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
const saves = `
  window.server.answers.save = ({ state }) => {
    window.server.state = state
    return { version: ++window.server.version }
  }`
const withoutBanks = `
  const { app, example, unfolded } = await import('/ui/state.mjs')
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

test(
  'Firefox: pages, dialogs and the category picker work with real clicks',
  { skip: !firefox && !required && 'Firefox not installed', timeout: 420000 },
  async (t) => {
    assert.ok(firefox, 'Firefox is required for the UI tests')
    let session
    try {
      session = await browser(t)
    } catch (error) {
      // Only CI must run these tests. Locally a stuck browser is no app failure.
      if (!(error instanceof BrowserUnavailable) || required) throw error
      return t.skip('Firefox did not start: ' + error.message)
    }
    const { page, click, pointer, keys, open, reload, resize, errors } = session
    const text = (selector) =>
      page('return document.querySelector(' + JSON.stringify(selector) + ')?.innerText ?? null')
    // Waits until the text of an element matches, for example after the next poll.
    const until = async (selector, pattern) => {
      let found
      for (let i = 0; i < 40; i++) {
        // While the page is loaded anew it cannot answer.
        found = await text(selector).catch((error) => error.message)
        if (pattern.test(found)) return found
        await sleep(100)
      }
      assert.fail(selector + ' shows ' + found + ' instead of ' + pattern)
    }
    // Leaves the invented banks behind even if the test fails.
    const bankTest = (name, run) =>
      t.test(name, async () => {
        try {
          await run()
        } finally {
          await page(withoutBanks)
        }
      })
    // Puts the data of the demo back even if the test fails.
    const bookingTest = (name, run) =>
      t.test(name, async () => {
        await open('transactions')
        await page(withBookings + 'window.saved = structuredClone(app.data)')
        try {
          await run()
        } finally {
          await page(
            withBookings +
              `
              for (const dialog of document.querySelectorAll('dialog')) dialog.close()
              Object.assign(app, { data: window.saved, hidden: false, merchantFilter: '', reviewOnly: false })
              prepare(app.data)
              render()`,
          )
        }
      })
    // Amounts carry a no-break space.
    const spaced = (value) => JSON.parse(JSON.stringify(value).replaceAll('\u00a0', ' '))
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
    const mainDialog = 'dialog:not(.catPicker)'
    const saving = mainDialog + ' form > .primary'
    const visible = (selector) =>
      page('return !!document.querySelector(' + JSON.stringify(selector) + ')?.checkVisibility()')
    const category = '.txCategory .catPick button'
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
    await open('overview')
    const everyPage = await page('return Object.keys((await import("/ui/render.mjs")).pages())')
    assert.equal(everyPage.length, 16)

    await t.test('addresses from older versions lead to the English ones', async () => {
      for (const [former, id] of [
        ['%C3%BCbersicht', 'overview'],
        ['buchungen', 'transactions'],
        ['vertraege', 'contracts'],
        ['pr%C3%BCfen', 'review'],
        ['statistik', 'statistics'],
      ]) {
        await open(former)
        const state = await page(
          'const { app } = await import("/ui/state.mjs"); return { page: app.page, hash: location.hash }',
        )
        assert.deepEqual(state, { page: id, hash: '#' + id })
      }
    })

    await t.test('every page renders', async () => {
      for (const name of everyPage) {
        await open(encodeURI(name))
        const state = await page(
          'const { app } = await import("/ui/state.mjs");' +
            'return { page: app.page.toLowerCase(), text: document.querySelector("main").innerText.length,' +
            ' selected: document.querySelector("nav [aria-current=page]")?.innerText.trim() }',
        )
        assert.equal(state.page, name)
        assert.ok(state.text > 20, name + ' is empty')
        assert.ok(state.selected, name + ' has no selected tab')
      }
      assert.deepEqual(errors, [])
    })

    await t.test('the demo file shows its icons without a server and other files', async () => {
      // Each merchant that has an icon and whether the icon was loaded.
      const icons = (parent) =>
        page(`
        const images = [...document.querySelectorAll('${parent} .imageLogo img')]
        await Promise.allSettled(images.map((image) => image.decode()))
        return images.map((image) => [
          image.parentElement.nextElementSibling.innerText.split('\\n')[0],
          image.naturalWidth > 0,
        ])`)
      await open('transactions')
      const served = await icons('main')
      assert.ok(served.length > 20)
      const folder = mkdtempSync(join(tmpdir(), 'piepen-demo-'))
      try {
        const copy = join(folder, 'Piepen.html')
        copyFileSync('Piepen.html', copy)
        await open('transactions', pathToFileURL(copy).href)
        assert.equal(await page('return location.protocol'), 'file:')
        assert.deepEqual(await icons('main'), served)
        // The list of all merchants names many more. They have a drawn logo or their initials.
        await click('[data-act=settings]')
        await click('[data-act=manageShops]')
        const listed = await icons('.shopList')
        assert.ok(listed.length >= new Set(served.map(([name]) => name)).size)
        assert.ok([...served, ...listed].every(([, loaded]) => loaded))
        assert.ok(
          await page('return document.querySelectorAll(".shopList .initials").length > 100'),
        )
        assert.deepEqual(errors, [])
      } finally {
        await open('overview')
        rmSync(folder, { recursive: true, force: true })
      }
    })

    await t.test('a transaction dialog opens and closes on a backdrop click', async () => {
      await open('transactions')
      await click('main [data-act^="edit-"]')
      assert.equal(
        await page('return document.querySelector(' + JSON.stringify(mainDialog) + ').open'),
        true,
      )
      // Firefox does not open a select if its mousedown is cancelled.
      await page(
        'window.pressed = 0; document.querySelector("[name=assignment]")' +
          '.addEventListener("mousedown", (e) => { if (!e.defaultPrevented) window.pressed++ })',
      )
      // The assignment sits in the folded line of the contract.
      await click('.txContractBox summary')
      // Escape would close the whole dialog. A second click closes the open list.
      await click('[name=assignment]')
      await click('[name=assignment]')
      assert.equal(await page('return window.pressed'), 2)
      assert.equal(
        await page('return document.querySelector(' + JSON.stringify(mainDialog) + ').open'),
        true,
      )
      await pointer(10, 10)
      assert.equal(
        await page('return document.querySelector(' + JSON.stringify(mainDialog) + ').open'),
        false,
      )
    })

    await t.test('evaluations lead back to where they were opened', async () => {
      await open('overview')
      const result = await page(`
        const { app } = await import('/ui/state.mjs')
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
        const q = (s) => document.querySelector(s)
        const press = async (s) => { q(s).click(); await sleep(150); return app.page }
        const back = '.head [data-act^="goto-"]'
        const path = []
        for (const tab of ['overview', 'contracts', 'analysis']) {
          await press('nav [data-act="goto-' + tab + '"]')
          const page = await press('main [data-act="goto-' + (tab === 'contracts' ? 'fixed' : 'statistics') + '"]')
          const marked = q('nav .selected').dataset.act
          path.push([page, marked, await press(back)])
        }
        // The period stays the same on the way into an evaluation and back.
        await press('[data-act="older"]')
        const month = q('.calendarNav b').textContent
        await press('[data-act="goto-spending"]')
        const inside = q('.calendarNav b').textContent === month
        await press(back)
        const kept = q('.calendarNav b').textContent === month
        await press('nav [data-act="goto-analysis"]')
        const reset = app.monthOffset
        return { path, inside, kept, reset }`)
      assert.deepEqual(result, {
        path: [
          ['statistics', 'goto-overview', 'overview'],
          ['fixed', 'goto-contracts', 'contracts'],
          ['statistics', 'goto-analysis', 'analysis'],
        ],
        inside: true,
        kept: true,
        reset: 0,
      })
    })

    await bookingTest(
      'the history of the monthly balance holds periods that are over',
      async () => {
        await open('statistics')
        const shown = () =>
          page(`
          const text = (el) => el.innerText.replace(/\\s+/g, ' ')
          return {
            period: text(document.querySelector('.calendarNav b')),
            rest: text(document.querySelector('.net')),
            history: [...document.querySelectorAll('.monthTrail button')].map(text),
            about: [...document.querySelectorAll('main h2 + p')].map(text),
          }`)
        const show = (change) =>
          page(`
          const { app } = await import('/ui/state.mjs')
          const { prepare } = await import('/shared/engine.mjs')
          ${change}
          prepare(app.data);
          (await import('/ui/render.mjs')).render()`)
        try {
          for (const [until, name] of [
            ['month', 'Kalendermonat'],
            ['salary', 'Gehaltszeitraum'],
          ]) {
            await show("app.monthOffset = 0; app.data.availableUntil = '" + until + "'")
            const now = await shown()
            assert.match(now.rest, /^Frei verfügbar /)
            assert.deepEqual(now.about, ['Was je ' + name + ' übrig war'])
            assert.equal(now.history.length, 6)
            const month = now.period.slice(0, 3)
            assert.deepEqual(
              now.history.filter((line) => line.startsWith(month)),
              [],
              month + ' is not over',
            )

            // The newest one leads to the period before. Its history is the same.
            await click('.monthTrail button:last-child')
            const last = await shown()
            assert.match(last.rest, /^Übrig /)
            assert.deepEqual(last.history, now.history)
            const matches = ({ period, rest, history }) =>
              history.at(-1).startsWith(period.slice(0, 3)) &&
              history.at(-1).endsWith(rest.replace('Übrig', ''))
            assert.ok(matches(last), JSON.stringify(last))

            // An older one is the last of its own history.
            await click('.monthTrail button:nth-child(5)')
            const older = await shown()
            assert.ok(matches(older), JSON.stringify(older))
            assert.equal(older.history.at(-1), now.history[4])
          }

          // At the beginning there is nothing to look back on.
          await show(`
          app.monthOffset = 0
          app.data.availableUntil = 'month'
          app.data.rows = app.data.rows.filter((r) => r.date.slice(0, 7) === app.today.slice(0, 7))`)
          assert.deepEqual(
            await page("return [...document.querySelectorAll('main h2')].map((x) => x.innerText)"),
            ['Im Detail'],
          )
        } finally {
          await show('app.monthOffset = 0')
        }
        assert.deepEqual(errors, [])
      },
    )
    await t.test('evaluations open their bookings and keep budgets', async () => {
      await open('analysis')
      const result = await page(`
        const { app } = await import('/ui/state.mjs')
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
        const q = (s) => document.querySelector(s)
        const go = async (id) => { location.hash = id; await sleep(150) }
        // The overview leads to every evaluation and agrees with the pages behind it.
        const { evaluations } = await import('/ui/render.mjs')
        const linked = new Set(
          [...document.querySelectorAll('.hub [data-act^="goto-"]')].map((b) => b.dataset.act.slice(5)),
        )
        const unlinked = Object.keys(evaluations).filter((id) => id !== 'analysis' && !linked.has(id))
        const left = q('.sumLines .rest b').textContent
        const empty = []
        for (const id of linked) {
          await go(id)
          if (!q('.insights section') || /NaN|undefined|Infinity/.test(q('main').textContent)) empty.push(id)
        }
        await go('statistics')
        const same = left === q('.net strong').textContent
        await go('year')
        q('[data-act^="entries-"]').click()
        await sleep(150)
        const listed = { page: app.page, rows: document.querySelectorAll('#results .row').length > 0 }
        q('.expenseFilter [data-act="goto-year"]').click()
        await sleep(150)
        const back = app.page
        await go('spending')
        q('[data-act="older"]').click()
        q('[data-act="compareCategory-0"]').click()
        const bars = document.querySelectorAll('dialog .columns button')
        bars[0].click()
        const detail = q('dialog .columnDetail').textContent === bars[0].ariaLabel
        q('dialog [data-act^="entries-"]').click()
        await sleep(150)
        q('.expenseFilter [data-act="goto-spending"]').click()
        await sleep(150)
        const offset = app.monthOffset
        q('[data-act="newer"]').click()
        await go('budgets')
        q('[data-act="budget-Mobilität"]').click()
        q('dialog [name=limit]').value = '1,50'
        q('dialog form').requestSubmit()
        await sleep(300)
        const over = q('[data-act="budget-Mobilität"]').textContent.includes('zu viel')
        q('[data-act="budget-Mobilität"]').click()
        q('[data-act="removeBudget"]').click()
        await sleep(300)
        const removed = !q('[data-act="budget-Mobilität"]')
        // Every account counts for the emergency fund until some are selected.
        await go('reserve')
        const chosen = async (...names) => {
          q('[data-act="reserve"]').click()
          for (const name of names) q('dialog [name="account-' + name + '"]').click()
          q('dialog form').requestSubmit()
          await sleep(300)
          return app.data.reserve.accounts || 'all'
        }
        const reserve = [await chosen('card'), await chosen('card')]
        // A folded part stays open when the page is drawn again.
        q('[data-fold="reserve"] summary').click()
        await sleep(50)
        q('[data-act="eye"]').click()
        const open = q('[data-fold="reserve"]').open
        const visible = []
        for (const id of Object.keys(evaluations)) {
          await go(id)
          // The threshold for new merchants is no amount of the user.
          const text = q('main').textContent.replace('ab 20 €', '')
          if (/\\d €/.test(text) || q('.columns')) visible.push(id)
        }
        q('[data-act="eye"]').click()
        return { unlinked, empty, same, listed, back, detail, offset, over, removed, reserve, open, visible }`)
      assert.deepEqual(result, {
        unlinked: [],
        empty: [],
        same: true,
        listed: { page: 'transactions', rows: true },
        back: 'year',
        detail: true,
        offset: -1,
        over: true,
        removed: true,
        reserve: [['main', 'savings'], 'all'],
        open: true,
        visible: [],
      })
    })

    await bankTest(
      'a transfer that is suggested can be opened, confirmed and rejected',
      async () => {
        await open('transactions')
        // Four pairs, the newest first. The owner is on one side only, so all of them need a person.
        await page(`
        const { app } = await import('/ui/state.mjs')
        const { render } = await import('/ui/render.mjs')
        const { day, prepare, unnamed } = await import('/shared/engine.mjs')
        const owner = 'Alex Beispiel'
        app.data.ownerNames = [owner]
        const names = [[owner, unnamed], [owner, 'Bonus'], [unnamed, owner], [owner, unnamed]]
        names.forEach(([from, to], i) => {
          const date = day(app.today, -i)
          const amount = 11100 * (i + 1)
          app.data.rows.push(
            { account: 'main', date, name: from, note: '', amount: -amount },
            { account: 'savings', date, name: to, note: '', amount },
          )
        })
        app.data.rows.sort((a, b) => b.date.localeCompare(a.date))
        prepare(app.data)
        render()
        window.pairs = () => ({
          open: document.querySelector('[data-fold=transfers]').open,
          note: document.querySelector('[data-fold=transfers] summary small').textContent,
          amounts: [...document.querySelectorAll('.pair > b')].map((b) => parseInt(b.textContent)),
          focus: document.activeElement.dataset.act,
        })
        window.sides = (amount) =>
          app.data.rows
            .filter((r) => Math.abs(r.amount) === amount)
            .sort((a, b) => a.amount - b.amount)
            .map((r) => (r.transfer ? 'transfer' : r.noTransfer ? 'none' : 'open'))`)
        const state = () => page('return window.pairs()')
        const sides = (amount) => page('return window.sides(' + amount + ')')
        await click('[data-fold=transfers] > summary')
        const { focus, ...shown } = await state()
        assert.deepEqual(shown, { open: true, note: '4 Vorschläge', amounts: [111, 222, 333, 444] })
        assert.equal(
          await page('return document.querySelector(".pair").getAttribute("aria-label")'),
          'Von Girokonto an Tagesgeld',
        )

        await click('.pairArrow + .pairSide')
        assert.match(await text('dialog .txSummary'), /Bankbuchung[^]*111,00/)
        assert.match(await text('dialog .txFacts'), /Von\s+Keine Angabe der Bank\s+An\s+Tagesgeld/)
        await page('document.querySelector("dialog").close()')

        // The next suggestion moves up, so the second click of a double click must not decide it.
        await page(`
        const press = () => document.querySelector('[data-act="confirmPair-0"]').click()
        press()
        while (document.querySelectorAll('.pair').length > 3) await new Promise((r) => setTimeout(r, 5))
        press()
        await new Promise((r) => setTimeout(r, 700))`)
        assert.deepEqual(await state(), {
          open: true,
          note: '3 Vorschläge',
          amounts: [222, 333, 444],
          focus: 'confirmPair-0',
        })
        assert.deepEqual(await sides(11100), ['transfer', 'transfer'])
        assert.deepEqual(await sides(22200), ['open', 'open'])

        // The side of the owner stays available for the right counter booking.
        for (const [amount, expected] of [
          [22200, ['open', 'none']],
          [33300, ['none', 'open']],
        ]) {
          await click('[data-act="rejectPair-0"]')
          assert.deepEqual(await sides(amount), expected)
          await sleep(500)
        }
        assert.deepEqual(await state(), {
          open: true,
          note: '1 Vorschlag',
          amounts: [444],
          focus: 'rejectPair-0',
        })
        await click('[data-act="confirmPair-0"]')
        assert.equal(await text('[data-fold=transfers]'), null)
      },
    )

    await t.test('the category picker searches, selects and saves', async () => {
      await open('transactions')
      const index = await page(
        'const button = document.querySelector("main [data-act^=edit-]");' +
          'return Number(button.dataset.act.slice(5))',
      )
      await click('main [data-act="edit-' + index + '"]')
      await click('.txCategory .catPick button')
      assert.equal(await page('return document.querySelector(".catPicker").open'), true)
      // The category in effect is marked in the list, not only named above it.
      const marked = await page(
        'const item = document.querySelector(".catList [aria-current]");' +
          'return { cat: item?.dataset.cat, automatic: !!item?.querySelector("em"),' +
          ' reset: !!document.querySelector(\'.catList [data-cat=""]\'),' +
          ' field: document.querySelector("#cat").value }',
      )
      assert.equal(marked.field, '')
      assert.ok(marked.cat, 'an automatic category is highlighted')
      assert.deepEqual([marked.automatic, marked.reset], [true, false])
      await keys('restaurants\uE007')
      const chosen = await page(
        'return { picker: document.querySelector(".catPicker").open,' +
          ' value: document.querySelector("#cat").value,' +
          ' label: document.querySelector(".txCategory .catPick button").innerText }',
      )
      assert.deepEqual([chosen.picker, chosen.value], [false, 'Restaurants'])
      assert.match(chosen.label, /Restaurants/)
      await click(saving)
      const saved = await page(
        'const { app } = await import("/ui/state.mjs");' +
          'return { cat: app.data.rows[' +
          index +
          '].cat, open: document.querySelector(' +
          JSON.stringify(mainDialog) +
          ').open }',
      )
      assert.deepEqual(saved, { cat: 'Restaurants', open: false })
      assert.deepEqual(errors, [])
    })

    await bookingTest('Pending card details tell the purchase from the later booking', async () => {
      const shown = await page(
        withBookings +
          `
          const read = () => [q('dialog .txSummary small').textContent, facts().at(-1)]
          const later = { date: day(app.today, 12) }
          hold({ ...later, purchaseDate: day(app.today, -13) })
          const dated = read()
          hold({ ...later, noBookingEstimate: true })
          return { dated, open: read()[1], dates: [day(app.today, -13), later.date].map(longDate) }`,
      )
      const [purchase, posting] = shown.dates
      assert.deepEqual(shown.dated, [purchase, 'Buchung: Voraussichtlich ' + posting])
      assert.equal(shown.open, 'Buchung: Noch offen')
    })

    await bookingTest('an open booking says who paid whom and shows the known number', async () => {
      const { dates, shown } = await page(
        withBookings +
          `
          const iban = 'DE00111122223333444455'
          const own = { name: 'Alex Beispiel', cat: 'Umbuchung' }
          const rows = {
            expense: booking({ amount: -4000, name: 'Jonas Muster', iban, note: '4711 Konzert' }),
            income: booking({ amount: 1500, name: 'Lena Muster', iban }),
            transfer: booking({ amount: -12300, ...own }),
            mirror: booking({ account: 'savings', amount: 12300, ...own }),
            nameless: booking({ amount: -900, name: unnamed }),
            numbered: booking({ amount: -800, name: unnamed, iban }),
            card: booking({ purchaseDate: day(app.today, -2) }),
            sameDay: booking({ purchaseDate: app.today }),
            reserved: booking({ reservedOn: day(app.today, -1) }),
          }
          const read = () => [q('dialog .txSummary small').textContent, ...facts()]
          const shown = {}
          for (const name in rows) {
            show(rows[name])
            shown[name] = read()
          }
          hold({ iban, note: 'Rechnung 118' })
          shown.pending = read()
          return { shown, dates: [0, -1, -2].map((n) => longDate(day(app.today, n))) }`,
      )
      const [today, yesterday, before] = dates
      const own = 'Girokonto'
      const number = 'DE00 1111 2222 3333 4444 55'
      const from = [today, 'Von: ' + own]
      assert.deepEqual(shown, {
        expense: [...from, 'An: Jonas Muster\n' + number, 'Zweck: 4711 Konzert'],
        income: [today, 'Von: Lena Muster\n' + number, 'An: ' + own],
        transfer: [...from, 'An: Tagesgeld'],
        mirror: [...from, 'An: Tagesgeld'],
        nameless: [...from, 'An: Keine Angabe der Bank'],
        numbered: [...from, 'An: ' + number],
        card: [...from, 'An: Testladen', 'Kaufdatum: ' + before],
        sameDay: [...from, 'An: Testladen'],
        reserved: [...from, 'An: Testladen', 'Im Budget: Seit ' + yesterday],
        pending: [
          today,
          'Kategorie: Sonstiges',
          'Von: ' + own,
          'An: Testladen\n' + number,
          'Zweck: Rechnung 118',
          'Buchung: Voraussichtlich ' + today,
        ],
      })
      assert.deepEqual(errors, [])
    })

    await bookingTest('the purpose stays readable and the original within reach', async () => {
      const reference = '1234567890123/PP.1234.PP/.'
      const coded =
        'mandatereference:,creditorid:,remittanceinformation:' +
        reference +
        ' Kauf <Test> RG1/01.12.'
      const long = 'Entgelt '.repeat(40).trim()
      // PayPal leaves a gap where the name of the shop belongs.
      const gap = reference + ' , Ihr Einkauf bei'
      const dots = '1234567890123 PP.1234.PP . ....., Ihr Einkauf bei .....'
      const shown = await page(
        withBookings +
          `
          const read = () => {
            const purpose = facts().find((line) => line.startsWith('Zweck: '))
            return [purpose?.slice(7), [...document.querySelectorAll('dialog .txRaw dd')].map((el) => el.textContent)]
          }
          const list = ${JSON.stringify([coded, '1.  Rate 2026', reference, '', long, gap, dots, '🎉'])}
          const booked = list.map((note) => {
            show(booking({ note }))
            return read()
          })
          show(booking({ note: 'Kauf', mcc: '5411' }))
          const mcc = [...read(), q('#txSource').textContent]
          hold({ note: ${JSON.stringify(coded)} })
          return { booked, mcc, pending: read() }`,
      )
      const start = 'Entgelt '.repeat(20).trim()
      assert.deepEqual(shown, {
        booked: [
          ['Kauf <Test> RG1/01.12.', [coded]],
          ['1. Rate 2026', []],
          [reference, []],
          [null, []],
          [start + ' … mehr', []],
          [null, [gap]],
          [null, [dots]],
          ['🎉', []],
        ],
        mcc: ['Kauf', ['5411'], 'Händlercode der Bank'],
        pending: ['Kauf <Test> RG1/01.12.', [coded]],
      })
      // The rest of a long purpose folds out in place.
      await page(withBookings + 'show(booking({ note: ' + JSON.stringify(long) + ' }))')
      const purpose = () => page(withBookings + "return facts().at(-1).replace(/^Zweck: /, '')")
      await click('[data-act=wholePurpose]')
      assert.equal(await purpose(), long + ' weniger')
      await click('[data-act=wholePurpose]')
      assert.equal(await purpose(), start + ' … mehr')
    })

    await bookingTest('the chart of a booking sums up its months in few words', async () => {
      const { months, ...shown } = await page(
        withBookings +
          `
          const name = 'Test Cafe'
          const first = month(app.today, -2, 1)
          const chart = () => ({
            lines: [...document.querySelectorAll('dialog .trendLine')].map((el) => el.innerText.split('\\n')),
            scale: [...document.querySelectorAll('.txBars > div > span')].map((el) => el.textContent),
            average: !!q('.txAverage'),
          })
          const tap = (index) => {
            document.querySelectorAll('.txBars [data-detail]')[index].click()
            return q('.txMonth').textContent
          }
          const only = booking({ name, amount: -1640 })
          show(only)
          const single = chart()
          booking({ name, amount: -450 })
          booking({ name, amount: -910, date: first })
          show(only)
          const several = { ...chart(), taps: [tap(9), tap(10)] }
          for (let i = 0; i < 3; i++) booking({ name, amount: -1000 })
          show(only)
          const many = q('.txMonth').textContent
          // Without a chart the way to the other bookings stays.
          const bare = () => [!!q('dialog .merchantTrend'), facts().at(-1)]
          app.hidden = true
          show(only)
          const masked = bare()
          app.hidden = false
          show(booking({ name: 'Testarchiv', date: month(app.today, -12, 1) }))
          const old = bare()
          // Money that comes in has a chart of its own. What went the other way is no part of it.
          const last = month(app.today, -1, 1)
          const [out, wage] = [[-2000, first], [300000, first], [300000, last]].map(([amount, date]) =>
            booking({ name: 'Testfirma', amount, date }),
          )
          show(wage)
          const income = { ...chart(), taps: [tap(10), tap(11)] }
          show(out)
          const spent = chart().lines
          // The current month only counts once there is income.
          booking({ name: 'Testfirma', amount: 30000 })
          show(booking({ name: 'Testfirma', amount: 1500 }))
          const arrived = chart().lines
          show(only)
          const months = [app.today, last, first].map((d) => date(d, { month: 'long' }))
          return { single, several, many, masked, old, income, spent, arrived, months }`,
      )
      const [now, last, first] = months
      const [title, incoming] = ['Ausgaben pro Monat', 'Einnahmen pro Monat']
      assert.deepEqual(spaced(shown), {
        single: {
          lines: [[title], [now + ': 16,40 €', 'Einzige Buchung']],
          scale: ['0 €', '5 €', '10 €', '15 €', '20 €'],
          average: false,
        },
        several: {
          lines: [
            [title, 'Ø 10,00 € seit ' + first],
            [now + ': 16,40 € + 4,50 € = 20,90 €', 'Alle 3 Buchungen'],
          ],
          scale: ['0 €', '10 €', '20 €', '30 €'],
          average: true,
          taps: [first + ': 9,10 €', last + ': keine Buchung'],
        },
        many: now + ': 5 Buchungen · 50,90 €',
        masked: [false, 'Verlauf: Alle 6 Buchungen'],
        old: [false, 'Verlauf: Einzige Buchung'],
        income: {
          lines: [
            [incoming, 'Ø 3.000,00 € seit ' + first],
            [first + ': 3.000,00 €', 'Alle 3 Buchungen'],
          ],
          scale: ['0 €', '1.000 €', '2.000 €', '3.000 €'],
          average: true,
          taps: [last + ': 3.000,00 €', now + ': keine Buchung'],
        },
        spent: [
          [title, 'Ø 6,67 € seit ' + first],
          [first + ': 20,00 €', 'Alle 3 Buchungen'],
        ],
        arrived: [
          [incoming, 'Ø 2.105,00 € seit ' + first],
          [now + ': 300,00 € + 15,00 € = 315,00 €', 'Alle 5 Buchungen'],
        ],
      })
      await click('[data-act=merchantHistory]')
      assert.match(await text('.expenseFilter'), /^Test Cafe · 6/)
      assert.equal(await visible(mainDialog), false)
    })

    await bookingTest('a booking can only be saved after a change', async () => {
      const reopen = () =>
        page(withBookings + "show(app.data.rows.find((r) => r.name === 'Testladen'))")
      await page(withBookings + "show(booking({ note: 'Kauf' }))")
      for (const fold of ['.txContractBox', '.txMore']) await click(fold + ' > summary')
      await click('.txBars [data-detail]')
      assert.equal(await visible(saving), false, 'looking around changes nothing')
      assert.equal(await visible('.txPair'), false, 'no transfer, no other side')
      await click('input[name=transfer]')
      assert.equal(await visible(saving), true)

      // The whole line opens the note. The button comes along before anybody types.
      await reopen()
      assert.equal(await visible('textarea[name=memo]'), false)
      await click('.txMemo > span')
      assert.deepEqual([await visible('textarea[name=memo]'), await visible(saving)], [true, true])
      await keys('Für Lena')
      await click(saving)
      await until('[role=status]', /^Buchung gespeichert/)
      await reopen()
      assert.equal(await page("return document.querySelector('[name=memo]').value"), 'Für Lena')
      assert.equal(await visible(saving), false)
      await click('textarea[name=memo]')
      assert.equal(await visible(saving), true)
      assert.deepEqual(errors, [])
    })

    await bookingTest('the line in use stays above the button to save', async () => {
      // Distance from the line to the button after a click at the lower edge of the window.
      const use = async (selector, line = selector) => {
        const inWindow = (code) => page(withBookings + 'const box = q("dialog");' + code)
        const query = JSON.stringify(line)
        const [room, ...spot] = await inWindow(`
          for (const fold of box.querySelectorAll('.contractBookings, .txMore')) fold.open = true
          const edges = () => [q(${query}), box].map((el) => el.getBoundingClientRect().bottom)
          const [line, edge] = edges()
          box.scrollTop += line - edge + 4
          await new Promise((r) => setTimeout(r, 250))
          const { x, y, width, height } = q(${JSON.stringify(selector)}).getBoundingClientRect()
          return [edges()[1] - edges()[0], x + width / 2, y + height / 2].map(Math.round)`)
        assert.equal(await visible(saving), false)
        assert.ok(room < 20, line + ' at the lower edge: ' + room)
        await pointer(...spot)
        assert.equal(await visible(saving), true)
        return inWindow(`
          const [line, button] = [${query}, 'form > .primary'].map((s) => box.querySelector(s))
          return Math.round(button.getBoundingClientRect().top - line.getBoundingClientRect().bottom)`)
      }
      const third = '.contractPayment:nth-child(3)'
      const gaps = {}
      await resize(390, 300)
      try {
        await page(withBookings + "show(booking({ memo: 'Für Lena' }))")
        gaps.note = await use('textarea[name=memo]', '.txMemo')
        await open('contracts')
        await page(withContracts + 'openRent()')
        gaps.amount = await use('[name=planned]')
        await page(withContracts + 'openContract(rent)')
        gaps.booking = await use(third + ' .gear', third)
      } finally {
        await resize()
      }
      for (const [name, gap] of Object.entries(gaps))
        assert.ok(gap >= 0 && gap < 60, name + ': ' + gap)
      assert.deepEqual(errors, [])
    })

    await bookingTest('the lines of a booking follow its category', async () => {
      const state = () =>
        page(
          withBookings +
            `
            const seen = (selector) => !!q(selector)?.checkVisibility() && q(selector).innerText.trim()
            const pair = seen('.txPair > .txRow')
            return {
              cat: seen('.txCategory .catPick button'),
              hint: seen('.txHint'),
              contract: !!seen('.txContractBox'),
              chart: !!seen('.merchantTrend'),
              others: seen('.txOthers'),
              pair: pair && pair.split('\\n').slice(0, 2).join(' '),
              asks: seen('.txPair .txToggle'),
            }`,
        )
      await page(withBookings + "show(transferOf('Alex Beispiel'))")
      const transfer = {
        cat: 'Umbuchung',
        hint: false,
        contract: false,
        chart: false,
        others: false,
        pair: 'Gegenbuchung Tagesgeld',
        asks: false,
      }
      assert.deepEqual(await state(), transfer)
      await chooseCategory('restaurants')
      assert.deepEqual(await state(), {
        ...transfer,
        cat: 'Restaurants',
        contract: true,
        others: 'Auch für andere Buchungen von Alex Beispiel\nAlle künftigen',
        asks: 'Auch für die Gegenbuchung\nBeide sind keine Umbuchung mehr',
      })

      await page(withBookings + "show(booking({ name: 'Lidl' }))")
      const shop = {
        cat: 'Lebensmittel',
        hint: 'Händler erkannt\nStimmt',
        contract: true,
        chart: true,
        others: false,
        pair: false,
        asks: false,
      }
      assert.deepEqual(await state(), shop)
      await chooseCategory('umbuchung')
      assert.deepEqual(await state(), {
        ...shop,
        cat: 'Umbuchung',
        hint: false,
        contract: false,
        pair: 'Gegenbuchung Keine in deinen Konten',
      })
      await chooseAutomatic()
      assert.deepEqual(await state(), shop)
      await click('.acceptCategory')
      // For later bookings of the shop as well.
      const kept = "app.data.rows.find((r) => r.name === 'Lidl').cat, app.data.tags['shop:lidl']"
      const groceries = ['Lebensmittel', 'Lebensmittel']
      assert.deepEqual(await page(withBookings + 'return [' + kept + ']'), groceries)

      // A choice needs no reason. Going back to the automatic one says so.
      await page(withBookings + "show(booking({ name: 'Lidl', cat: 'Restaurants' }))")
      assert.equal((await state()).hint, false)
      await chooseAutomatic()
      assert.equal((await state()).hint, 'Automatische Zuordnung')
      assert.deepEqual(errors, [])
    })

    await bookingTest('a new category reaches the other bookings unless switched off', async () => {
      const label = 'Auch für andere Buchungen von Testladen\n'
      const others = '.txOthers'
      const state = async () => [await text(category), await text(others)]
      const reopen = (n) =>
        page(withBookings + "show(app.data.rows.filter((r) => r.name === 'Testladen')[" + n + '])')
      // Three bookings without a choice, one with its own category and one still to come.
      const saved = async () => {
        await click(saving)
        return page(
          withBookings +
            `
            const { category } = await import('/shared/engine.mjs')
            const mine = app.data.rows.filter((r) => r.name === 'Testladen')
            const later = { name: 'Testladen', note: '', amount: -100 }
            return [...mine, later].map((r) => category(r, app.data)).join()`,
        )
      }
      await page(withBookings + "for (const cat of ['', '', '', 'Geschenke']) booking({ cat })")

      await reopen(0)
      // Until then it belongs to the button that confirms the automatic category.
      const confirming = 'Auch andere von Testladen bestätigen\n2 weitere und alle künftigen'
      assert.deepEqual(await state(), ['Sonstiges', confirming])
      await chooseCategory('restaurants')
      assert.deepEqual(await state(), ['Restaurants', label + '2 weitere und alle künftigen'])
      await click(others + ' input')
      assert.deepEqual(await state(), ['Restaurants', label + 'Nur diese Buchung'])
      assert.equal(await saved(), 'Restaurants,Sonstiges,Sonstiges,Geschenke,Sonstiges')

      await reopen(1)
      await chooseCategory('drogerie')
      assert.deepEqual(await state(), ['Drogerie', label + '1 weitere und alle künftigen'])
      assert.equal(await saved(), 'Restaurants,Drogerie,Drogerie,Geschenke,Drogerie')

      // Going back forgets the rule, so the picker and the line name what comes out of it.
      await reopen(1)
      assert.equal(await visible(others), false, 'nothing chosen yet')
      assert.equal(await chooseAutomatic(), 'Sonstiges (automatisch)')
      assert.deepEqual(await state(), ['Sonstiges', label + '1 weitere und alle künftigen'])
      await click(others + ' input')
      assert.deepEqual(await state(), ['Drogerie', label + 'Nur diese Buchung'])
      await click(others + ' input')
      assert.equal(await saved(), 'Restaurants,Sonstiges,Sonstiges,Geschenke,Sonstiges')

      // The first one stays an exception. Without a rule there is nothing to forget.
      await reopen(0)
      await chooseCategory('drogerie')
      assert.deepEqual(await state(), ['Drogerie', label + 'Nur diese Buchung'])
      await chooseAutomatic()
      assert.equal(await visible(others), false)

      await page(withBookings + 'show(booking({ name: unnamed }))')
      await chooseCategory('restaurants')
      assert.equal(await text(others), 'Auch für andere Buchungen ohne Namen\nAlle künftigen')
      assert.deepEqual(errors, [])
    })

    await bookingTest('controls show the focus, but not the whole window', async () => {
      const seen = await page(
        withBookings +
          `
          show(booking({}))
          const window = q('dialog[open]')
          // As an iPhone does it when a window opens.
          window.tabIndex = -1
          return [window, q('.acceptCategory')].map((el) => {
            el.focus({ focusVisible: true })
            const { outlineStyle } = getComputedStyle(el)
            return [document.activeElement === el, el.matches(':focus-visible'), outlineStyle]
          })`,
      )
      assert.deepEqual(seen, [
        [true, true, 'none'],
        [true, true, 'solid'],
      ])
      await page("document.querySelector('dialog[open]').removeAttribute('tabindex')")
      assert.deepEqual(errors, [])
    })

    await bookingTest('single bookings can be left out of a new category', async () => {
      const [others, line] = ['.txOthers', '.txReach']
      const [rate2, trip, rate1] = [
        ['-120,00 €', 'Rate 2'],
        ['-480,00 €', 'Urlaub Ostsee'],
        ['-90,00 €', 'Rate 1'],
      ]
      const listed = () => page(withFollowers + 'return followers()').then(spaced)
      await page(withFollowers + 'addRates(); show(payments()[0])')
      await chooseCategory('kredit')
      const label = 'Auch für andere Buchungen von Alex Beispiel\n'
      assert.equal(await text(others), label + '3 weitere und alle künftigen')
      assert.equal(await listed(), null, 'closed at first')
      await click(line)
      assert.deepEqual(await listed(), [rate2, trip, rate1])
      const second = await page(withFollowers + 'return longDate(payments()[1].date)')
      assert.equal(await text('.follower span'), second)
      // The ticks stand at the right edge, below the switch and beside the amounts.
      const order = await page(`
        const box = (selector) => document.querySelector(selector).getBoundingClientRect()
        const [day, amount, tick] = ['span', 'b', 'input'].map((x) => box('.follower ' + x))
        return [day.right <= amount.left, amount.right < tick.left, tick.top < amount.bottom]`)
      assert.deepEqual(order, [true, true, true])

      // The line counts along, and what is left out says what becomes of it.
      await click('.follower:nth-child(2)')
      await click('.follower:nth-child(3) input')
      const left = [rate2, [...trip, 'Bleibt in Urlaub'], [...rate1, 'Bleibt in Sonstiges']]
      assert.deepEqual(await listed(), left)
      assert.equal(await text(line), '1 weitere und alle künftigen')
      // With the switch off there is nothing to list. The choice is still there afterwards.
      await click(others + ' [name=remember]')
      assert.equal(await text(line), 'Nur diese Buchung')
      assert.equal(await listed(), null)
      await click(others + ' [name=remember]')
      await click('.follower:nth-child(3)')
      assert.deepEqual(await listed(), left.with(2, rate1))
      await click(saving)
      const saved = await page(withFollowers + 'await closed(); return found()')
      assert.equal(saved, 'Kredit,Kredit,Urlaub,Kredit')
      assert.deepEqual(errors, [])
    })

    await bookingTest('what was left out goes its own way from then on', async () => {
      const seen = await page(
        withFollowers +
          `
          const steps = {}
          const open = (n, name) => {
            show(payments(name)[n])
            if (!q('.txReach').disabled) q('.txReach').click()
          }
          const tick = (...lines) => {
            for (const n of lines) document.querySelectorAll('.follower input')[n].click()
            return q('.txReach').innerText
          }
          const all = async (name) => {
            await save()
            return found(name)
          }
          addRates()
          open(0)
          set('cat', 'Kredit')
          steps.none = [tick(0, 1, 2), await all()]
          // A category of its own is no rule for the others, unless the user says so.
          open(2)
          steps.own = [q('#txSource').innerText, choose('cat', 'Geschenke')[2], await all()]
          // With the automatic category it follows the rule again.
          open(2)
          set('cat', '')
          steps.back = await all()

          // With the switch off the ticks count for nothing, so a later choice reaches all of them.
          for (const n of [1, 2, 3]) booking({ name: 'Testarchiv' })
          open(0, 'Testarchiv')
          set('cat', 'Restaurants')
          tick(0)
          q('[name=remember]').click()
          steps.off = [await all('Testarchiv')]
          open(2, 'Testarchiv')
          set('cat', 'Drogerie')
          steps.off.push(await all('Testarchiv'))

          // Confirming works the same way. The ticks alone are nothing to save.
          for (const n of [1, 2, 3]) booking({})
          open(0, 'Testladen')
          const button = q('form > .primary')
          steps.confirmed = [tick(1), followers().at(-1).at(-1), button.checkVisibility()]
          press('acceptCategory')
          await closed()
          open(2, 'Testladen')
          steps.confirmed.push(found('Testladen'), q('#txSource').innerText)
          return steps`,
      )
      assert.deepEqual(seen, {
        none: ['Alle künftigen', 'Kredit,Sonstiges?,Urlaub,Sonstiges?'],
        own: [
          'Erkannt an „Urlaub“',
          'von Alex Beispiel\nNur diese Buchung',
          'Kredit,Sonstiges?,Geschenke,Sonstiges?',
        ],
        back: 'Kredit,Sonstiges?,Kredit,Sonstiges?',
        off: ['Restaurants,Sonstiges?,Sonstiges?', 'Restaurants,Drogerie,Drogerie'],
        confirmed: [
          '1 weitere und alle künftigen',
          'Noch zu prüfen',
          false,
          'Sonstiges,Sonstiges,Sonstiges?',
          'Von dir ausgenommen',
        ],
      })
      assert.deepEqual(errors, [])
    })

    await bookingTest('many bookings that follow are listed step by step', async () => {
      const open = async (count) => {
        await page(
          withBookings +
            `
            app.data.rows = app.data.rows.filter((r) => r.name !== 'Testladen')
            for (let i = 0; i <= ${count}; i++) booking({ date: day(app.today, -i), amount: -1000 - 10 * i })
            show(app.data.rows.find((r) => r.name === 'Testladen'))`,
        )
        await chooseCategory('restaurants')
        await click('.txReach')
      }
      const shown = () =>
        page(`
          const lines = [...document.querySelector('.followerList').children]
          return [lines.filter((x) => x.matches('label')).length, lines.at(-1).textContent.slice(0, 9)]`)
      await open(70)
      assert.deepEqual(await shown(), [8, '62 ältere'])
      await click('.follower')
      await click('[data-act=olderFollowers]')
      assert.deepEqual(await shown(), [58, '12 ältere'])
      await click('[data-act=olderFollowers]')
      assert.equal((await shown())[0], 70)
      // The first one is still left out.
      assert.equal(await text('.txReach'), '69 weitere und alle künftigen')
      assert.equal(await visible('.follower .stays'), true)
      // A button for the last two would take as much room as they do.
      await open(10)
      assert.equal((await shown())[0], 10)
      assert.deepEqual(errors, [])
    })

    await bookingTest('a payment left out of a new category stays in its contract', async () => {
      await page(withPerson + 'addPerson(); show(rents()[0])')
      await chooseCategory('miete')
      await click('.txReach')
      await click('.follower')
      assert.equal(await text('.txReach'), '4 weitere und alle künftigen')
      await click(saving)
      const seen = await page(
        withPerson +
          `
          const [after] = await closed()
          show(rents()[1])
          const own = state()
          const same = contractIdOf(rents()[0]) === contractIdOf(rents()[1])
          // The next choice for the contract does not reach it either. Another one that is left out
          // now keeps the category it had from the contract.
          show(rents()[0])
          const next = choose('cat', 'Kredit')[2]
          q('.txReach').click()
          q('.follower').click()
          const stays = q('.follower .stays').innerText
          return { after, own, same, next, stays, later: (await save())[0] }`,
      )
      assert.deepEqual(seen, {
        after: { Miete: 5, Einnahmen: 3, Sonstiges: 1 },
        own: ['Einnahmen', 'Von dir ausgenommen', ''],
        same: true,
        next: 'dieses Vertrags\n4 weitere und alle künftigen',
        stays: 'Bleibt in Miete',
        later: { Kredit: 4, Miete: 1, Einnahmen: 3, Sonstiges: 1 },
      })
      assert.deepEqual(errors, [])
    })

    await bookingTest('a booking without a matching rule can be confirmed', async () => {
      const [others, person] = ['.txOthers', 'Alex Beispiel']
      const show = (n) => page(withPerson + 'show(payments()[' + n + '])')
      const all = 'Auch andere von Alex Beispiel bestätigen\n2 weitere und alle künftigen'
      // How many are left to check, in the settings and in the list, and what became of the person.
      const review = async () => {
        const [badge, ...rest] = await page(
          withPerson +
            `
            const { settings } = await import('/ui/settings.mjs')
            settings()
            const left = +q('.prefBadge').innerText
            q('dialog').close()
            app.reviewOnly = true
            render()
            return [left, payments().map((r) => category(r, app.data)).join(), rules()]`,
        )
        const listed = +(await text('.expenseFilter')).match(/^Zu prüfen · (\d+)/)[1]
        assert.equal(listed, badge)
        return [listed, ...rest]
      }
      // Three of a kind, one that Piepen recognizes, and one in the other direction.
      await page(
        withPerson +
          `
          for (const extra of [{}, {}, {}, { note: 'Erstattung' }, { amount: -1700 }])
            booking({ name: person, amount: 1700, ...extra })
          booking({ name: 'Testfirma', amount: 20000 })
          booking({ name: 'Nordbank', amount: 0, note: 'Rechnungsabschluss' })`,
      )
      const categories = 'Einnahmen,Einnahmen,Einnahmen,Erstattungen,Sonstiges'
      const [open] = await review()

      await show(0)
      assert.equal(await text('.txHint'), 'Keine passende Regel gefunden\nStimmt')
      assert.equal(await text(others), all)
      // The switch alone changes nothing that could be saved.
      await click(others + ' input')
      assert.match(await text(others), /\nNur diese Buchung$/)
      assert.equal(await visible(saving), false)
      await click('.acceptCategory')
      assert.deepEqual(await review(), [open - 1, categories, {}])

      await show(1)
      assert.equal(await text(others), all.replace('2 weitere', '1 weitere'))
      await click('.acceptCategory')
      const rule = { [person.toLowerCase() + '|1']: 'Einnahmen' }
      assert.deepEqual(await review(), [open - 3, categories, rule])

      // The one that followed says why. The choice itself can be taken back for both.
      await show(2)
      assert.equal(await text('.txHint'), 'Von dir bestätigt')
      assert.equal(await visible(others), false)
      await show(1)
      await chooseAutomatic()
      assert.equal(
        await text(others),
        'Auch für andere Buchungen von Alex Beispiel\n1 weitere und alle künftigen',
      )
      await click(saving)
      assert.deepEqual(await review(), [open - 1, categories, {}])

      // Nobody else follows a single booking, so there is nothing to ask.
      await page(withPerson + "show(app.data.rows.find((r) => r.name === 'Testfirma'))")
      assert.equal(await visible(others), false)
      await click('.acceptCategory')
      assert.equal((await review())[0], open - 2)
      assert.deepEqual(errors, [])
    })

    await bookingTest('confirming names the bookings that get another category by it', async () => {
      const others = '.txOthers'
      await page(
        withBookings +
          `
          const ml = { cat: 'Restaurants', score: 0.6 }
          for (const n of [1, 2, 3]) booking({ ml: { ...ml } })
          for (const note of ['Miete', '', '']) booking({ name: 'Alex Beispiel', note })
          show(app.data.rows.find((r) => r.name === 'Testladen'))`,
      )
      assert.equal(
        spaced(await text('.txHint')),
        'Modellvorschlag · Restaurants (60 %)\nÜbernehmen',
      )
      const reach = '\n2 weitere und alle künftigen'
      assert.equal(await text(others), 'Auch für andere Buchungen von Testladen' + reach)
      await page(withBookings + "show(app.data.rows.find((r) => r.name === 'Alex Beispiel'))")
      assert.equal(await text('.txHint'), 'Erkannt an „Miete“\nStimmt')
      assert.equal(await text(others), 'Auch für andere Buchungen von Alex Beispiel' + reach)
      assert.deepEqual(errors, [])
    })

    await bookingTest('confirming dues leaves the donations to the same payee alone', async () => {
      const [dues, donation] = ['Mitgliedschaft', 'Spenden']
      const own = withPerson + "const own = app.data.rows.filter((r) => r.name === 'NABU');"
      const saved = () => page(own + 'return [own.map((r) => category(r, app.data)), rules()]')
      const notes = "['Mitgliedsbeitrag', 'Spende', '', '']"
      await page(withBookings + 'for (const note of ' + notes + ") booking({ name: 'NABU', note })")
      for (const n of [0, 1, 2]) {
        await page(own + 'show(own[' + n + '])')
        await click('.acceptCategory')
        assert.deepEqual(await saved(), [[dues, donation, donation, donation], {}])
      }
      // Another category than the one Piepen finds still reaches the others.
      await page(own + 'show(own[3])')
      await chooseCategory('mitgliedschaft')
      assert.equal(await text('.txOthers'), 'Auch für andere Buchungen von NABU\nAlle künftigen')
      await click(saving)
      assert.deepEqual(await saved(), [[dues, donation, donation, dues], { 'shop:nabu': dues }])
      assert.deepEqual(errors, [])
    })

    await bookingTest('a new category of a contract stays within that contract', async () => {
      const label = 'Auch für andere Buchungen dieses Vertrags\n'
      await page(withPerson + 'addPerson(); show(rents()[2])')
      await chooseCategory('miete')
      assert.equal(await text('.txOthers'), label + '5 weitere und alle künftigen')
      await click('.txOthers input')
      assert.equal(await text('.txOthers'), label + 'Nur diese Buchung')
      await click('.txOthers input')
      await click(saving)
      const shown = await page(
        withPerson +
          `
          const steps = { first: [listed(), listed('Miete'), plans()] }
          Object.values(app.data.plans)[0].title = 'Wohnung'
          // All of them follow the next choice, the one that was changed before as well.
          show(rents()[0])
          steps.next = [state(), choose('cat', 'Strom & Gas'), ...(await save())]
          // A single exception, and its way back to the category of the contract.
          show(rents()[1])
          set('cat', 'Urlaub')
          q('[name=remember]').click()
          steps.single = [state(), ...(await save())]
          show(rents()[1])
          steps.back = [choose('cat', ''), ...(await save())]
          rents()[1].cat = 'Urlaub'
          show(rents()[1])
          steps.same = [choose('cat', 'Strom & Gas'), ...(await save()), rents().some((r) => r.cat)]
          // Money received outside of the contract reaches what else the person paid, but neither the
          // contract nor the payments to the person.
          show(others()[0])
          steps.outside = [choose('cat', 'Geschenke'), ...(await save())]
          return { ...steps, rules: rules() }`,
      )
      const income = { Einnahmen: 2, Sonstiges: 1 }
      const [rent, power, gift] = ['Miete', 'Strom & Gas', 'Geschenke']
      const plan = { cat: power, title: 'Wohnung' }
      const all = [{ [power]: 6, ...income }, [plan]]
      const hint = 'Kategorie des Vertrags'
      assert.deepEqual(shown, {
        first: [{ [rent]: 6, ...income }, { [rent]: 6 }, [{ cat: rent }]],
        next: [
          [rent, hint, ''],
          [power, '', 'dieses Vertrags\n5 weitere und alle künftigen'],
          ...all,
        ],
        single: [
          ['Urlaub', '', 'dieses Vertrags\nNur diese Buchung'],
          { [power]: 5, Urlaub: 1, ...income },
          [plan],
        ],
        back: [[power, hint, ''], ...all],
        same: [[power, '', ''], ...all, false],
        outside: [
          [gift, '', 'von Alex Beispiel\n1 weitere und alle künftigen'],
          { [power]: 6, [gift]: 2, Sonstiges: 1 },
          [plan],
        ],
        rules: { 'alex beispiel|+': gift },
      })
      assert.deepEqual(errors, [])
    })

    await bookingTest('a rule for everything somebody pays can still be forgotten', async () => {
      // As older versions stored it: the category of one payment applied to all of them.
      const steps = await page(
        withPerson +
          `
          addPerson()
          rents()[3].cat = app.data.tags['alex beispiel'] = 'Miete'
          show(rents()[3])
          const steps = [listed(), choose('cat', ''), ...(await save()), rules()]
          // Below a contract with its own category the rule makes no difference and stays.
          app.data.tags['alex beispiel'] = 'Urlaub'
          app.data.plans[contractIdOf(rents()[0])] = { cat: 'Miete' }
          rents()[3].cat = 'Sport'
          show(rents()[3])
          return [...steps, choose('cat', ''), ...(await save()), rules()]`,
      )
      assert.deepEqual(steps, [
        { Miete: 9 },
        ['Einnahmen', 'Automatische Zuordnung', 'von Alex Beispiel\n8 weitere und alle künftigen'],
        { Einnahmen: 8, Sonstiges: 1 },
        [],
        {},
        ['Miete', 'Kategorie des Vertrags', ''],
        { Miete: 6, Urlaub: 3 },
        [{ cat: 'Miete' }],
        { 'alex beispiel': 'Urlaub' },
      ])
    })

    await bookingTest('the switch follows the contract chosen in the same window', async () => {
      const steps = await page(
        withPerson +
          `
          addPerson()
          const id = contractIdOf(rents()[0])
          app.data.plans[id] = { cat: 'Miete' }
          show(rents()[0])
          const none = [state(), choose('assignment', 'none'), choose('cat', 'Urlaub')]
          show(others()[0])
          const other = [state(), choose('cat', 'Urlaub'), choose('assignment', id), choose('cat', '')]
          other.push(...(await save()))
          // Piepen took this one for a transfer. Without that it belongs to the contract.
          rents()[2].cat = 'Umbuchung'
          prepare(app.data)
          render()
          show(rents()[2])
          const transfer = [state(), (q('[name=transfer]').click(), state()), ...(await save())]
          // Until saving nothing changes, not even when no contract becomes a transfer as well.
          const before = JSON.stringify(app.data)
          show(rents()[0])
          choose('cycle', '0')
          q('[name=transfer]').click()
          const untouched = JSON.stringify(app.data) === before
          q('dialog').close()
          // Piepen finds the interval itself again. Nothing but the category stays.
          Object.assign(app.data.plans[id], { title: 'Wohnung', amount: 50000 })
          app.data.cycles[id] = 1
          render()
          show(rents()[0])
          const interval = [choose('cycle', ''), ...(await save()), id in app.data.cycles]
          // Without the contract the payments keep the category, a new one still reaches them all.
          show(rents()[0])
          const dropped = [choose('cat', 'Strom & Gas'), choose('cycle', '0'), ...(await save())]
          dropped.push(payments().filter((r) => r.cat && r.noTraining).length)

          // The automatic category of a shop is not the one to confirm in a contract.
          const c = app.active.find((c) => c.account === 'main' && c.amount < 0 && c.next)
          app.data.plans[c.id] = { ...app.data.plans[c.id], cat: 'Sport' }
          show(booking({ name: 'Kaufland', amount: -1234 }))
          const confirm = () => [state(), q('.acceptCategory').checkVisibility()]
          const shop = [confirm(), (choose('assignment', c.id), confirm())]
          return { none, other, transfer, untouched, interval, dropped, shop }`,
      )
      const [rent, power] = ['Miete', 'Strom & Gas']
      const [hint, plain] = ['Kategorie des Vertrags', 'Keine passende Regel gefunden']
      const both = 'Auch andere von Alex Beispiel bestätigen\n1 weitere und alle künftigen'
      assert.deepEqual(steps, {
        none: [
          [rent, hint, ''],
          ['Einnahmen', plain, ''],
          ['Urlaub', '', 'von Alex Beispiel\n2 weitere und alle künftigen'],
        ],
        other: [
          ['Einnahmen', plain, both],
          ['Urlaub', '', 'von Alex Beispiel\n1 weitere und alle künftigen'],
          ['Urlaub', '', 'dieses Vertrags\n6 weitere und alle künftigen'],
          [rent, hint, ''],
          { [rent]: 7, Einnahmen: 1, Sonstiges: 1 },
          [{ cat: rent }],
        ],
        transfer: [
          ['Umbuchung', '', ''],
          [rent, hint, ''],
          { [rent]: 7, Einnahmen: 1, Sonstiges: 1 },
          [{ cat: rent }],
        ],
        untouched: true,
        interval: [
          [rent, hint, ''],
          { [rent]: 7, Einnahmen: 1, Sonstiges: 1 },
          [{ cat: rent }],
          false,
        ],
        dropped: [
          [power, '', 'dieses Vertrags\n6 weitere und alle künftigen'],
          [power, '', 'dieses Vertrags\n6 weitere'],
          { [power]: 7, Einnahmen: 1, Sonstiges: 1 },
          [],
          7,
        ],
        shop: [
          [['Lebensmittel', 'Händler erkannt', ''], true],
          [['Sport', hint, ''], false],
        ],
      })
      assert.deepEqual(errors, [])
    })

    await bookingTest('payments keep the category of a contract that is over', async () => {
      const shown = await page(
        withPerson +
          `
          const running = () => app.active.filter((c) => c.rows.includes(rents()[0]))
          // The payments stopped months ago, so Piepen expects no further one.
          addPerson(month(app.today, -4))
          app.data.plans[cycleKey(rents()[0])] = { cat: 'Miete' }
          show(rents()[0])
          const over = [q('.txContractBox summary > span:nth-of-type(2)').innerText, state()]
          over.push(choose('cat', 'Strom & Gas'), ...(await save()), running().length)

          // Rejecting, removing and deleting a contract leave the category as well.
          const ends = {}
          for (const kind of ['rejected', 'removed', 'deleted']) {
            app.data = structuredClone(window.saved)
            addPerson()
            const [{ id }] = running()
            if (kind === 'deleted') {
              const plan = { name: person, account: 'main', amount: 50000, start: rents()[5].date }
              setContract(app.data, null, { ...plan, interval: 1, cat: 'Miete', title: '' })
            } else {
              app.data.plans[id] = { cat: 'Miete' }
              if (kind === 'removed') app.data.cycles[id] = 1
            }
            render()
            planForm(running()[0])
            press(kind === 'rejected' ? 'rejectPlan' : 'removePlan')
            // Only the suggestion goes at once.
            if (kind !== 'rejected') q('dialog form').requestSubmit()
            ends[kind] = [...(await closed()), running().length]
          }
          return { over, ends }`,
      )
      const kept = [{ Miete: 6, Einnahmen: 2, Sonstiges: 1 }, [], 0]
      const power = 'Strom & Gas'
      assert.deepEqual(shown, {
        over: [
          'Zurzeit nicht aktiv',
          ['Miete', 'Kategorie des Vertrags', ''],
          [power, '', 'dieses Vertrags\n5 weitere und alle künftigen'],
          { [power]: 6, Einnahmen: 2, Sonstiges: 1 },
          [{ cat: power }],
          0,
        ],
        ends: { rejected: kept, removed: kept, deleted: kept },
      })
      assert.deepEqual(errors, [])
    })

    await bookingTest('the category of a contract shows on a pending payment as well', async () => {
      const shown = await page(
        withPerson +
          `
          addPerson(month(app.today, -1))
          app.data.plans[contractIdOf(rents()[0])] = { cat: 'Miete' }
          hold({ name: person, amount: 50000 })
          const lines = () => {
            dialog.close()
            const row = [...document.querySelectorAll('main .row small')]
            return row.map((el) => el.innerText).find((x) => x.includes('Vorgemerkt'))
          }
          const { dialog } = await import('/ui/dom.mjs')
          prepare(app.data)
          render()
          pendingDialog(0)
          const seen = [facts()[0], lines()]
          // It can be a little more than usual. A much smaller amount belongs to no contract.
          for (const amount of [54000, 1700]) {
            hold({ name: person, amount })
            render()
            pendingDialog(0)
            seen.push(facts()[0], lines())
          }
          return seen`,
      )
      assert.deepEqual(shown, [
        'Kategorie: Miete',
        'Miete · Vorgemerkt · Girokonto',
        'Kategorie: Miete',
        'Miete · Vorgemerkt · Girokonto',
        'Kategorie: Einnahmen',
        'Einnahmen · Vorgemerkt · Girokonto',
      ])
      assert.deepEqual(errors, [])
    })

    await bookingTest('a payment the bank has reserved is not expected a second time', async () => {
      const seen = async (pending) => {
        await page(
          withBookings +
            `
            Object.assign(app.data, { rows: [], plans: {}, cycles: {}, excludedPayments: [] })
            app.data.availableUntil = 'salary'
            for (const a of app.data.accounts) a.pending = []
            for (const n of [-2, -1, 0])
              booking({ name: 'Testfirma', note: 'Gehalt', amount: 200000, date: month(app.today, n) })
            const plan = { name: 'Studio Muster', account: 'main', cat: 'Sport', title: '' }
            const start = day(app.today, 4)
            setContract(app.data, null, { ...plan, amount: -6000, start, interval: 1 })
            app.data.accounts.find((a) => a.id === 'main').pending = ${JSON.stringify(pending)}.map((amount) => ({
              pending: true, account: 'main', name: 'Studio Muster', note: '', date: day(app.today, 2), amount,
            }))
            prepare(app.data)
            render()`,
        )
        await open('overview')
        return page(`
          return [...document.querySelectorAll('main .freeValue, main .paymentItem')].map((el) =>
            el.innerText.replace(/\\s+/g, ' ').trim())`)
      }
      const [free, first, ...later] = await seen([])
      assert.equal(free, '1.940,00 €')
      assert.match(first, /Studio Muster .* -60,00 €$/)
      assert.deepEqual(await seen([-6500]), [
        '1.935,00 €',
        '1 vorgemerkter Umsatz Noch nicht endgültig gebucht -65,00 €',
        ...later,
      ])
      assert.deepEqual(errors, [])
    })

    await bookingTest('a contract says that the bank has reserved its payment', async () => {
      const seen = await page(
        withContracts +
          `
          Object.assign(app.data, { rows: [], plans: {}, cycles: {}, availableUntil: 'salary' })
          for (const a of app.data.accounts) a.pending = []
          const payday = day(app.today, -20)
          for (const n of [-2, -1, 0])
            booking({ name: 'Testfirma', note: 'Gehalt', amount: 200000, date: month(payday, n) })
          const name = 'Studio Muster'
          const plan = { name, account: 'main', amount: -6000, interval: 1, cat: 'Sport', title: '' }
          const first = month(day(app.today, -2), -1)
          const id = setContract(app.data, null, { ...plan, start: first })
          const paid = booking({ name, amount: -6000, date: first })
          openContract(name)
          const { next } = contract(name)
          const held = (...holds) => {
            const main = app.data.accounts.find((a) => a.id === 'main')
            main.pending = holds.map((r) => ({ pending: true, account: 'main', name, note: '', ...r }))
          }
          // The line in the list of contracts, the one in a booking and the top of the window.
          const shown = () => {
            show(paid)
            const inBooking = q('.txContractBox small').innerText
            openContract(name)
            const row = [...document.querySelectorAll('main .contract')].find((el) => el.innerText.includes(name))
            return [row.querySelector('small').innerText, inBooking, header()[1]]
          }
          const typed = (amount) => {
            set('planned', amount)
            return header()[1]
          }
          location.hash = 'contracts'
          const open = shown()
          const yesterday = { date: day(app.today, -1) }
          held({ ...yesterday, amount: -6500 })
          const reserved = shown()
          const other = [typed('500'), typed('70')]
          held({ ...yesterday, amount: -1700 })
          const small = shown()
          app.data.excludedPayments = [JSON.stringify([id, next])]
          const skipped = shown()
          // A card payment counts on the day of the purchase, also if the bank books it later.
          held({ date: day(app.today, 1), purchaseDate: yesterday.date, amount: -6000 })
          return {
            open, reserved, other, small, skipped, paid: shown(),
            due: date(next), late: next < app.today, day: date(day(app.today, -1)),
          }`,
      )
      assert.equal(seen.late, true)
      const each = (text) => ['Sport · ' + text, text, text]
      const [late, reserved] = ['Überfällig seit ' + seen.due, 'Vorgemerkt · ' + seen.day]
      assert.deepEqual(seen.open, each(late))
      assert.deepEqual(seen.reserved, each(reserved))
      // The window tells what saving another amount leads to.
      assert.deepEqual(seen.other, [late, reserved])
      assert.deepEqual(seen.small, each(late))
      // The payment came although it was left out.
      assert.deepEqual(seen.skipped, each('Ausgeschlossen am ' + seen.due))
      assert.deepEqual(seen.paid, each(reserved))
      assert.deepEqual(errors, [])
    })

    await bookingTest('payments of a contract with a category are not left to review', async () => {
      const shown = await page(
        withPerson +
          `
          const { settings } = await import('/ui/settings.mjs')
          const open = () => {
            settings()
            const count = +q('.prefBadge').innerText
            q('dialog').close()
            app.reviewOnly = true
            const list = listed()
            app.reviewOnly = false
            return [count, list]
          }
          addPerson()
          const before = open()
          app.data.plans[contractIdOf(rents()[0])] = { cat: 'Miete' }
          render()
          const after = open()
          // Without a category of its own, one tap settles the whole contract.
          app.data.plans = {}
          show(rents()[0])
          const reach = q('.txOthers').innerText
          press('acceptCategory')
          await closed()
          return [before[0] - after[0], before[1], after[1], reach, plans(), before[0] - open()[0]]`,
      )
      const income = { Einnahmen: 2, Sonstiges: 1 }
      const reach = 'Auch andere dieses Vertrags bestätigen\n5 weitere und alle künftigen'
      const whole = [reach, [{ cat: 'Einnahmen' }], 6]
      assert.deepEqual(shown, [6, { ...income, Einnahmen: 8 }, income, ...whole])
      assert.deepEqual(errors, [])
    })

    await bookingTest('confirming a category reaches the whole contract', async () => {
      await page(withPerson + "show(app.data.rows.find((r) => r.name === 'Netflix'))")
      assert.equal(await text(category), 'Streaming')
      await click('.acceptCategory')
      const stored = await page(
        withPerson +
          `
          const rows = app.data.rows.filter((r) => r.name === 'Netflix')
          show(rows[1])
          return [plans(), rules(), rows.some((r) => r.cat), state(), !q('.acceptCategory')]`,
      )
      const follows = ['Streaming', 'Kategorie des Vertrags', '']
      assert.deepEqual(stored, [[{ cat: 'Streaming' }], {}, false, follows, true])
    })

    await bookingTest('the category line shows what saving leads to', async () => {
      const shown = await page(
        withBookings +
          `
          const { category } = await import('/shared/engine.mjs')
          const field = () => q('.txCategory .catPick button').innerText.trim()
          const flip = () => {
            q('[name=transfer]').click()
            return field()
          }
          const automatic = () => {
            q('.txCategory .catPick button').click()
            const choice = q('.catList [data-cat=""]')
            const offered = choice.innerText.trim()
            choice.click()
            return [offered, field()]
          }
          const row = (name) => app.data.rows.find((r) => r.name === name && r.amount < 0)
          const saved = async (name) => {
            q('dialog form').requestSubmit()
            while (q('dialog[open]')) await new Promise((done) => setTimeout(done, 20))
            return category(row(name), app.data)
          }
          const flips = async (name) => {
            show(row(name))
            return [field(), flip(), flip(), flip(), await saved(name)]
          }
          // Piepen finds the first transfer itself, the second one is marked.
          transferOf('Alex Beispiel')
          const found = await flips('Alex Beispiel')
          transferOf('Lena Muster').cat = 'Umbuchung'
          const marked = await flips('Lena Muster')
          booking({ name: 'Jonas Muster', cat: 'Geschenke' })
          const chosen = await flips('Jonas Muster')
          booking({ name: 'EDEKA Testladen' })
          const shop = await flips('EDEKA Testladen')
          show(row('EDEKA Testladen'))
          const back = [...automatic(), await saved('EDEKA Testladen')]
          // The rule for the payment service belongs to its other bookings.
          app.data.tags.paypal = 'Shopping'
          show(booking({ name: 'PayPal', note: 'Netflix', cat: 'Geschenke' }))
          const service = [...automatic(), q('.txOthers').hidden, await saved('PayPal')]
          return { found, marked, chosen, shop, back, service, rule: app.data.tags.paypal }`,
      )
      assert.deepEqual(shown, {
        found: ['Umbuchung', 'Sonstiges', 'Umbuchung', 'Sonstiges', 'Sonstiges'],
        marked: ['Umbuchung', 'Sonstiges', 'Umbuchung', 'Sonstiges', 'Sonstiges'],
        chosen: ['Geschenke', 'Umbuchung', 'Geschenke', 'Umbuchung', 'Umbuchung'],
        shop: ['Lebensmittel', 'Umbuchung', 'Lebensmittel', 'Umbuchung', 'Umbuchung'],
        back: ['Lebensmittel (automatisch)', 'Lebensmittel', 'Lebensmittel'],
        service: ['Streaming (automatisch)', 'Streaming', true, 'Streaming'],
        rule: 'Shopping',
      })
      assert.deepEqual(errors, [])
    })

    await bookingTest('the shop behind PayPal stands for the payment service', async () => {
      const seen = await page(
        withPayPal +
          `
          addPurchases()
          const all = listed()
          show(app.data.rows[0])
          const opened = [icon(q('.txSummary')), q('.txSummary strong').innerText, ...facts()]
          q('dialog').close()
          app.query = 'paypal europe'
          render()
          const found = listed().length
          app.query = ''
          // A merchant of the user goes by its letters, like the ones without an icon.
          changeShop(app.data, null, 'Buchladen Muster', 'Geschenke', ['Musterwerk'])
          render()
          const known = listed()[3]
          removeShop(app.data, '@buchladen muster')
          return { all, opened, found, known }`,
      )
      const refund = ['Testladen', 'paypal']
      assert.deepEqual(seen, {
        all: [
          ['Testladen', 'paypal'],
          ['Testladen', 'paypal'],
          ['Testladen', 'T'],
          ['Musterwerk', 'paypal'],
          ...Array(3).fill(['PayPal', 'paypal']),
          ['Netflix', 'netflix'],
          refund,
        ],
        opened: [
          'paypal',
          'Testladen',
          'Von: Girokonto',
          'An: PayPal Europe S.a.r.l. et Cie S.C.A',
          'Zweck: Testladen, Ihr Einkauf bei Testladen',
        ],
        found: 7,
        known: ['Buchladen Muster', 'BM'],
      })
      // What somebody bought there directly belongs to the same shop.
      for (const [n, title] of [
        [0, 'Testladen · 4'],
        [4, 'PayPal · 3'],
      ]) {
        await page(withPayPal + 'show(app.data.rows[' + n + '])')
        assert.match(await text('.merchantTrend'), new RegExp('Alle ' + title.slice(-1) + ' Buch'))
        await click('[data-act=merchantHistory]')
        assert.equal(await text('.expenseFilter'), title + '\nFilter zurücksetzen')
        const names = await page(withPayPal + 'return listed().map(([name]) => name)')
        assert.deepEqual(names, Array(+title.slice(-1)).fill(title.slice(0, -4)))
      }

      const year = await page(
        withPayPal +
          `
          noBookings()
          bought('Testladen', { amount: -2000 })
          bought('Musterwerk', { amount: -3000 })
          bought('')
          prepare(app.data)
          const { yearPage } = await import('/ui/insights.mjs')
          const box = document.createElement('div')
          box.innerHTML = yearPage()
          const lines = box.querySelectorAll('section:last-of-type .compareRow span')
          return [...lines].map((el) => el.firstChild.textContent)`,
      )
      assert.deepEqual(year, ['Musterwerk', 'Testladen', 'PayPal'])
      assert.deepEqual(errors, [])
    })

    await bookingTest('a card payment stands for the shop as well', async () => {
      const seen = await page(
        withPayPal +
          `
          noBookings()
          const time = 'DE 15.03.2026 um 12:30:45 Uhr 12345678/123456/ECTL'
          const card = (name, shop) =>
            booking({ name, note: shop && shop + '/Musterweg 1/Musterstadt/' + time })
          card('Adyen N.V.', 'CAFE MUSTER')
          card('SG VR Payment GmbH', 'Testladen')
          card('SG VR Payment GmbH', '')
          prepare(app.data)
          render()
          const all = listed()
          show(app.data.rows[2])
          const { cat } = q('dialog form').elements
          cat.value = 'Bildung'
          cat.dispatchEvent(new Event('change', { bubbles: true }))
          return { all, others: q('.txOthers').innerText }`,
      )
      assert.deepEqual(seen, {
        all: [
          ['Cafe Muster', 'adyen'],
          ['Testladen', 'T'],
          ['VR Payment', 'VP'],
        ],
        others: 'Auch für andere VR-Payment-Buchungen ohne Händler\nNur diese Buchung',
      })
      assert.deepEqual(errors, [])
    })

    await bookingTest('a category chosen behind PayPal stays with its shop', async () => {
      const others = '.txOthers'
      const reopen = (n) => page(withPayPal + 'show(app.data.rows[' + n + '])')
      const checked = () => page("return document.querySelector('[name=remember]').checked")
      const state = async () => [await text(others), await checked()]
      const saved = async () => {
        await click(saving)
        return page(withPayPal + 'return categories()')
      }
      await page(withPayPal + 'addPurchases()')
      const open = await page(withPayPal + 'return categories()')

      await reopen(0)
      await chooseCategory('bekleidung')
      const shop = 'Auch für andere Buchungen von Testladen\n3 weitere und alle künftigen'
      assert.deepEqual(await state(), [shop, true])
      const chosen = { ...open, Testladen: Array(4).fill('Bekleidung') }
      assert.deepEqual(await saved(), chosen)

      // Without a shop the others only follow when the user says so.
      const group = 'PayPal-Buchungen ohne Händler'
      await reopen(4)
      const confirming = 'Auch andere ' + group + ' bestätigen\nNur diese Buchung'
      assert.deepEqual(await state(), [confirming, false])
      await chooseCategory('drogerie')
      const single = 'Auch für andere ' + group + '\nNur diese Buchung'
      assert.deepEqual(await state(), [single, false])
      const [, second, third] = open.PayPal
      assert.deepEqual(await saved(), { ...chosen, PayPal: ['Drogerie', second, third] })

      await reopen(5)
      await chooseCategory('drogerie')
      await click(others + ' input')
      const spread = single.replace('Nur diese Buchung', '1 weitere und alle künftigen')
      assert.deepEqual(await state(), [spread, true])
      // The switch keeps what somebody chose there.
      await chooseCategory('restaurants')
      assert.deepEqual(await state(), [spread, true])
      const PayPal = ['Drogerie', 'Restaurants', 'Restaurants']
      assert.deepEqual(await saved(), { ...chosen, PayPal })
      assert.deepEqual(errors, [])
    })

    await bookingTest('a decision about one booking leaves the contracts alone', async () => {
      // As name, amount and number of payments. The third one has no settings.
      const before = ['Erster -2000 6', 'Testdienst -1500 6', 'Zweiter -9000 6']
      const withOwn = [before[0], 'Musterwerk -700 1', ...before.slice(1)]
      await page(
        withPayPal +
          `
          noBookings()
          const paid = (name, amount, date) => booking({ name, amount, date })
          for (let i = 0; i < 6; i++) {
            paid('Musterwerk', -2000, month(day(app.today, -5), -i))
            paid('Musterwerk', -9000, month(day(app.today, -20), -i))
            paid('Testdienst', -1500, month(day(app.today, -8), -i))
          }
          paid('Musterwerk', -700, day(app.today, -12))
          paid('Testdienst', -300, day(app.today, -15))
          paid('Testarchiv', -3000, day(app.today, -4))
          paid('Testarchiv', -3000, day(app.today, -10))
          app.data.rows.sort((a, b) => b.date.localeCompare(a.date))
          prepare(app.data)
          render()
          const titles = { '-2000': 'Erster', '-9000': 'Zweiter' }
          for (const c of app.active)
            if (titles[c.amount]) app.data.plans[c.id] = { title: titles[c.amount] }
          render()`,
      )
      const contracts = () =>
        page(
          withPayPal +
            "return app.active.map((c) => [c.name, c.amount, c.rows.length].join(' ')).sort()",
        )
      const openLoose = (amount = -700) =>
        page(
          withPayPal +
            `
            show(app.data.rows.find((r) => r.amount === ${amount}))
            q('.txContractBox').open = true
            return [q('.txContractBox b, .txContractBox i').innerText, q('[name=cycle]').value]`,
        )
      const chooseCycle = async (value) => {
        await page(
          withPayPal +
            `
            const cycle = q('[name=cycle]')
            cycle.value = '${value}'
            cycle.dispatchEvent(new Event('change', { bubbles: true }))`,
        )
        await click(saving)
        return contracts()
      }
      assert.deepEqual(await contracts(), before)
      assert.deepEqual(await openLoose(), ['Keiner', ''])
      assert.deepEqual(await chooseCycle('0'), before)
      assert.deepEqual(await openLoose(), ['Keiner', '0'])
      assert.deepEqual(await chooseCycle('1'), withOwn)
      assert.deepEqual(await openLoose(), ['Monatlich', '1'])
      // Another interval is one for the same contract.
      assert.deepEqual(await chooseCycle('3'), withOwn)
      assert.deepEqual(await openLoose(), ['Vierteljährlich', '3'])
      assert.deepEqual(await chooseCycle(''), before)
      assert.deepEqual(await openLoose(), ['Keiner', ''])
      await page(withPayPal + "q('dialog').close()")
      // A contract stays that nobody has confirmed.
      assert.deepEqual(await openLoose(-300), ['Keiner', ''])
      assert.deepEqual(await chooseCycle('0'), before)
      // Two payments within a week are not both monthly, unless they already were one contract.
      assert.deepEqual(await openLoose(-3000), ['Keiner', ''])
      assert.deepEqual(await chooseCycle('1'), [
        before[0],
        'Testarchiv -3000 1',
        ...before.slice(1),
      ])
      const cycles = () =>
        page(
          withPayPal +
            "return Object.entries(app.data.cycles).filter(([id]) => id.startsWith('testarchiv'))",
        )
      const [[own]] = await cycles()
      const base = own.split('|', 2).join('|')
      await page(
        withPayPal +
          `
          delete app.data.cycles['${own}']
          app.data.cycles['${base}'] = 1
          render()`,
      )
      assert.deepEqual(await openLoose(-3000), ['Monatlich', '1'])
      assert.deepEqual(await chooseCycle('3'), [
        before[0],
        'Testarchiv -3000 2',
        ...before.slice(1),
      ])
      assert.deepEqual(await cycles(), [[base, 3]])
      assert.deepEqual(errors, [])
    })

    await bookingTest('a contract keeps its name without the account it began with', async () => {
      await open('accounts')
      await page(
        withPayPal +
          `
          noBookings()
          app.data.accounts.push({ id: 'old', name: 'Testkonto', kind: 'Girokonto', balance: 0 })
          for (let i = 0; i < 8; i++)
            booking({
              name: 'Musterwerk',
              amount: -2000,
              date: month(day(app.today, -5), -i),
              account: i < 3 ? 'main' : 'old',
            })
          const { partnerKey } = await import('/shared/engine.mjs')
          app.data.plans[partnerKey(app.data.rows.at(-1), app.data)] = { title: 'Mein Name' }
          prepare(app.data)
          render()`,
      )
      const contracts = () =>
        page(withBookings + 'return app.active.map((c) => [c.name, c.rows.length])')
      assert.deepEqual(await contracts(), [['Mein Name', 8]])
      await click('main [data-act=account-old]')
      await click('dialog [data-act=remove-old]')
      await click(saving)
      await until('[role=status]', /^Konto entfernt/)
      assert.deepEqual(await contracts(), [['Mein Name', 3]])
      assert.deepEqual(errors, [])
    })

    await bookingTest('a contract without a shop still shares its category', async () => {
      const seen = await page(
        withPayPal +
          `
          noBookings()
          for (let i = 0; i < 6; i++) bought('', { amount: -1400, date: month(day(app.today, -5), -i) })
          bought('', { amount: -7700, date: day(app.today, -9) })
          app.data.cycles[service.toLowerCase() + '|-1'] = 1
          show(app.data.rows[0])
          const state = () => [q('.txOthers').innerText, q('[name=remember]').checked]
          const { cat, assignment } = q('dialog form').elements
          const set = (el, value) => {
            el.value = value
            el.dispatchEvent(new Event('change', { bubbles: true }))
            return state()
          }
          return [set(cat, 'Bildung'), set(assignment, 'none'), set(assignment, '')]`,
      )
      const whole = [
        'Auch für andere Buchungen dieses Vertrags\n5 weitere und alle künftigen',
        true,
      ]
      const alone = ['Auch für andere PayPal-Buchungen ohne Händler\nNur diese Buchung', false]
      assert.deepEqual(seen, [whole, alone, whole])
      assert.deepEqual(errors, [])
    })

    await bookingTest('a transfer names its other side and leads there and back', async () => {
      const line = '.txPair > .txRow'
      const back = '[data-act=bookingBack]'
      const amount = async () => spaced(await text('.txSummary b'))
      const memo = () => page("return document.querySelector('[name=memo]').value")
      await page(withBookings + "show(transferOf('Alex Beispiel'))")
      const today = await page(withBookings + 'return date(app.today)')
      const named = 'Gegenbuchung\nTagesgeld\n' + today + ' · +123,00 €'
      assert.equal(spaced(await text(line)), named)
      const state = async () => [await amount(), await memo(), await text(category)]
      await click('.txMemo > span')
      await keys('Für Lena')
      await chooseCategory('restaurants')

      // Both ways lead back to the window as it was left.
      for (const way of [line, back]) {
        await click(line)
        assert.deepEqual(await state(), ['+123,00 €', '', 'Umbuchung'])
        assert.match(await text(line), /^Gegenbuchung\nGirokonto\n/)
        assert.equal(await text(back), 'Zurück zur Buchung')
        await click(way)
        assert.deepEqual(await state(), ['-123,00 €', 'Für Lena', 'Restaurants'])
        assert.deepEqual([await visible(back), await visible(saving)], [false, true])
      }

      // Saving there leads back as well. The choices of this window are gone, the note is not.
      await click(line)
      await chooseCategory('drogerie')
      await click(saving)
      await until('[role=status]', /^Buchung gespeichert/)
      // What was chosen for money received says nothing about the payment.
      assert.deepEqual(await state(), ['-123,00 €', 'Für Lena', 'Sonstiges'])
      assert.equal(await visible(line), false, 'no transfer any more')
      await click(saving)
      const notes =
        "return app.data.rows.filter((r) => r.name === 'Alex Beispiel').map((r) => r.memo)"
      assert.deepEqual(await page(withBookings + notes), ['', 'Für Lena'])

      const hidden = await page(
        withBookings +
          `
          app.hidden = true
          show(transferOf('Lena Muster'))
          app.hidden = false
          return q('dialog').innerText`,
      )
      assert.match(hidden, /Gegenbuchung\nTagesgeld\n.* · ••••\s€/)
      assert.doesNotMatch(hidden, /123/)
      assert.deepEqual(errors, [])
    })

    await bookingTest('the contract window changes its bookings on save', async () => {
      await open('contracts')
      const result = await page(
        withContracts +
          `
          openRent({ confirmed: true })
          const { id } = contract(rent)
          const own = () => contract(rent).rows.length
          const seen = [[count().split('\\n')[0].split(' ')[0], ...states()]]
          const older = q('[data-act=olderBookings]')
          const label = older.textContent
          drop(1)
          drop(3)
          document.querySelectorAll('[data-pay^="restore-"]')[1].click()
          take('REWE 54,62')
          seen.push([count().split('\\n')[0].split(' ')[0], ...states()])
          older.click()
          const all = [older.hidden, states()[0]]
          const before = own()
          const error = submit()
          const rewe = app.data.rows.find((r) => r.name === 'REWE' && r.amount === -5462)
          const saved = {
            before,
            after: own(),
            rewe: rewe.contractId === id,
            out: app.data.rows.filter((r) => r.contractId === 'none').map((r) => r.name),
          }

          // The booking of the other partner goes back there, not out of every contract.
          openContract(rent)
          document.querySelector('[data-pay="drop-' + app.data.rows.indexOf(rewe) + '"]').click()
          submit()
          return { seen, label, all, error, saved, back: [own(), 'contractId' in rewe] }`,
      )
      assert.deepEqual(result, {
        seen: [
          ['13', { kept: 6 }, {}],
          ['13', { added: 1, kept: 5, removed: 1 }, { candidate: 1 }],
        ],
        label: '7 ältere',
        all: [true, { added: 1, kept: 12, removed: 1 }],
        error: false,
        saved: { before: 13, after: 13, rewe: true, out: ['Lena und Jonas Muster'] },
        back: [12, false],
      })
    })

    await bookingTest('a booking for a later day counts at once', async () => {
      const withLater =
        withContracts +
        `
        const { cents } = await import('/shared/engine.mjs')
        const book = (extra) => {
          const r = booking({ date: day(app.today, 1), ...extra })
          app.data.rows.sort((a, b) => b.date.localeCompare(a.date))
          prepare(app.data)
          render()
          return r
        }
      `
      await open('overview')
      const { start, paid, bought, sameMonth } = await page(
        withLater +
          `
          const panel = (title) =>
            [...document.querySelectorAll('main section')].find((el) => el.innerText.startsWith(title)).innerText
          const state = () => ({
            free: cents(q('.freeValue').innerText),
            latest: panel('Letzte Buchungen').includes('Netflix'),
            due: panel('Anstehende Zahlungen').includes('Netflix'),
          })
          app.data.availableUntil = 'month'
          render()
          const start = state()
          const { name, amount, next } = contract('Netflix')
          book({ name, amount, date: next })
          const paid = state()
          const r = book({ amount: -5000 })
          return { start, paid, bought: state(), sameMonth: r.date.slice(0, 7) === app.today.slice(0, 7) }`,
      )
      assert.deepEqual([start.latest, start.due], [false, true])
      assert.deepEqual(paid, { free: start.free, latest: true, due: false })
      assert.equal(bought.free, start.free - (sameMonth ? 5000 : 0))

      await open('forecast')
      const balances = await page(
        withLater +
          `
          const balances = () => [-1, 0, 1].map((n) => window.graph.find((p) => p.date === day(app.today, n)).balance)
          const before = balances()
          book({ amount: -5000 })
          return balances().map((v, i) => v - before[i])`,
      )
      assert.deepEqual(balances, [5000, 0, 0], 'the balance of today contains it')

      await open('contracts')
      const added = await page(
        withLater +
          `
          book({ name: 'Testfirma', amount: -1500 })
          openContract('Spotify Premium')
          const { id } = contract('Spotify Premium')
          take('Testfirma')
          const error = submit()
          return [error, app.active.find((c) => c.id === id).rows.map((r) => r.name).slice(0, 2)]`,
      )
      assert.deepEqual(added, [false, ['Testfirma', 'Spotify Premium']])
      assert.deepEqual(errors, [])
    })

    await bookingTest('a contract keeps at least one booking', async () => {
      await open('contracts')
      const errors = await page(
        withContracts +
          `
          const empty = (name) => {
            openContract(name)
            while (q('.contractBookings [data-pay^="drop-"]')) drop(0)
            return [count(), submit()]
          }
          const { id } = contract('Netflix')
          app.data.cycles[id] = 1
          const result = [empty('Spotify Premium'), empty('Netflix')]
          return [...result, app.data.rows.some((r) => r.contractId), app.data.cycles]`,
      )
      const [open1, open2, touched, cycles] = errors
      const error = 'Ein Vertrag braucht mindestens eine Buchung. '
      assert.deepEqual(open1, ['Keine', error + 'Mit „Kein Vertrag“ lehnst du ihn ab.'])
      assert.deepEqual(open2, [
        'Keine',
        error + 'Mit „Vertrag entfernen“ nimmst du ihn aus der Planung.',
      ])
      assert.equal(touched, false, 'a mistake changes nothing')
      assert.equal(Object.keys(cycles).length, 1)
    })

    await bookingTest('the contract window shows what saving leads to', async () => {
      await open('contracts')
      const { unknown, ...outcomes } = await page(
        withContracts +
          `
          const fresh = structuredClone(app.data)
          const outcome = async (start, act) => {
            app.data = structuredClone(fresh)
            start()
            const first = header()
            act()
            const shown = header()
            const error = submit()
            if (error) return error
            planForm(app.active.find((c) => c.manual))
            return [first, shown, header()]
          }
          const byHand = () => {
            const start = day(app.today, 10)
            setContract(app.data, undefined, {
              name: 'Direktbank', title: '', account: 'main', amount: -25000, start, interval: 1,
            })
            openContract('Direktbank')
          }
          const cancelled = () => {
            openRent({ confirmed: true })
            app.data.plans[contract(rent).id] = { end: day(app.today, 1) }
            openContract(rent)
          }
          const lately = () => {
            openRent()
            contract(rent).rows[0].date = day(app.today, -2)
            openContract(rent)
          }
          // Never the day the rent is due on anyway.
          const other = String(((+day(app.today, -5).slice(8) + 12) % 28) + 1)
          const fixed = () => {
            openRent({ confirmed: true })
            app.data.plans[contract(rent).id] = { dom: +other }
            openContract(rent)
            unknown = q('[name=dom]').options[0].text
          }
          let unknown
          const cases = {
            interval: [openRent, () => set('interval', '3')],
            day: [openRent, () => set('dom', other)],
            automatic: [fixed, () => set('dom', '0')],
            amount: [openRent, () => set('planned', '850')],
            ending: [openRent, () => (press('addEnd'), set('end', day(app.today, 1)))],
            ended: [openRent, () => (press('addEnd'), set('end', day(app.today, -1)))],
            resumed: [cancelled, () => press('clearEnd')],
            less: [openRent, () => drop(0)],
            // The newest booking came later than the others, which moves the day of all.
            late: [lately, () => drop(0)],
            more: [() => (booking({ amount: -100000 }), openRent()), () => take('Testladen')],
            ownAmount: [byHand, () => set('planned', '300')],
            ownStart: [byHand, () => set('start', day(app.today, 20))],
            ownDirection: [byHand, () => set('direction', 'in')],
            ownPartner: [byHand, () => set('partner', 'Musterbank')],
          }
          const results = {}
          for (const [name, run] of Object.entries(cases)) results[name] = await outcome(...run)
          return { ...results, unknown }`,
      )
      assert.equal(unknown, 'Automatisch', 'a fixed day hides the automatic one')
      for (const [name, [first, shown, saved]] of Object.entries(spaced(outcomes))) {
        assert.deepEqual(shown, saved, name)
        assert.notDeepEqual(shown, first, name)
      }
      const shown = (name) => spaced(outcomes)[name][1]
      const [late, usual] = spaced(outcomes).late.map((window) => window[4])
      for (const label of [late, usual]) assert.match(label, /^Automatisch · \d+\.$/)
      assert.notEqual(late, usual)
      assert.equal(shown('amount')[2], '-850,00 €')
      assert.equal(shown('less')[2], '-900,00 €')
      assert.equal(shown('ownAmount')[2], '-300,00 €')
      assert.equal(shown('ownDirection')[2], '+250,00 €')
      // The name of the contract stays, only its own partner changes it.
      const [name, , amount, category] = shown('more')
      assert.deepEqual(
        [name, amount, category],
        ['Lena und Jonas Muster', '-1.000,00 €', 'Sonstiges'],
      )
      assert.equal(shown('ownPartner')[0], 'Musterbank')
      const [next, ending, ended, resumed] = ['day', 'ending', 'ended', 'resumed'].map(
        (name) => shown(name)[1],
      )
      assert.match(next, /^Nächste Zahlung \d+\. /)
      assert.match(resumed, /^Nächste Zahlung \d+\. /)
      assert.match(ending, /^Gekündigt zum \d+\. /)
      assert.match(ended, /^Beendet am \d+\. /)
      assert.deepEqual(errors, [])
    })

    await bookingTest('a contract can only be saved after a change', async () => {
      await open('contracts')
      await page(withContracts + 'openRent({ confirmed: true })')
      assert.equal(await text(mainDialog + ' h2'), 'Vertrag')
      for (const selector of [
        '.contractBookings > summary',
        '[data-act=olderBookings]',
        '[data-act=addBooking]',
        '#contractSearch',
      ])
        await click(selector)
      await keys('Testladen\uE007')
      assert.equal(await visible(saving), false, 'looking around changes nothing')

      // The button comes along before anybody types, so the window does not jump.
      await click('[data-act=rename]')
      assert.deepEqual([await visible('[name=title]'), await visible(saving)], [true, true])
      await keys('Wohnung')
      await click('[data-act=addEnd]')
      assert.equal(await visible('[name=end]'), true)
      await click('[data-act=clearEnd]')
      assert.deepEqual(
        [await visible('[name=end]'), await visible('[data-act=addEnd]')],
        [false, true],
      )
      await click(saving)
      await until('[role=status]', /^Vertrag gespeichert/)
      const saved = 'return Object.values(app.data.plans).map(({ title, end }) => [title, end])'
      assert.deepEqual(await page(withContracts + saved), [['Wohnung', '']])

      await page(withContracts + "openContract('Wohnung')")
      assert.equal(await visible(saving), false)
      await click('[name=planned]')
      assert.equal(await visible(saving), true)
      await keys('850')
      await click(saving)
      await until('[role=status]', /^Vertrag gespeichert/)
      const [planned, field] = await page(
        withContracts +
          `
          openContract('Wohnung')
          set('planned', '-12,5')
          return [Object.values(app.data.plans)[0].amount, q('[name=planned]').value]`,
      )
      assert.deepEqual([planned, spaced(field)], [85000, '12,50 €'])
      assert.deepEqual(errors, [])
    })

    await bookingTest(
      'a contract keeps the automatic name unless it gets another one',
      async () => {
        await open('contracts')
        const seen = await page(
          withContracts +
            `
          const raw = 'Spotify Premium'
          const { id } = contract(raw)
          const partner = () =>
            [...document.querySelectorAll('.txBox > .txRow')]
              .map((row) => row.innerText.split('\\n'))
              .find(([label]) => label === 'Empfänger')?.at(-1)
          const names = () => [q('.nameHead strong').innerText, partner() || '', app.data.plans[id]?.title]
          const rename = (name) => {
            press('rename')
            set('title', name)
            submit()
            openContract(app.data.plans[id].title || raw)
            return names()
          }
          openContract(raw)
          const first = names()
          const automatic = q('[name=title]').placeholder
          press('confirmPlan')
          openContract(raw)
          return {
            first, automatic, confirmed: names(), own: rename('Musik für alle'), empty: rename(' '), same: rename('Spotify'),
          }`,
        )
        assert.deepEqual(seen, {
          first: ['Spotify', '', null],
          automatic: 'Spotify',
          confirmed: ['Spotify', '', ''],
          own: ['Musik für alle', 'Spotify Premium', 'Musik für alle'],
          empty: ['Spotify', '', ''],
          same: ['Spotify', '', ''],
        })
      },
    )

    await bookingTest('a contract is found again after looking at a booking', async () => {
      await open('contracts')
      const state = `
        const state = () => {
          const { title, interval, dom } = q('dialog form').elements
          return [
            q('dialog h2').textContent,
            title.checkVisibility() && title.value, interval.value, dom.value,
            ...states(), q('#contractSearch').value, ...header(),
            q('.contractBookings').open, q('dialog form > .primary').checkVisibility(),
          ]
        }`
      const [before, booked, after] = await page(
        withContracts +
          state +
          `
          openRent({ confirmed: true })
          q('.contractBookings').open = true
          press('rename')
          set('title', 'Wohnung')
          set('interval', '3')
          set('dom', '7')
          drop(1)
          take('REWE 54,62')
          const before = state()
          const form = q('dialog form')
          q('[data-pay^="open-"]').click()
          const booked = [q('dialog h2').textContent, q('[data-act=bookingBack]').textContent]
          press('bookingBack')
          return [before, booked, [...state(), q('dialog form') === form]]`,
      )
      assert.deepEqual(booked, ['Buchung', 'Zurück zum Vertrag'])
      assert.deepEqual(after, [...before, true])

      // Saving the booking leads back as well, with everything that was chosen before.
      const wait = `
        const saveBooking = async () => {
          const form = q('dialog form')
          form.requestSubmit()
          while (q('dialog form') === form && q('dialog').open) await new Promise((r) => setTimeout(r, 20))
        }`
      const [returned, kept] = await page(
        withContracts +
          state +
          wait +
          `
          q('[data-pay^="open-"]').click()
          q('[name=memo]').value = 'Für Lena'
          await saveBooking()
          const returned = state()
          submit()
          const { id, rows, interval, dom, name } = contract('Wohnung')
          return [returned, { name, interval, dom, rows: rows.length, memo: rows[0].memo }]`,
      )
      // Only the search is a new one.
      const search = 6
      assert.deepEqual(returned, before.with(search - 1, {}).with(search, ''))
      assert.deepEqual(kept, { name: 'Wohnung', interval: 3, dom: 7, rows: 13, memo: 'Für Lena' })

      const gone = await page(
        withContracts +
          wait +
          `
          openContract('Netflix')
          q('[data-pay^="open-"]').click()
          set('cycle', '0')
          await saveBooking()
          return [q('dialog').open, !!contract('Netflix')]`,
      )
      assert.deepEqual(gone, [false, false])
      assert.deepEqual(errors, [])
    })

    await bookingTest('two steps lead back from the other side to a contract', async () => {
      const titles = await page(
        withContracts +
          `
          const r = contract('Spotify Premium').rows[0]
          booking({ account: 'savings', date: r.date, amount: -r.amount })
          openContract('Spotify Premium')
          q('[data-pay="open-' + app.data.rows.indexOf(r) + '"]').click()
          q('[name=transfer]').click()
          press('openPair')
          const back = () => {
            const label = q('[data-act=bookingBack]').innerText
            press('bookingBack')
            return label
          }
          return [back(), q('[name=transfer]').checked, back(), q('dialog h2').innerText]`,
      )
      assert.deepEqual(titles, ['Zurück zur Buchung', true, 'Zurück zum Vertrag', 'Vertrag'])
    })

    await bookingTest('a contract that is not confirmed asks for it first', async () => {
      await open('contracts')
      const question = '.contractAsk'
      const known = () =>
        page(withContracts + "return [contract('Spotify Premium')?.manual, app.data.rows.length]")
      const [, bookings] = await known()
      await page(withContracts + "openContract('Spotify Premium')")
      assert.match(
        await text(question),
        /^Ist das ein Vertrag\?\n+Regelmäßig.* Bekannter Abo-Anbieter\.\n+Kein Vertrag\nBestätigen$/,
      )
      await page(withContracts + "set('interval', '3')")
      assert.equal(await text(saving), 'Speichern und bestätigen')
      assert.equal(await text('[data-act=removePlan]'), null)
      await click('[data-act=confirmPlan]')
      await until('[role=status]', /^Vertrag gespeichert/)
      assert.deepEqual(await known(), [true, bookings])

      await page(withContracts + "openContract('Spotify Premium')")
      assert.equal(await text(question), null)
      assert.equal(await text('[data-act=removePlan]'), 'Vertrag entfernen')
      // The window comes back as it was left, also with something that is not saved yet.
      await click('[data-act=addEnd]')
      await click('[data-act=removePlan]')
      assert.equal(await text(mainDialog + ' h2'), 'Vertrag entfernen?')
      await click('[data-act=contractBack]')
      assert.equal(await text(mainDialog + ' h2'), 'Vertrag')
      assert.equal(await visible('[name=end]'), true)
      assert.deepEqual(await known(), [true, bookings])
      const place = await page(
        withContracts +
          `
          const box = q('dialog')
          box.style.maxHeight = '320px'
          box.scrollTop = box.scrollHeight
          const before = box.scrollTop
          press('removePlan')
          press('contractBack')
          const moved = box.scrollTop - before
          box.style.maxHeight = ''
          return [before > 0, moved]`,
      )
      assert.deepEqual(place, [true, 0])
      await click('[data-act=removePlan]')
      await click(saving)
      await until('[role=status]', /^Vertrag entfernt · Buchungen bleiben erhalten/)
      assert.deepEqual(await known(), [null, bookings])

      await page(withContracts + "openContract('Netflix')")
      await click('[data-act=rejectPlan]')
      await until('[role=status]', /^Kein Vertrag · Buchungen bleiben erhalten/)

      // Payments of an owner are only a suggestion, so nothing is scheduled yet.
      const [own, confirmed] = await page(
        withContracts +
          `
          app.data.ownerNames = ['Alex Beispiel']
          for (let i = 1; i <= 4; i++)
            booking({ name: 'Alex Beispiel', amount: 5000, date: month(day(app.today, 9), -i) })
          openContract('Alex Beispiel')
          const own = [q('.contractAsk p').textContent, header()[1]]
          set('interval', '1')
          return [own, header()[1]]`,
      )
      assert.deepEqual(own, ['Mögliche Zahlung zwischen eigenen Konten.', 'Noch nicht eingeplant'])
      assert.match(confirmed, /^Nächste Zahlung /)
      assert.deepEqual(errors, [])
    })

    await bookingTest('a contract entered by hand has the same window', async () => {
      await open('contracts')
      const shown = `
        return [...document.querySelectorAll('form > .txBox .txRow')]
          .filter((row) => row.checkVisibility())
          .map((row) => row.children[0].textContent)`
      const lines = (name) =>
        page(withContracts + 'openContract(' + JSON.stringify(name) + ')' + shown)
      assert.deepEqual(await lines('Spotify Premium'), [
        'Kategorie',
        'Betrag',
        'Turnus',
        'Tag im Monat',
        'Vertragsende',
        'Konto',
        'Buchungen',
      ])
      await click(mainDialog + ' [data-act=close]')
      await click('[data-act=newPlan]')
      assert.deepEqual(await page(shown), [
        'Empfänger',
        'Betrag',
        'Turnus',
        'Erste Zahlung',
        'Vertragsende',
        'Konto',
        'Kategorie',
        'Buchungen',
      ])
      assert.equal(await text('[data-act=removePlan]'), null, 'nothing to delete yet')
      await page(
        withContracts +
          "for (const [name, value] of Object.entries({ partner: 'Direktbank', title: 'Bausparen', planned: '250' })) set(name, value)",
      )
      await click(saving)
      await until('[role=status]', /^Vertrag gespeichert/)
      assert.deepEqual(await lines('Bausparen'), [
        'Kategorie',
        'Betrag',
        'Turnus',
        'Erste Zahlung',
        'Vertragsende',
        'Konto',
        'Empfänger',
        'Richtung',
        'Buchungen',
      ])
      assert.equal(await visible(saving), false)

      const seen = await page(
        withContracts +
          `
          const tries = {}
          const attempt = (values) => {
            for (const [name, value] of Object.entries(values)) set(name, value)
            return submit()
          }
          tries.nobody = attempt({ direction: 'in', partner: ' ' })
          tries.nothing = attempt({ partner: 'Musterbank', planned: '0' })
          tries.never = attempt({ planned: '250', start: '' })
          const label = q('[name=partner]').closest('label').firstChild.textContent
          take('Rückerstattung')
          tries.fine = attempt({ planned: '300', start: day(app.today, 5) })
          const c = contract('Bausparen')
          const { source, amount } = app.data.plans[c.id]
          const rows = c.rows.map((r) => r.name)
          return { tries, label, source, amount, rows, plans: Object.keys(app.data.plans).length }`,
      )
      assert.deepEqual(seen, {
        tries: {
          nobody: 'Bitte den Absender angeben.',
          nothing: 'Bitte einen Betrag größer als null angeben.',
          never: 'Bitte die erste Zahlung angeben.',
          fine: false,
        },
        label: 'Absender',
        source: { name: 'Musterbank', account: 'main', amount: 30000 },
        amount: 30000,
        rows: ['Rückerstattung'],
        plans: 1,
      })

      await page(withContracts + "openContract('Bausparen')")
      await click('[data-act=removePlan]')
      assert.equal(await text(mainDialog + ' h2'), 'Vertrag löschen?')
      await click(saving)
      await until('[role=status]', /^Vertrag gelöscht/)
      const left =
        "return [Object.keys(app.data.plans).length, app.data.rows.some((r) => r.contractId), !!contract('Bausparen')]"
      assert.deepEqual(await page(withContracts + left), [0, false, false])
      assert.deepEqual(errors, [])
    })

    await bookingTest('a new contract says at the top what is still missing', async () => {
      await open('contracts')
      const top = async () => spaced(await page(withContracts + 'return header().slice(0, 4)'))
      await click('[data-act=newPlan]')
      assert.equal(await text(mainDialog + ' h2'), 'Vertrag hinzufügen')
      const empty = ['Neuer Vertrag', 'Empfänger und Betrag fehlen noch', '', 'Automatisch']
      assert.deepEqual(await top(), empty)
      assert.deepEqual(
        [await visible('[data-act=rename] svg'), await visible(saving)],
        [false, true],
      )
      await click(saving)
      assert.equal(await text('dialog [role=alert]'), 'Bitte den Empfänger angeben.')

      // The partner can be typed right away, and the header follows every letter.
      await click(mainDialog + ' [data-act=close]')
      await click('[data-act=newPlan]')
      await keys('Stadtkasse')
      assert.deepEqual(await top(), ['Stadtkasse', 'Betrag fehlt noch', '', 'Sonstiges'])
      await click('[name=planned]')
      await keys('45,')
      await until('.nameHead small', /^Nächste Zahlung \d+\. /)
      assert.equal((await top())[2], '-45,00 €')
      await click('[name=direction][value=in]')

      const seen = await page(
        withContracts +
          `
          const label = () => q('[name=partner]').closest('label').firstChild.textContent
          const after = (act) => (act(), [...header().slice(0, 4), label()])
          const start = day(app.today, 1)
          const income = after(() => {})
          const undated = after(() => set('start', ''))
          const partner = after(() => set('partner', ' '))
          set('planned', '')
          const all = after(() => {})
          set('planned', '45')
          set('partner', 'Stadtkasse')
          setContract(app.data, undefined, { name: 'Stadtkasse', account: 'main', amount: 4500, start, interval: 1, cat: '', title: '' })
          const twin = after(() => set('start', start))
          return { income, undated, partner, all, twin, error: submit() }`,
      )
      const { income, ...rest } = spaced(seen)
      const [name, next, ...others] = income
      assert.deepEqual([name, ...others], ['Stadtkasse', '+45,00 €', 'Einnahmen', 'Absender'])
      assert.match(next, /^Nächste Zahlung /)
      assert.deepEqual(rest, {
        undated: ['Stadtkasse', 'Erste Zahlung fehlt noch', '+45,00 €', 'Einnahmen', 'Absender'],
        partner: [
          'Neuer Vertrag',
          'Absender und Erste Zahlung fehlen noch',
          '+45,00 €',
          'Automatisch',
          'Absender',
        ],
        all: [
          'Neuer Vertrag',
          'Absender, Betrag und Erste Zahlung fehlen noch',
          '',
          'Automatisch',
          'Absender',
        ],
        twin: [
          'Stadtkasse',
          'Dieser Vertrag existiert bereits.',
          '+45,00 €',
          'Einnahmen',
          'Absender',
        ],
        error: 'Dieser Vertrag existiert bereits.',
      })
      assert.deepEqual(errors, [])
    })

    // Bookings that are too irregular for a contract, and some that nobody should be offered.
    const withMusic =
      withContracts +
      `
      const partner = () => q('[name=partner]')
      const type = (value) => {
        partner().value = value
        partner().dispatchEvent(new Event('input', { bubbles: true }))
        return offers()
      }
      const offers = () => [...document.querySelectorAll('[data-partner]')].map((el) => el.innerText)
      const choose = (value) => {
        type(value)
        q('[data-partner]').click()
        const { account, direction, planned, start, interval } = q('dialog form').elements
        return [partner().value, account.value, direction.value, planned.value, start.value, interval.value]
      }
      const newContract = () => q('main [data-act=newPlan]').click()
      const music = 'Musikschule Muster'
      const lessons = () => app.data.rows.filter((r) => r.name === music)
      const addMusic = () => {
        for (const [i, days] of [15, 33, 55].entries())
          booking({ name: music, amount: -4500 - 100 * i, date: day(app.today, -days) })
        booking({ name: 'Musikhaus Muster', account: 'card', amount: -8900, date: day(app.today, -41) })
        booking({ name: 'Musikgarten Muster', amount: -1500, date: day(app.today, -60) })
        booking({ name: 'Haus der Musik', amount: -1200, date: day(app.today, -2) })
        booking({ name: 'Konzertkasse', amount: -2000, date: day(app.today, 3) })
        transferOf('Musikkasse')
        booking({ name: 'PayPal Europe S.a.r.l.', note: 'Ihr Einkauf bei Apple Services', amount: -299 })
        booking({ name: unnamed, amount: -700 })
        prepare(app.data)
        render()
        newContract()
      }
    `

    await bookingTest('a new contract offers partners of earlier bookings', async () => {
      await open('contracts')
      const seen = await page(
        withMusic +
          `
          addMusic()
          const found = Object.fromEntries(
            ['m', 'MU', 'der musik', 'konz', 'musikk', 'spotify', 'bankb', 'apple s', 'paypal'].map((term) => [term, type(term)]),
          )
          // The header does not wait until nobody types.
          type('Musikg')
          const typed = header().slice(0, 2)
          const chosen = ['musiks', 'musikh', 'konz', 'kleina', 'apple s'].map(choose)
          const dates = [-15, -41, 3, -4, 0].map((n) => day(app.today, n))
          return { found, typed, chosen, dates, header: header().slice(0, 4), count: count(), left: offers() }`,
      )
      const names = (term) => seen.found[term].map((entry) => entry.split('\n')[0])
      assert.match(
        spaced(seen.found['MU'][0]),
        /^Musikschule Muster\nZuletzt \d+\. \S+ · Girokonto\n-45,00 €$/,
      )
      // Names that begin with the letters come first, however old their booking is.
      assert.deepEqual(names('MU'), [
        'Musikschule Muster',
        'Musikhaus Muster',
        'Musikgarten Muster',
      ])
      assert.deepEqual(names('der musik'), ['Haus der Musik'])
      // The bank can book for a later day.
      assert.deepEqual(names('konz'), ['Konzertkasse'])
      for (const term of ['m', 'musikk', 'spotify', 'bankb'])
        assert.deepEqual(names(term), [], term)
      assert.deepEqual(names('apple s'), ['Apple Services', 'Apple Store'])
      assert.deepEqual(names('paypal'), ['Apple Services'])
      assert.deepEqual(seen.typed, ['Musikg', 'Betrag fehlt noch'])
      const [lesson, shop, concert, sale, today] = seen.dates
      assert.deepEqual(spaced(seen.chosen), [
        ['Musikschule Muster', 'main', 'out', '45,00 €', lesson, '1'],
        ['Musikhaus Muster', 'card', 'out', '89,00 €', shop, '1'],
        ['Konzertkasse', 'main', 'out', '20,00 €', concert, '1'],
        ['Kleinanzeigen', 'main', 'in', '245,00 €', sale, '1'],
        // The bank only knows the payment service, so its name would not lead to the booking.
        ['Apple Services', 'main', 'out', '2,99 €', today, '1'],
      ])
      const [name, next, amount, kind] = spaced(seen.header)
      assert.deepEqual([name, amount, kind], ['Apple Services', '-2,99 €', 'Digitale Dienste'])
      assert.match(next, /^Nächste Zahlung /)
      assert.match(seen.count, /^Eine\n/)
      assert.deepEqual(seen.left, [])

      // They go with whatever comes next, but only once its click has arrived.
      const list = '.knownPartners'
      await page(withMusic + "type('mu')")
      assert.equal(await visible(list), true)
      await click('[data-act=addEnd]')
      assert.deepEqual([await visible(list), await visible('[name=end]')], [false, true])
      await page(withMusic + "type('mu')")
      await click('[name=partner]')
      assert.equal(await visible(list), true)
      await page(withMusic + "type('mu'); set('planned', '12')")
      assert.equal(await visible(list), false)
      assert.deepEqual(errors, [])
    })

    await bookingTest('a new contract shows its bookings before it is saved', async () => {
      await open('contracts')
      const seen = await page(
        withMusic +
          `
          addMusic()
          // Without an amount the latest bookings are offered first.
          press('addBooking')
          const offered = [...document.querySelectorAll('.contractAdd [data-pay^="take-"]')]
            .map((el) => app.data.rows[el.dataset.pay.split('-')[1]])
          const debits = app.data.rows.filter((r) => r.amount < 0 && !r.transfer)
          const latest = offered.length === 6 && offered.every((r, i) => r === debits[i])
          q('dialog').close()
          newContract()
          choose('musiks')
          const now = () => [count().split('\\n')[0].split(' ')[0], ...states()]
          q('.contractBookings').open = true
          const notes = [...document.querySelectorAll('.contractBookings small')].map((el) => el.innerText)
          const first = now()
          drop(0)
          const less = now()
          // What was taken out only counts for its own partner.
          set('partner', 'Direktbank')
          const other = now()
          set('partner', music)
          const back = now()
          take('REWE 54,62')
          press('rename')
          set('title', 'Geige')
          window.lesson = lessons()[1]
          return { notes, latest, first, less, other, back, more: now() }`,
      )
      const { notes, ...rest } = seen
      // The line of a booking has nothing to add.
      assert.match(notes.join(), /^Zuletzt \d+\. \S+$/)
      assert.deepEqual(rest, {
        latest: true,
        first: ['3', { kept: 3 }, {}],
        less: ['2', { removed: 1, kept: 2 }, {}],
        other: ['Keine', {}, {}],
        back: ['2', { removed: 1, kept: 2 }, {}],
        more: ['3', { added: 1, removed: 1, kept: 2 }, { candidate: 1 }],
      })

      // A booking that is changed on the way leads back to the same contract.
      const saved = await page(
        withMusic +
          `
          const state = () => {
            const { title, partner, planned } = q('dialog form').elements
            return [q('dialog h2').innerText, title.value, partner.value, planned.value, count(), ...states()]
          }
          const before = state()
          q('[data-pay="open-' + app.data.rows.indexOf(window.lesson) + '"]').click()
          const label = q('[data-act=bookingBack]').innerText
          press('bookingBack')
          const looked = state()
          q('[data-pay="open-' + app.data.rows.indexOf(window.lesson) + '"]').click()
          q('[name=memo]').value = 'Probestunde'
          const form = q('dialog form')
          form.requestSubmit()
          while (q('dialog form') === form) await new Promise((r) => setTimeout(r, 20))
          const after = state()
          const error = submit()
          const { rows, name } = contract('Geige')
          return {
            before, label, looked, after, error, name,
            rows: rows.map((r) => [r.name, r.memo || '']),
            out: app.data.rows.filter((r) => r.contractId === 'none').map((r) => [r.name, r.amount]),
          }`,
      )
      assert.equal(saved.label, 'Zurück zum Vertrag')
      assert.deepEqual(saved.looked, saved.before)
      // Only the search for another booking starts anew.
      assert.deepEqual(saved.after, saved.before.with(-1, {}))
      assert.equal(saved.error, false)
      assert.deepEqual(saved.rows, [
        ['REWE', ''],
        ['Musikschule Muster', 'Probestunde'],
        ['Musikschule Muster', ''],
      ])
      assert.deepEqual(saved.out, [['Musikschule Muster', -4500]])
      assert.deepEqual(errors, [])
    })

    await bookingTest('a booking that left a contract can start another one', async () => {
      await open('contracts')
      const seen = await page(
        withMusic +
          `
          openRent({ confirmed: true })
          drop(0)
          submit()
          newContract()
          const now = () => [count().split('\\n')[0], ...states()]
          const amount = choose('lena')[3]
          const taken = now()
          set('partner', 'Direktbank')
          const other = now()
          choose('lena')
          const again = now()
          drop(0)
          const without = now()
          choose('lena')
          submit()
          const rows = app.active.filter((c) => c.name === rent).map((c) => c.rows.map((r) => r.amount))
          rows.sort((a, b) => b.length - a.length)
          return { amount, taken, other, again, without, rows }`,
      )
      const one = ['Eine', { added: 1 }, {}]
      const none = ['Keine', {}, {}]
      assert.deepEqual(spaced(seen), {
        amount: '950,00 €',
        taken: one,
        other: none,
        again: one,
        without: none,
        rows: [Array(12).fill(-90000), [-95000]],
      })
    })

    await bookingTest('a new contract leaves a confirmed one its bookings', async () => {
      await open('contracts')
      const seen = await page(
        withMusic +
          `
          openRent({ confirmed: true })
          q('dialog').close()
          newContract()
          set('partner', rent)
          set('planned', '900')
          set('start', month(day(app.today, -5), 1))
          press('rename')
          set('title', 'Garage')
          const found = count().split('\\n')[0]
          submit()
          const rows = () =>
            ['Garage', rent].map((name) => app.active.find((c) => c.name === name)?.rows.length)
          const both = rows()
          openContract('Garage')
          press('removePlan')
          submit()
          return { found, both, left: rows() }`,
      )
      assert.deepEqual(seen, { found: 'Keine', both: [0, 13], left: [null, 13] })
      assert.deepEqual(errors, [])
    })

    await bookingTest('a new contract only keeps what differs from its partner', async () => {
      await open('contracts')
      const seen = await page(
        withMusic +
          `
          addMusic()
          const plan = () => {
            const [[id, { title, source, cat }]] = Object.entries(app.data.plans)
            delete app.data.plans[id]
            delete app.data.cycles[id]
            return [title, source.name, cat, app.data.rows.some((r) => r.contractId)]
          }
          const create = (act) => {
            render()
            newContract()
            act()
            submit()
            return plan()
          }
          const same = create(() => (choose('musiks'), press('rename')))
          const own = create(() => (choose('musiks'), press('rename'), set('title', 'Geige')))
          const cleared = create(() => {
            choose('musiks')
            press('rename')
            set('title', '')
            window.automatic = q('[name=title]').placeholder
          })
          // The booking of the first partner is none of the second one.
          const moved = create(() => (choose('musiks'), drop(0), set('partner', 'Direktbank')))
          return { same, own, cleared, automatic: window.automatic, moved }`,
      )
      assert.deepEqual(seen, {
        same: ['', 'Musikschule Muster', '', false],
        own: ['Geige', 'Musikschule Muster', '', false],
        cleared: ['', 'Musikschule Muster', '', false],
        automatic: 'Musikschule Muster',
        moved: ['', 'Direktbank', '', false],
      })
    })

    await bookingTest('a new contract fits on a narrow screen and hides amounts', async () => {
      await open('contracts')
      await resize(320, 700)
      const [wide, hidden] = await page(
        withMusic +
          `
          app.hidden = true
          addMusic()
          const tooWide = () => {
            const box = q('dialog')
            return box.scrollWidth > box.clientWidth
          }
          const wide = [tooWide()]
          const offered = type('musik').join()
          wide.push(tooWide())
          choose('musiks')
          const { planned } = q('dialog form').elements
          const hidden = [offered, q('dialog').innerText, planned.value, getComputedStyle(planned).webkitTextSecurity]
          set('partner', 'Förderverein der Musikschule und des Orchesters Musterstadt e.V.')
          set('start', '')
          wide.push(tooWide())
          return [wide, hidden]`,
      )
      // Once it is left, a long name can be read from its beginning.
      const scrolled = () => page("return document.querySelector('[name=partner]').scrollLeft > 0")
      await click('[name=partner]')
      await keys('Chor ')
      const typing = await scrolled()
      await click('[name=planned]')
      const left = await scrolled()
      await resize()
      assert.deepEqual([typing, left], [true, false])
      assert.deepEqual(wide, [false, false, false])
      const [offered, shown, ...amount] = spaced(hidden)
      for (const words of [offered, shown]) {
        assert.match(words, /•••• €/)
        assert.doesNotMatch(words, /45,00|89,00/)
      }
      assert.deepEqual(amount, ['45,00 €', 'disc'])
    })

    await bookingTest('the bookings of a contract show what saving leads to', async () => {
      await open('contracts')
      const seen = await page(
        withContracts +
          `
          // A change elsewhere leaves them as they are.
          const others = {}
          for (const c of [...app.active, ...app.suggestions]) {
            planForm(c)
            set('interval', String(c.interval))
            others[c.name] = Object.keys(states()[0])
          }

          // By its name one booking belongs to the contract, another one was assigned to it.
          const start = day(app.today, 10)
          const id = setContract(app.data, undefined, {
            name: 'Direktbank', title: 'Bausparen', account: 'main', amount: -25000, start, interval: 1,
          })
          booking({ name: 'Direktbank', amount: -25000, date: month(start, -1) })
          booking({ name: 'Testladen', amount: -25000, date: month(start, -2), contractId: id })
          openContract('Bausparen')
          const lines = () =>
            [...document.querySelectorAll('.contractBookings .contractPayment')].map((line) => [
              line.dataset.state, line.querySelector('small')?.textContent,
            ])
          const direction = q('[name=direction]').type
          const before = lines()
          set('partner', 'Musterbank')
          const after = lines()
          submit()
          const names = (title) => contract(title).rows.map((r) => r.name)
          const rows = names('Bausparen')
          // With the same partner as its contract now, it would come back on its own.
          openContract('Bausparen')
          set('partner', 'Testladen')
          submit()
          openContract('Bausparen')
          const own = lines()
          drop(0)
          submit()
          const none = names('Bausparen')

          // The bank has two names for this partner. Either booking would come back on its own.
          const name = 'NETFLIX.COM'
          const extra = setContract(app.data, undefined, {
            name, title: 'Kino', account: 'main', amount: -5000, start, interval: 1,
          })
          const kino = ['Netflix International B.V.', name].map((name, i) =>
            booking({ name, amount: -5000, date: month(start, -1 - i), contractId: extra }),
          )
          openContract('Kino')
          drop(0)
          const left = lines()
          submit()
          const out = kino.map((r) => r.contractId === 'none')
          return { others, direction, before, after, rows, own, none, left, kino: names('Kino'), out }`,
      )
      assert.equal(Object.keys(seen.others).length, 8)
      for (const [name, kinds] of Object.entries(seen.others))
        assert.deepEqual(kinds, ['kept'], name)
      assert.equal(seen.direction, 'hidden', 'the bookings tell the direction')
      assert.deepEqual(seen.before, [
        ['kept', null],
        ['kept', 'Testladen'],
      ])
      assert.deepEqual(seen.after, [
        ['removed', 'Wird entfernt'],
        ['kept', 'Testladen'],
      ])
      assert.deepEqual(seen.rows, ['Testladen'])
      assert.deepEqual([seen.own, seen.none], [[['kept', null]], []])
      assert.deepEqual(seen.left, [
        ['removed', 'Wird entfernt'],
        ['kept', null],
      ])
      assert.deepEqual([seen.kino, seen.out], [['NETFLIX.COM'], [true, false]])
    })

    await bookingTest('a contract behind PayPal carries the name of its shop', async () => {
      await open('contracts')
      const seen = await page(
        withContracts +
          withPurchases +
          `
          noBookings()
          const last = day(app.today, -5)
          // One of the payments went to another shop at the same price.
          for (let i = 0; i < 6; i++)
            bought(i === 2 ? 'Musterwerk' : 'Testdienst', { amount: -1400, date: month(last, -i) })
          for (let i = 0; i < 6; i++) booking({ name: 'Stadtwerke Muster', amount: -900, date: month(last, -i) })
          for (let i = 0; i < 6; i++) booking({ name: 'Musikschule Muster', amount: -4500, date: month(last, -i) })
          prepare(app.data)
          render()
          const review = q('main [data-act="goto-review"] small').textContent
          bought('Testladen', { amount: -1500, date: day(app.today, -20) })
          bought('Testdienst', { amount: -9900, date: day(app.today, -40) })
          app.data.cycles[service.toLowerCase() + '|-1'] = 1
          prepare(app.data)
          app.contractOrder = 'name'
          render()
          app.contractOrder = 'interval'
          const names = [...document.querySelectorAll('main .contract')].map(title)
          const c = app.active.find((x) => x.amount === -1400)
          const { dayItems } = await import('/ui/chart.mjs')
          const box = document.createElement('div')
          box.innerHTML = dayItems({ events: [c], estimates: [{ name: 'Lebensmittel', amount: -500 }] })
          const days = [...box.querySelectorAll('.dayitem span')].map((el) => el.firstChild.textContent.trim())
          planForm(c)
          const top = [icon(q('.nameHead')), q('.nameHead strong').innerText]
          const details = (list) => [...list.children].map((line) => line.querySelector('small')?.textContent ?? '')
          const [own] = document.querySelectorAll('.contractList')
          const mixed = details(own)
          press('addBooking')
          const offered = details(document.querySelectorAll('.contractList')[1])
          return { names, review, days, top, mixed, offered: offered.slice(0, 2) }`,
      )
      assert.deepEqual(seen, {
        names: ['Musikschule Muster', 'Stadtwerke Muster', 'Testdienst'],
        review: 'Testdienst · Stadtwerke Muster · Musikschule Muster',
        days: ['Testdienst', 'Lebensmittel'],
        top: ['paypal', 'Testdienst'],
        mixed: ['', '', 'Musterwerk', '', '', ''],
        // Purchases at the same shop come first, then the closest amounts.
        offered: ['Testdienst · Girokonto', 'Testladen · Girokonto'],
      })
      // Each shop can become a contract of its own. It keeps the name the bank knows.
      const started = await page(
        withMusic +
          `
          q('dialog').close()
          newContract()
          const found = type('paypal').map((entry) => entry.split('\\n')[0])
          const [name] = choose('testl')
          const other = q('.contractList .contractPayment small')?.textContent
          return [found, name, header()[0], other]`,
      )
      assert.deepEqual(started, [
        ['Testladen', 'Testdienst'],
        'PayPal Europe S.a.r.l. et Cie S.C.A',
        'Testladen',
        null,
      ])
      assert.deepEqual(errors, [])
    })

    await bookingTest('a contract shows no hidden amount', async () => {
      await open('contracts')
      const [shown, veiled] = await page(
        withContracts +
          `
          app.hidden = true
          openRent({ confirmed: true })
          app.data.plans[contract(rent).id] = { amount: 87600 }
          openContract(rent)
          q('.contractBookings').open = true
          press('addBooking')
          const { planned } = q('dialog form').elements
          return [q('dialog').innerText, [planned.value, getComputedStyle(planned).webkitTextSecurity]]`,
      )
      assert.doesNotMatch(shown, /900|950|876/)
      assert.match(shown, /••••\s€/)
      assert.deepEqual(spaced(veiled), ['876,00 €', 'disc'])
    })

    await bookingTest('the other side of a transfer changes along or stays as it is', async () => {
      const results = await page(
        withBookings +
          `
          // Under one name Piepen takes the two for a transfer, otherwise only the amount fits.
          const run = async (amount, name, act) => {
            booking({ account: 'savings', amount, name })
            show(booking({ amount: -amount, name: 'Lena Muster' }))
            await act()
            const toggle = q('.txPair .txToggle')
            const asked = toggle.checkVisibility() && toggle.innerText.split('\\n')[1]
            q('dialog form').requestSubmit()
            while (q('dialog[open]')) await new Promise((done) => setTimeout(done, 20))
            const [r, p] = [-amount, amount].map((n) => app.data.rows.find((x) => x.amount === n))
            return [asked, r.transfer, p.transfer, p.cat || '']
          }
          const flip = () => q('[name=transfer]').click()
          const only = () => (flip(), q('[name=pairTransfer]').click())
          const note = () => (q('[name=memo]').value = 'Sparen')
          return {
            on: await run(45600, 'Testladen', flip),
            onlyOn: await run(45700, 'Testladen', only),
            off: await run(45800, 'Lena Muster', flip),
            onlyOff: await run(45900, 'Lena Muster', only),
            note: await run(46000, 'Lena Muster', note),
          }`,
      )
      assert.deepEqual(results, {
        on: ['Beide sind eine Umbuchung', true, true, 'Umbuchung'],
        onlyOn: ['Nur diese Buchung', true, false, ''],
        off: ['Beide sind keine Umbuchung mehr', false, false, ''],
        onlyOff: ['Nur diese Buchung', false, true, 'Umbuchung'],
        note: [false, true, true, ''],
      })

      const lines = await page(
        withBookings +
          `
          const line = () => q('.txPair > .txRow').innerText.split('\\n')[1]
          const r = transferOf('Alex Beispiel')
          const p = app.data.rows.at(-2)
          p.noTransfer = true
          r.cat = 'Umbuchung'
          show(r)
          const ruledOut = [line(), !!q('[data-act=openPair]')]
          delete p.noTransfer
          show(r)
          return [ruledOut, line()]`,
      )
      assert.deepEqual(lines, [['Keine in deinen Konten', false], 'Tagesgeld'])
      assert.deepEqual(errors, [])
    })

    await bookingTest('the transfer switch shows what it changes at the top', async () => {
      const seen = await page(
        withBookings +
          `
          show(booking({ name: 'Lidl' }))
          const box = q('dialog')
          const visible = () => {
            const { top, bottom } = q('.txCategory').getBoundingClientRect()
            const edge = box.getBoundingClientRect()
            return top >= edge.top && bottom <= edge.bottom
          }
          box.style.maxHeight = '320px'
          q('.txMore').open = true
          box.scrollTop = box.scrollHeight
          const before = visible()
          q('[name=transfer]').click()
          const after = visible()
          box.style.maxHeight = ''
          return { before, after }`,
      )
      assert.deepEqual(seen, { before: false, after: true })
    })

    await bookingTest('the contract line adds what the header does not say', async () => {
      const shown = await page(
        withBookings +
          `
          const line = (r) => {
            show(r)
            return q('.txContractBox > summary').innerText.split('\\n').slice(1).filter(Boolean)
          }
          const of = (name) => app.active.find((c) => c.name === name)
          const { id, rows } = of('Spotify Premium')
          const titled = (title) => {
            app.data.plans[id] = { title }
            return line(rows[0])
          }
          const older = of('Netflix').rows.at(-1)
          return {
            plain: line(rows[0]),
            older: line(older),
            similar: titled('SPOTIFY'),
            own: titled('Musik für alle'),
            left: line(booking({ name: 'Spotify Premium', contractId: 'none' })),
            none: line(booking()),
            topUp: line(booking({ name: 'Aufladung Prepaid', note: 'Guthaben aufladen' })),
          }`,
      )
      const next = /^Nächste Zahlung \d+\. \p{L}+\.?$/u
      const [rhythm, date] = shown.plain
      assert.equal(rhythm, 'Monatlich')
      assert.match(date, next)
      assert.deepEqual(shown.similar, shown.plain)
      assert.deepEqual(shown.own, ['Musik für alle', 'Monatlich · ' + date])
      const [again, changed] = spaced(shown.older)
      assert.equal(again, 'Monatlich')
      assert.match(changed.replace(' · 16,99 €', ''), next)
      assert.match(changed, / · 16,99 €$/)
      assert.deepEqual([shown.left, shown.none], [['Keiner'], ['Keiner']])
      assert.deepEqual(shown.topUp, ['Keiner', 'Guthabenaufladung'])
    })

    await bankTest(
      'banks that need something stand above the others with their reason',
      async () => {
        await open('accounts')
        await page(
          withBanks +
            `
          bank('Nordbank')
          bank('Musterbank', { failedCount: 1, pausedUntil: Date.now() + 26 * hour }, 30)
          bank('Kartenbank', { consent: 'ending', until: iso(9 * 24) })
          bank('Stadtkasse', { failedCount: 1, nextSync: Date.now() + hour }, 2)
          Object.assign(app.links[3].accounts[0], {
            failed: true,
            failure: { stage: 'balance', status: 408, message: 'The request took too long.' },
          })
          bank('Direktbank', { consent: 'ended' })
          bank('Talerbank')
          bank('Sparbank')
          connect()`,
        )
        assert.match(await text('.bankOverview'), /^4 von 7 Konten aktuell\sZuletzt heute, /)
        const rows = await page(
          "return [...document.querySelectorAll('.bankList > .bankRow')].map((r) => r.innerText.replace(/\\s+/g, ' '))",
        )
        assert.equal(rows.length, 4)
        assert.match(rows[0], /^Musterbank Abruflimit erreicht, weiter ab /)
        assert.match(
          rows[1],
          /^Stadtkasse Die Zeit für die Anfrage ist abgelaufen\. Nächster Versuch (morgen )?gegen \d\d:\d\d\.$/,
        )
        assert.equal(rows[2], 'Direktbank Freigabe beendet Erneuern')
        assert.match(rows[3], /^Kartenbank Freigabe endet am .* Erneuern$/)
        assert.equal(await text('[data-fold=banks] > summary'), '3 weitere Banken\nAlle aktuell')
        assert.equal(await text('[data-fold=banks] .bankRow'), '')
        await click('[data-fold=banks] > summary')
        assert.match(await text('[data-fold=banks] .bankRow'), /^Nordbank\sStand heute, /)
        // The details keep the time of the last data, also after a failed fetch.
        await click('[data-fold=bank-bank3] > summary')
        assert.match(
          await text('[data-fold=bank-bank3] .bankAccountStatus'),
          /Letzter erfolgreicher Abruf · .*Saldo · HTTP 408 · Die Zeit für die Anfrage ist abgelaufen\./s,
        )
        // The button lies on top of the row and must not fold it out.
        await page(
          "window.server.answers.renew = () => ({ error: 'Diese Bank ist nicht mehr verfügbar.', status: 400 })",
        )
        await click('.bankRow > [data-act=renew-bank4]')
        assert.match(
          await text('dialog'),
          /^Freigabe erneuern[\s\S]*Lesezugriff für Direktbank erneut/,
        )
        await click('dialog .primary')
        assert.equal(await text('dialog [role=alert]'), 'Diese Bank ist nicht mehr verfügbar.')
        assert.equal(
          await page("return document.querySelector('[data-fold=bank-bank4]').open"),
          false,
        )
      },
    )

    await bankTest('the start page tells how current the data is and what to do', async () => {
      await open('overview')
      assert.equal(await text('.dataState'), null, 'the demo has no banks')
      const state = async (banks) => {
        await page(withBanks + banks + ';connect()')
        const urgent = await text('.newsLine.urgent')
        return [await text('.dataState'), urgent?.replace(/\s+/g, ' ') ?? null]
      }
      const [current, none] = await state("bank('Nordbank'); bank('Musterbank')")
      assert.match(current, /^Alle Konten aktuell · Stand heute, \d\d:\d\d$/)
      assert.equal(none, null)
      const [single] = await state("bank('Nordbank')")
      assert.match(single, /^Konto aktuell · Stand heute, \d\d:\d\d$/)
      const failing = '{ failedCount: 1 }'
      const [recent, quiet] = await state(
        "bank('Nordbank'); bank('Musterbank', " + failing + ', 3)',
      )
      assert.match(
        recent,
        /^1 von 2 Konten aktuell · Stand heute, \d\d:\d\d\nMusterbank fehlt, nächster Versuch (morgen )?gegen \d\d:\d\d$/,
      )
      assert.equal(quiet, null, 'a bank that failed a few hours ago needs nobody')
      const [partly] = await state(
        `bank('Nordbank'); bank('Kartenbank'); bank('Musterbank', ${failing})
        const [, card, { accounts }] = app.links.splice(1, 1).concat(app.links)
        accounts.unshift(...card.accounts)`,
      )
      assert.match(partly, /^2 von 3 Konten aktuell · /)
      const overdue = '{ failedCount: 1, nextSync: Date.now() - hour }'
      const [several] = await state(
        `bank('Nordbank'); bank('Musterbank', ${failing}, 3); bank('Kartenbank', ${overdue}, 3)`,
      )
      assert.match(several, /\nMusterbank und Kartenbank fehlen, nächster Versuch in Kürze$/)
      const [short, late] = await state("bank('Nordbank'); bank('Musterbank', " + failing + ', 50)')
      assert.match(late, /^Musterbank Keine neuen Daten seit .* Ansehen$/)
      assert.match(short, /^1 von 2 Konten aktuell · Stand heute, \d\d:\d\d$/, 'named once')
      // Where the server fetches once a day, older data is still current.
      for (const [interval, age, line, alert] of [
        ['8h', 23, /^Konto aktuell/, false],
        ['8h', 25, /^Konto nicht aktuell/, true],
        ['12h', 25, /^Konto nicht aktuell/, true],
        ['24h', 35, /^Konto aktuell/, false],
        ['24h', 37, /^Konto nicht aktuell/, true],
      ]) {
        const chosen = `app.syncInterval = '${interval}';`
        const [old] = await state(`${chosen} bank('Nordbank', {}, ${age})`)
        assert.match(old, line, interval + ', ' + age)
        const [, warning] = await state(`${chosen} bank('Nordbank', ${failing}, ${age})`)
        assert.equal(!!warning, alert, interval + ', ' + age)
      }
      const ending = "{ consent: 'ending', until: iso(9 * 24 + 1) }"
      const [, one] = await state("bank('Nordbank'); bank('Kartenbank', " + ending + ')')
      assert.match(one, /^Kartenbank Freigabe endet in \d+ Tagen Erneuern$/)
      const [, both] = await state(
        "bank('Nordbank', " + ending + "); bank('Kartenbank', " + ending + ')',
      )
      assert.equal(both, '2 Freigaben enden bald Nordbank und Kartenbank Ansehen')
      // On a wide screen the connections stand beside the accounts, on a phone far below them.
      await state(`for (const name of ['Nord', 'Muster', 'Karten', 'Direkt', 'Spar', 'Taler'])
        bank(name + 'bank', ${failing}, 50)`)
      await click('.dataState')
      assert.deepEqual(await page('return [location.hash, window.scrollY]'), ['#accounts', 0])
      await resize(390, 720)
      const top = () =>
        page("return document.querySelector('.bankList').getBoundingClientRect().top")
      try {
        for (const link of ['.dataState', '.newsLine.urgent button']) {
          await open('overview')
          await page('window.scrollTo(0, 0)')
          await click(link)
          assert.equal(await page('return location.hash'), '#accounts')
          const [reached, header] = [
            await top(),
            await page("return document.querySelector('header').getBoundingClientRect().bottom"),
          ]
          assert.ok(reached >= header && reached < header + 40, link + ' leads to ' + reached)
        }
        await click('[data-act=goto-overview]')
        await page(`
          document.querySelector('.manageBar [data-act=goto-accounts]').click()
          await new Promise((r) => setTimeout(r, 300))`)
        assert.ok((await top()) > 720, 'the accounts themselves stand at the top')
      } finally {
        await resize()
      }
    })

    // The texts of each line of the news and of the buttons beside or below them.
    const newsLines = async () =>
      spaced(
        await page(`
          const texts = 'b, small, button:not(.row, .gear)'
          return [...document.querySelectorAll('.newsLine')].map((line) =>
            [...line.querySelectorAll(texts)].map((el) => el.innerText.trim()).join(' | '))`),
      )
    // Opens the start page with all lines and presses the one that begins like this.
    const followNews = async (title) => {
      await open('overview')
      await page("document.querySelector('[data-act=allNews]')?.click()")
      const place = (await newsLines()).findIndex((line) => line.startsWith(title))
      await click('.newsLine:nth-child(' + (place + 1) + ') button')
    }
    await bankTest('the news say what happened and lead there', async () => {
      await open('overview')
      await page(
        withBanks + "bank('Kartenbank', { consent: 'ending', until: iso(5 * 24 + 1) }); connect()",
      )
      const [short, missing, due, before] = await page(
        withNews +
          `
          addNews()
          const of = (kind) => app.news.find((x) => x.kind === kind)
          const { periodTitle } = await import('/ui/figures.mjs')
          return [
            ...[of('short'), of('missing').contract, of('due').payment].map((x) => date(x.date)),
            periodTitle(of('period').start, { month: 'long' }),
          ]`,
      )
      const [days] = /\d+ Tage/.exec(await text('.summaryCard'))
      const lines = [
        'Kartenbank | Freigabe endet in 5 Tagen | Erneuern',
        'Girokonto: Das Geld reicht nicht | Bis ' + short + ' fehlen etwa 300 €',
        'Vielleicht doppelt abgebucht | Testladen, zweimal 49,90 €',
        'Abbuchung ausgeblieben? | Stadtwerke Muster, erwartet am ' + missing,
        'Neuer Vertrag erkannt | Cloudspeicher Plus, 4,99 € im Monat | Kein Vertrag | Bestätigen',
        'Ungewöhnlich hohe Ausgabe | Tankstelle Muster, 162 € statt etwa 61 €',
        'Budget Mobilität aufgebraucht | 162 € von 100 €, noch ' + days,
        before + ' ist abgeschlossen | Am Ende fehlten 480 €',
        'Testversicherung bucht bald ab | 480 € am ' + due + ', einmal im Jahr',
        'Netflix ist teurer geworden | 16,99 € statt 13,99 € im Monat',
      ]
      assert.deepEqual(await newsLines(), lines.slice(0, 3))
      assert.equal(await text('[data-act=allNews]'), '7 weitere anzeigen')
      await click('[data-act=allNews]')
      assert.deepEqual(await newsLines(), lines)
      assert.equal(await text('[data-act=allNews]'), null)

      const mode = "document.querySelector('[data-act^=mode-][aria-pressed=true]').innerText"
      const scope = "document.querySelector('[name=scope]').selectedOptions[0].text"
      for (const [title, hash, about, pattern] of [
        ['Girokonto', '#forecast', `${scope} + ', ' + ${mode}`, /^Girokonto, Fixkosten$/],
        [
          'Girokonto',
          '#forecast',
          "document.querySelector('main').innerText",
          RegExp('Unter null ab ' + short),
        ],
        ['Budget', '#budgets', "document.querySelector('main').innerText", /\n162 € von 100 €\n/],
        [
          before,
          '#statistics',
          "document.querySelector('main .calendarNav b').innerText",
          RegExp('^' + before + ' \\d{4}$'),
        ],
      ]) {
        await followNews(title)
        const [reached, found] = await page('return [location.hash, ' + about + ']')
        assert.equal(reached, hash)
        assert.match(found.replaceAll('\u00a0', ' '), pattern)
      }
      for (const [title, pattern] of [
        ['Kartenbank', /^Freigabe erneuern/],
        ['Abbuchung', /^Abbuchung ausgeblieben\?\s[^]*Stadtwerke Muster/],
        ['Neuer Vertrag', /Cloudspeicher Plus/],
        ['Ungewöhnlich', /Tankstelle Muster/],
        ['Testversicherung', /Testversicherung/],
        ['Netflix', /Netflix/],
      ]) {
        await followNews(title)
        assert.match(await text('dialog'), pattern)
        assert.equal(await page('return location.hash'), '#overview')
        await page("document.querySelector('dialog').close()")
      }
      await followNews('Vielleicht')
      assert.deepEqual(
        spaced(await text('.expenseFilter')).split('\n')[0],
        'Vielleicht doppelt abgebucht · Testladen · 99,80 €',
      )
      assert.equal(await page("return document.querySelectorAll('#results .row').length"), 2)
      await click('.expenseFilter [data-act=goto-overview]')
      assert.equal((await newsLines()).length, 3)
    })
    await bankTest('news are closed on all devices and settled by their answers', async () => {
      await open('overview')
      await page(withBanks + "bank('Nordbank'); connect();" + saves)
      await page(withNews + 'addNews()')
      const titles = async () => (await newsLines()).map((line) => line.split(' | ')[0])
      const urgent = 'Girokonto: Das Geld reicht nicht'
      assert.deepEqual(await titles(), [
        urgent,
        'Vielleicht doppelt abgebucht',
        'Abbuchung ausgeblieben?',
      ])
      assert.equal(await visible('.newsLine.urgent .gear'), false, 'it stays until it is settled')

      const close = '.newsLine:nth-child(2) .gear'
      const label = () => page('return document.activeElement.ariaLabel')
      assert.equal(
        await page("return document.querySelector('" + close + "').ariaLabel"),
        'Ausblenden: Vielleicht doppelt abgebucht',
      )
      await click(close)
      assert.equal(await text('[role=status]'), 'Hinweis ausgeblendet · Synchronisiert')
      assert.deepEqual(await titles(), [urgent, 'Abbuchung ausgeblieben?', 'Neuer Vertrag erkannt'])
      assert.equal(await label(), 'Ausblenden: Abbuchung ausgeblieben?', 'the next one is at hand')
      const [stored] = await page('return Object.keys(window.server.state.hiddenNews)')
      assert.match(stored, /^double:/)

      // The contract is settled right here, without its window.
      const cycles = () => page('return Object.values(window.server.state.cycles)')
      await click('.newsLine [data-act^=confirmListed]')
      assert.deepEqual([await cycles(), await visible('dialog[open]')], [[1], false])
      const [, , next] = await titles()
      assert.equal(next, 'Ungewöhnlich hohe Ausgabe')
      await page(withNews + 'addNews()')
      await click('.newsLine [data-act^=rejectListed]')
      assert.deepEqual(await cycles(), [0])

      // Without amounts on screen the news name none either.
      await page(withNews + 'app.hidden = true; render()')
      await click('[data-act=allNews]')
      const lines = await newsLines()
      assert.equal(lines.length, 7)
      assert.deepEqual(
        lines.filter((line) => /\d €/.test(line)),
        [],
      )
      assert.equal(lines.at(-1), 'Netflix ist teurer geworden | •••• € statt •••• € im Monat')

      // Once nothing is left, there is no empty box.
      const left = await page(
        withNews +
          `
          app.hidden = false
          while (q('.newsLine .gear')) {
            q('.newsLine .gear').click()
            await new Promise((done) => setTimeout(done, 550))
          }
          const last = q('.news section').children.length
          app.data.accounts.find((a) => a.id === 'main').balance = 900000
          render()
          return [last, q('.news')]`,
      )
      assert.deepEqual(left, [1, null])
    })

    await bankTest('a missing balance is part of the page and leaves messages alone', async () => {
      await open('overview')
      await page(
        withBanks + "bank('Nordbank'); app.data.accounts.at(-1).balanceAt = null; connect()",
      )
      const hint = () =>
        page(`
          const box = [...document.querySelectorAll('.bankAlert')].at(-1)
          return box ? [box.innerText, getComputedStyle(box).position] : null`)
      const expected = [
        'Kontostand fehlt\nKonto Nordbank · Summen und Prognosen sind unvollständig.',
        'static',
      ]
      assert.deepEqual(await hint(), expected)
      await page("(await import('/ui/dom.mjs')).notice('Gespeichert')")
      assert.equal(await text('[role=status]'), 'Gespeichert')
      assert.deepEqual(await hint(), expected)
      await open('forecast')
      assert.deepEqual(await hint(), expected)
      await open('transactions')
      assert.equal(await hint(), null, 'the list of bookings has no balances')
    })

    await bankTest('a sync shows its progress, new bookings and a lost connection', async () => {
      await open('overview')
      await page(
        withBanks +
          `
          bank('Nordbank'); bank('Musterbank'); bank('Kartenbank')
          connect()
          const { server } = window
          server.progress = { started: 5, total: 3, done: 0, added: 0, active: ['bank0', 'bank1', 'bank2'] }`,
      )
      await click('[data-act=sync]')
      await until('.dataState', /^0 von 3 Banken fertig$/)
      const button = () =>
        page(
          "const b = document.querySelector('[data-act=sync]'); return [b.innerText.trim(), b.disabled]",
        )
      assert.deepEqual(await button(), ['Synchronisiere …', true])
      await page(`
        const { app } = await import('/ui/state.mjs')
        const { server } = window
        for (const n of [1, 2])
          server.state.rows.push({
            id: 'new' + n, account: 'bank0', date: app.today, name: 'Testladen', note: 'Test ' + n, amount: -10,
          })
        server.version = 2
        server.progress = { ...server.progress, done: 2, added: 2, active: ['bank2'] }`)
      // Bookings of the first banks are there before the last bank has answered.
      await until('main', /Testladen/)
      assert.equal(await text('.dataState'), '2 von 3 Banken fertig')
      await open('accounts')
      assert.equal(
        await until('.bankOverview', /fertig/),
        '2 von 3 Banken fertig\n2 Banken · 2 neue Buchungen\nKartenbank wird abgerufen …',
      )
      await page(`
        window.server.progress = null
        window.server.last = { started: 5, successful: 3, total: 3, added: 2 }`)
      await until('.bankOverview', /^Alle Konten aktuell/)
      assert.equal(await text('[role=status]'), 'Alle Konten aktuell · 2 neue Buchungen')
      assert.deepEqual(await button(), ['Synchronisieren', false])
      await page("window.server.answers.sync = () => { throw TypeError('NetworkError') }")
      await click('[data-act=sync]')
      assert.equal(await text('[role=status]'), 'Server nicht erreichbar.')
      assert.deepEqual(await button(), ['Synchronisieren', false])
    })

    await bankTest('the end of a sync names the current banks once its data is shown', async () => {
      await open('overview')
      await page(
        withBanks +
          `
          bank('Nordbank', {}, 3); bank('Musterbank', {}, 3); bank('Kartenbank', {}, 3)
          connect()
          document.querySelector('[role=status]').textContent = ''
          const { server } = window
          const running = { started: 5, total: 3, done: 0, added: 0, active: ['bank0'] }
          server.finish = (last) => {
            server.progress = null
            server.last = { started: 5, successful: 3, total: 3, ...last }
          }
          server.answers.opened = () => {
            server.progress = running
            return { progress: running }
          }`,
      )
      const opened = () => page("(await import('/ui/sync.mjs')).opened()")
      const toast = '[role=status]'
      await opened()
      await until('.dataState', /^0 von 3 Banken fertig$/)
      assert.equal(await text(toast), '')
      await page('window.server.finish()')
      // The refresh on opening also says when there is nothing new.
      await until(toast, /^Alle Konten aktuell · keine neuen Buchungen$/)
      // The data is three hours old, which is yesterday shortly after midnight.
      await until('.dataState', /^Alle Konten aktuell · Stand (heute|gestern), /)

      // An open form holds back the new data, so the message waits as well.
      await page(`
        document.querySelector('[role=status]').textContent = ''
        window.server.links = structuredClone((await import('/ui/state.mjs')).app.links)
        window.server.links[1].failedCount = 1
        window.server.links[1].accounts[0].failed = true`)
      await opened()
      await until('.dataState', /^0 von 3 Banken fertig$/)
      await click('main [data-act^=edit-]')
      await page('window.server.finish({ successful: 2, added: 1 })')
      await page('await new Promise((r) => setTimeout(r, 2500))')
      assert.equal(await text(toast), '')
      await click('dialog [data-act=close]')
      await until(toast, /^2 von 3 Konten aktuell · 1 neue Buchung$/)
      assert.match(await text('.dataState'), /^2 von 3 Konten aktuell · Stand (heute|gestern), /)

      // Nobody would see it in the background either.
      await page("document.querySelector('[role=status]').textContent = ''")
      await opened()
      await until('.dataState', /^0 von 3 Banken fertig$/)
      await page(`
        Object.defineProperty(document, 'hidden', { value: true, configurable: true })
        window.server.finish({ added: 2 })
        await new Promise((r) => setTimeout(r, 2500))`)
      assert.equal(await text(toast), '')
      await page('delete document.hidden')
      await until(toast, /^2 von 3 Konten aktuell · 2 neue Buchungen$/)
      assert.deepEqual(errors, [])
    })

    await bankTest('new bookings carry a circle until their list was opened', async () => {
      await open('overview')
      await page(
        withBanks +
          `
          bank('Nordbank'); bank('Musterbank'); bank('Kartenbank')
          const add = (account, n) => {
            for (let i = 1; i <= n; i++)
              app.data.rows.push({
                account, bankId: 'id' + i, date: app.today, name: 'Testladen', note: 'Test ' + i, amount: -10,
              })
          }
          add('bank0', 3); add('bank1', 100)
          connect()
          server.unseen = app.data.rows
            .filter((r) => r.bankId && !(r.account === 'bank0' && r.bankId === 'id3'))
            .map((r) => r.account + '/' + r.bankId)
          const { refreshBank } = await import('/ui/sync.mjs')
          refreshBank()`,
      )
      // The tab of the bookings counts all of them. It comes first in the page.
      const circles = () =>
        page(`return [...document.querySelectorAll('.newCount')]
          .filter((circle) => circle.checkVisibility())
          .map((circle) => [circle.dataset.new, circle.innerText, circle.getAttribute('aria-label')])`)
      await until('.newCount', /./)
      assert.deepEqual(await circles(), [
        ['@all', '99+', '102 neue Buchungen'],
        ['@daily', '99+', '102 neue Buchungen'],
        ['bank0', '2', '2 neue Buchungen'],
        ['bank1', '99+', '100 neue Buchungen'],
      ])
      assert.equal(
        await page("return document.querySelector('.newCount').closest('button').dataset.act"),
        'goto-transactions',
      )
      const dots = (selector) =>
        page("return document.querySelectorAll('" + selector + " .newDot').length")
      const marks = () => page('return window.server.unseen.length')

      // Looking at a single booking is enough for that one. The page stays as it is.
      const latest = '.homeGrid section'
      assert.equal(await dots(latest), 3)
      await page("document.querySelector('.homeGrid').marker = true")
      await click(latest + ' .row:has(.newDot)')
      assert.match(await text('dialog'), /^Buchung\s/)
      await click('dialog [data-act=close]')
      assert.equal(await dots(latest), 2)
      assert.equal(await page("return document.querySelector('.homeGrid').marker"), true)
      assert.deepEqual(await circles(), [
        ['@all', '99+', '101 neue Buchungen'],
        ['@daily', '99+', '101 neue Buchungen'],
        ['bank0', '1', '1 neue Buchung'],
        ['bank1', '99+', '100 neue Buchungen'],
      ])
      assert.equal(await marks(), 101)

      // The list clears the circle at once, but shows what was new until it is left.
      await click('[data-act=ledger-bank0]')
      assert.equal(await dots('#results'), 1)
      assert.equal(await marks(), 100)
      assert.deepEqual(await circles(), [['@all', '99+', '100 neue Buchungen']])
      await click('#query')
      await keys('Test')
      assert.equal(await dots('#results'), 1)
      await click('[data-act=goto-overview]')
      assert.deepEqual(await circles(), [
        ['@all', '99+', '100 neue Buchungen'],
        ['@daily', '99+', '100 neue Buchungen'],
        ['bank1', '99+', '100 neue Buchungen'],
      ])
      await click('[data-act=ledger-bank0]')
      assert.equal(await dots('#results'), 0)

      // Another device has opened the list in the meantime. A folded group stays folded when
      // that arrives, and its title takes over the number.
      await click('[data-act=goto-overview]')
      await click('.accounts > summary')
      await page(`
        window.server.unseen = ['bank1/id7']
        const { refreshBank } = await import('/ui/sync.mjs')
        refreshBank()
        await new Promise((r) => setTimeout(r, 300))`)
      assert.deepEqual(await circles(), [
        ['@all', '1', '1 neue Buchung'],
        ['@daily', '1', '1 neue Buchung'],
      ])
      await click('.accounts > summary')
      assert.deepEqual(await circles(), [
        ['@all', '1', '1 neue Buchung'],
        ['@daily', '1', '1 neue Buchung'],
        ['bank1', '1', '1 neue Buchung'],
      ])
      // Without a connection the mark returns with the next check instead of getting lost.
      await page("window.server.answers.seen = () => { throw TypeError('NetworkError') }")
      await click('[data-act=ledger-bank1]')
      await click('[data-act=goto-overview]')
      assert.deepEqual(await circles(), [])
      await page(`
        const { refreshBank } = await import('/ui/sync.mjs')
        refreshBank()
        await new Promise((r) => setTimeout(r, 300))`)
      assert.equal((await circles()).length, 3)
      await page('delete window.server.answers.seen')
      await click('[data-act="ledger-@daily"]')
      assert.equal(await marks(), 0)
      assert.deepEqual(errors, [])
    })

    await bankTest('an open list keeps what is new until somebody uses it', async () => {
      await open('overview')
      await page(withBanks + "bank('Nordbank'); connect()")
      await click('[data-act=goto-transactions]')
      const arrive = (...ids) =>
        page(`
          const { app } = await import('/ui/state.mjs')
          const { refreshBank } = await import('/ui/sync.mjs')
          const { server } = window
          for (const bankId of ${JSON.stringify(ids)}) {
            server.state.rows.unshift({
              account: 'bank0', bankId, date: app.today, name: 'Testladen', note: bankId, amount: -10,
            })
            server.unseen = [...server.unseen, 'bank0/' + bankId]
          }
          server.version++
          refreshBank()
          await new Promise((r) => setTimeout(r, 300))`)
      // What the page shows and what the server still keeps for all devices.
      const state = () =>
        page(`return {
          line: document.querySelector('.expenseFilter')?.innerText.replace(/\\s+/g, ' ') ?? null,
          dots: document.querySelectorAll('#results .newDot').length,
          others: !!document.querySelector('#results .row:not(:has(.newDot))'),
          tab: document.querySelector('nav .newCount')?.innerText ?? null,
          kept: window.server.unseen.length,
        }`)
      const line = (n) => n + ' neue Buchungen Nur neue zeigen'
      await arrive('a', 'b', 'c')
      const untouched = { line: line(3), dots: 3, others: true, tab: '3', kept: 3 }
      assert.deepEqual(await state(), untouched)
      // A device that is only switched on and off again does not count as a look either.
      const away = (minutes) =>
        page(`
          const change = (hidden) => {
            Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
            document.dispatchEvent(new Event('visibilitychange'))
          }
          const { now } = Date
          change(true)
          Date.now = () => now() + ${minutes} * 60000
          change(false)
          Date.now = now
          delete document.hidden
          await new Promise((r) => setTimeout(r, 300))`)
      await away(60)
      assert.deepEqual(await state(), untouched)

      await keys('\uE008')
      const looked = { ...untouched, tab: null, kept: 0 }
      assert.deepEqual(await state(), looked)
      await arrive('d')
      assert.deepEqual(await state(), {
        line: line(4),
        dots: 4,
        others: true,
        tab: '1',
        kept: 1,
      })

      // Only the new ones, also within a search. The tab leads back to the whole list.
      await click('.expenseFilter button')
      const only = {
        line: '4 neue Buchungen Alle zeigen',
        dots: 4,
        others: false,
        tab: null,
        kept: 0,
      }
      assert.deepEqual(await state(), only)
      await click('#query')
      await keys('Miete')
      assert.equal((await state()).line, 'Keine neuen Buchungen Alle zeigen')
      await click('[data-act=goto-transactions]')
      const whole = { ...only, line: line(4), others: true }
      assert.deepEqual(await state(), whole)
      await click('.expenseFilter button')
      await click('.expenseFilter button')
      assert.deepEqual(await state(), whole)

      // A short look at another app belongs to the same visit, a later one does not.
      await click('.expenseFilter button')
      await away(5)
      assert.deepEqual(await state(), only)
      await away(15)
      assert.deepEqual(await state(), { line: null, dots: 0, others: true, tab: null, kept: 0 })
      assert.deepEqual(errors, [])
    })

    await bankTest('new bank data waits while a search is being typed', async () => {
      await open('transactions')
      await page(withBanks + "bank('Nordbank'); connect()")
      await click('#query')
      await keys('Test')
      await page(`
        const { app } = await import('/ui/state.mjs')
        const { refreshBank } = await import('/ui/sync.mjs')
        window.server.state.rows.push({
          id: 'new', account: 'bank0', date: app.today, name: 'Testladen', note: 'Test', amount: -10,
        })
        window.server.version = 2
        refreshBank()
        await new Promise((r) => setTimeout(r, 300))`)
      const field = () =>
        page(
          "const q = document.querySelector('#query'); return [q.value, q === document.activeElement]",
        )
      assert.deepEqual(await field(), ['Test', true])
      assert.doesNotMatch(await text('#results'), /Testladen/)
      // Headless Firefox never focuses the window, so it does not report leaving the field.
      await page(`
        const query = document.querySelector('#query')
        query.blur()
        query.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))`)
      await until('#results', /Testladen/)
      assert.deepEqual(await field(), ['Test', false])
    })

    await bankTest('an edit survives several changes on the server in a row', async () => {
      await open('overview')
      const result = await page(
        withBanks +
          `
          bank('Nordbank')
          connect()
          const { save } = await import('/ui/sync.mjs')
          const { server } = window
          server.answers.save = ({ version, state }) => {
            if (server.version < 4) {
              server.version++
              server.state.rows.push({
                id: 'late' + server.version, account: 'bank0', date: app.today, name: 'Testladen',
                note: 'Test ' + server.version, amount: -10,
              })
              return { error: 'Die Daten haben sich geändert.', status: 409 }
            }
            server.saved = { version, state }
            return { version: ++server.version }
          }
          app.data.accounts.at(-1).name = 'Umbenannt'
          await save('Gespeichert')
          const { version, state } = server.saved
          return {
            version, name: state.accounts.at(-1).name,
            late: state.rows.filter((r) => /^late/.test(r.id)).length,
            toast: document.querySelector('[role=status]').textContent,
          }`,
      )
      assert.deepEqual(result, {
        version: 4,
        name: 'Umbenannt',
        late: 3,
        toast: 'Gespeichert · Synchronisiert',
      })
    })

    const accountNames = () => page("return (await import('/ui/state.mjs')).app.data.accountNames")

    await bankTest('an excluded account shows what is known and takes another name', async () => {
      await open('accounts')
      await page(
        withBanks +
          `
          bank('Nordbank')
          bank('Kartenbank', {
            until: '2099-06-14T10:00:00Z',
            accounts: [
              { id: 'bank1', name: 'Kartenbank' },
              {
                id: 'travel', name: 'Alex Beispiel · a1b2',
                diagnostics: [{ at: Date.now() - 72 * hour, status: 422, message: 'Test' }],
              },
            ],
          })
          app.data.excludedBankIds = ['travel']
          connect()
          const about = {
            type: 'CARD', label: 'Kreditkarte', product: 'Visa', holder: 'Alex Beispiel', number: '4711',
          }
          window.asked = []
          window.server.answers.describeAccount = ({ id }) => {
            window.asked.push(id)
            return window.asked.length > 1
              ? { about, iban: '' }
              : { status: 502, error: 'Im Moment nicht.' }
          }` +
          saves,
      )
      const entry = '.inactiveBanks .excludedAccount'
      // One line per fact, for example "Bank: Kartenbank".
      const facts = () =>
        page(
          "return [...document.querySelectorAll('dialog .txFacts .txRow')].map((r) => r.innerText.replace('\\n', ': '))",
        )
      await click('.inactiveBanks > summary')
      assert.equal(await text(entry), 'Alex Beispiel · a1b2\nKartenbank')

      // The bank does not answer at first. What Piepen knows itself stands there anyway.
      await click(entry)
      await until('.accountNote', /^Im Moment nicht\.$/)
      assert.equal(await visible('.accountNote'), true)
      const [name, consent, last, ...others] = await facts()
      assert.deepEqual(
        [name, consent, others],
        ['Bank: Kartenbank', 'Freigabe: Bis 14.06.2099', []],
      )
      assert.match(last, /^Letzter Abruf: \d+\. \S+( \d{4})?, \d\d:\d\d\nHTTP 422 · Test$/)
      await click('dialog [data-act=close]')

      // The second time it does. After that nothing is asked again.
      await click(entry)
      const known = [
        'Bank: Kartenbank',
        'Kontoart: Kartenkonto',
        'Bezeichnung: Kreditkarte',
        'Produkt: Visa',
        'Kartennummer: Endet auf 4711',
        'Inhaber: Alex Beispiel',
        'Freigabe: Bis 14.06.2099',
        last,
      ]
      assert.deepEqual(await facts(), known)
      assert.deepEqual([await visible('.accountNote'), await visible(saving)], [false, false])
      await page('document.querySelector("dialog").close()')
      assert.equal(await text(entry), 'Alex Beispiel · a1b2\nKartenbank · Kartenkonto')
      await click(entry)
      assert.deepEqual(await facts(), known)
      assert.deepEqual(await page('return window.asked'), ['travel', 'travel'])

      await click('dialog [data-act=rename]')
      await keys('Reisekarte')
      await click(saving)
      await until('[role=status]', /^Name gespeichert/)
      assert.deepEqual(await accountNames(), { travel: 'Reisekarte' })
      assert.equal(await text(entry), 'Reisekarte\nKartenbank · Kartenkonto', 'still unfolded')

      // Left empty it is called what the bank calls it.
      await click(entry)
      assert.equal(await text('.nameHead strong'), 'Reisekarte')
      await click('dialog [data-act=rename]')
      await keys('\ue003')
      await click(saving)
      await until(entry, /^Alex Beispiel · a1b2\nKartenbank · Kartenkonto$/)
      assert.deepEqual(await accountNames(), {})

      // A name that was typed but not saved is not lost when the account comes back.
      await click(entry)
      await click('dialog [data-act=rename]')
      await keys('Urlaub')
      await click('dialog [data-act=reactivate]')
      await until('[role=status]', /^Konto aktiviert\. Beim nächsten Bankabruf/)
      assert.deepEqual(await page('return window.server.state.excludedBankIds'), [])
      assert.deepEqual(await accountNames(), { travel: 'Urlaub' })
      assert.equal(await visible('.inactiveBanks'), false)
      await click('[data-fold=bank-bank1] > summary')
      assert.match(
        await text('[data-fold=bank-bank1]'),
        /Konto Kartenbank\n[^]*\nUrlaub\nNoch kein erfolgreicher Abruf/,
      )
      assert.deepEqual(errors, [])
    })

    await bankTest('a late answer about an account does not draw the page again', async () => {
      await open('accounts')
      await page(
        withBanks +
          `
          bank('Nordbank', {
            until: '2099-06-14T10:00:00Z',
            accounts: [{ id: 'bank0', name: 'Nordbank' }, { id: 'joint', name: 'Testkonto' }],
          })
          app.data.excludedBankIds = ['joint']
          connect()
          window.asked = 0
          window.server.answers.describeAccount = () => {
            window.asked++
            return new Promise((answer) => (window.answer = answer))
          }`,
      )
      await click('.inactiveBanks > summary')
      await click('[data-act=excluded-joint]')
      await click('dialog [data-act=close]')
      const undisturbed = await page(`
        const list = document.querySelector('.inactiveBanks')
        window.answer({ about: { label: 'Haushalt', product: 'Haushalt' }, iban: '' })
        await new Promise((r) => setTimeout(r, 50))
        return list.isConnected`)
      assert.equal(undisturbed, true)
      // The answer is known now. The product is the same as the label, and there is no number.
      await click('[data-act=excluded-joint]')
      assert.equal(
        await text('dialog .txFacts'),
        'Bank\nNordbank\nBezeichnung\nHaushalt\nIBAN\nNennt die Bank nicht\nFreigabe\nBis 14.06.2099',
      )
      assert.equal(await page('return window.asked'), 1)
    })

    await bankTest('a removed account stands in the list under the name it had', async () => {
      await open('accounts')
      await page(
        withBanks +
          `
          bank('Nordbank'); bank('Musterbank')
          app.data.accounts.at(-1).name = 'Musterbank'
          connect()` +
          saves,
      )
      for (const id of ['bank0', 'bank1']) {
        await click('main [data-act=account-' + id + ']')
        await click('dialog [data-act=remove-' + id + ']')
        await click(saving)
        await until('[role=status]', /^Konto entfernt/)
        await page("document.querySelector('[role=status]').textContent = ''")
      }
      // Only a name that differs from the one of the bank is kept.
      assert.deepEqual(await accountNames(), { bank0: 'Konto Nordbank' })
      await click('.inactiveBanks > summary')
      assert.equal(
        await text('.inactiveBanks'),
        'Ausgeschlossene Konten (2)\nKonto Nordbank\nNordbank\nMusterbank\nMusterbank',
      )
    })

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
    // Each main category with its subcategories, as far as they are visible.
    const families = () =>
      page(`
        return [...document.querySelectorAll('.catFamily')]
          .map((family) =>
            [...family.querySelectorAll('button')]
              .filter((el) => el.checkVisibility())
              .map((el) => el.innerText.trim()),
          )
          .filter((names) => names.length)`)
    const fill = (event) => (selector, value) =>
      page(
        'const el = document.querySelector(' +
          JSON.stringify(selector) +
          '); el.value = ' +
          JSON.stringify(value) +
          '; el.dispatchEvent(new Event("' +
          event +
          '", { bubbles: true }))',
      )
    const typed = fill('input')
    const chosen = fill('change')

    await bankTest('the settings show what is set', async () => {
      await open('transactions')
      await page(
        withBanks +
          `
          bank('Nordbank')
          app.data.rows.unshift({
            account: 'bank0', date: app.today, name: 'Testladen', note: '', amount: -1000,
          })
          connect()
          window.server.answers.devices = () => ({ devices: [{ current: true }, {}] })`,
      )
      const accounts = await page("return (await import('/ui/state.mjs')).app.data.accounts.length")
      await click('[data-act=settings]')
      await until('dialog [data-act=access] b', /^2 angemeldet$/)
      const count = await text('.prefBadge')
      assert.match(count, /^[1-9]\d*$/)
      assert.deepEqual(await settingLines(), [
        'Sprache → Deutsch',
        'Farbschema → Wie das Gerät',
        'Verfügbar bis / Für Übersicht & Analysen → zum Gehalt',
        'Noch zu prüfen / Buchungen ohne sichere Kategorie → ' + count,
        'Kategorien',
        'Händler',
        'Automatische Zuordnung / Lernt aus deinen Korrekturen → An',
        'Kontoinhaber / So erkennt Piepen eigene Umbuchungen',
        'Bankhinweise zeigen / Meldungen ohne Betrag → aus',
        'Konten → ' + accounts,
        'Bankabruf → Alle 8 Stunden',
        'Anmeldung & Geräte → 2 angemeldet',
        'Benachrichtigungen → Aus',
        'Daten & Backup',
      ])
      // Below everything else stands which version runs.
      assert.match(
        await page("return document.querySelector('dialog .prefs').lastElementChild.innerText"),
        /^Version \d{4}\.\d\d\.\d\d(-\d+)?$/,
      )
      // All values end at the same edge, on a phone as well.
      const edges = () =>
        page(`
          const ends = [...document.querySelectorAll('dialog .prefRow :is(b:not(:empty), select)')].map(
            (el) => el.getBoundingClientRect().right - (parseFloat(getComputedStyle(el).paddingRight) || 0) * el.matches('select'),
          )
          return [...new Set(ends.map(Math.round))].length`)
      assert.equal(await edges(), 1)
      try {
        await resize(390, 720)
        assert.equal(await edges(), 1)
      } finally {
        await resize()
      }

      // The bookings to review are one step away.
      await click('dialog [data-act=reviewModel]')
      assert.equal(await visible('dialog'), false)
      assert.match(await text('.expenseFilter'), new RegExp('^Zu prüfen · ' + count + '\\b'))

      // What cannot be done does not show, and what was changed does.
      await page(
        withBookings +
          "app.data.mlEnabled = false; app.data.availableUntil = 'month'; app.syncInterval = '12h'; render()",
      )
      await click('[data-act=settings]')
      const lines = await settingLines()
      assert.deepEqual(
        lines.filter((line) => /^(Verfügbar|Noch|Automatische|Bankabruf)/.test(line)),
        [
          'Verfügbar bis / Für Übersicht & Analysen → Monatsende',
          'Automatische Zuordnung / Lernt aus deinen Korrekturen → Aus',
          'Bankabruf → Alle 12 Stunden',
        ],
      )
      // Without a server there is nothing to sign out of.
      await page(
        "Object.assign((await import('/ui/state.mjs')).app, { managed: false, bankReady: false }); (await import('/ui/settings.mjs')).settings()",
      )
      assert.deepEqual((await settingLines()).slice(-3), [
        'Konten → ' + accounts,
        'Bankabruf',
        'Daten & Backup',
      ])
      assert.equal(await visible('dialog [data-act=lock]'), false)
      assert.deepEqual(errors, [])
    })

    await bankTest('a choice in the settings is saved and leaves the window as it is', async () => {
      await open('transactions')
      await page(withBanks + "bank('Nordbank'); connect()" + saves)
      const state = () =>
        page(`
          const dialog = document.querySelector('dialog')
          const { showNotices = false, availableUntil = 'salary' } = window.server.state
          return {
            top: Math.round(dialog.scrollTop),
            focus: document.activeElement.id,
            shown: [dialog.querySelector('#bankNotices').checked, dialog.querySelector('#availableUntil').value],
            saved: [showNotices, availableUntil],
          }`)
      try {
        await resize(390, 500)
        await click('[data-act=settings]')
        await page("document.querySelector('#bankNotices').scrollIntoView({ block: 'nearest' })")
        const { top } = await state()
        assert.ok(top > 50, 'the window is scrolled')
        await click('#bankNotices')
        await until('dialog .settingsFeedback', /^Bankhinweise werden angezeigt · Synchronisiert$/)
        assert.deepEqual(await state(), {
          top,
          focus: 'bankNotices',
          shown: [true, 'salary'],
          saved: [true, 'salary'],
        })

        // The second change comes while the first one is still being saved.
        await page(`
          const change = (id, part, value) => {
            const el = document.querySelector(id)
            el[part] = value
            el.dispatchEvent(new Event('change', { bubbles: true }))
          }
          change('#availableUntil', 'value', 'month')
          change('#bankNotices', 'checked', false)`)
        await until('dialog .settingsFeedback', /^Bankhinweise ausgeblendet · Synchronisiert$/)
        const both = { top, focus: 'bankNotices', shown: [false, 'month'], saved: [false, 'month'] }
        assert.deepEqual(await state(), both)

        // If saving fails, the window shows what is really set and stays where it was.
        await page(`
          window.server.answers.save = () => ({ status: 500, error: 'Im Moment nicht.' })
          document.querySelector('dialog').scrollTop -= 20`)
        await chosen('#availableUntil', 'salary')
        await until('dialog .settingsFeedback', /^Speichern nicht bestätigt/)
        assert.deepEqual(await state(), { ...both, top: top - 20, focus: '' })

        // The color scheme belongs to the device, so the server is not asked.
        await chosen('#theme', 'dark')
        assert.deepEqual(
          await page(
            "return [localStorage['piepen-theme'], document.documentElement.dataset.theme]",
          ),
          ['dark', 'dark'],
        )
        assert.equal(await visible('dialog'), true)
      } finally {
        await page("(await import('/ui/preferences.mjs')).setTheme('auto')")
        await resize()
      }
      assert.deepEqual(errors, [])
    })

    // Puts the German texts back even if the test fails.
    const germanAgain = `
      const { useLanguage } = await import('/ui/preferences.mjs')
      const { render } = await import('/ui/render.mjs')
      await useLanguage('de')
      render()`
    await bookingTest('every page and window shows the texts of one language', async () => {
      // Texts that belong to the other language only. The names of bookings and merchants are the
      // same in both.
      const strangers = (id) =>
        page(`
          const { app } = await import('/ui/state.mjs')
          const { pages, render } = await import('/ui/render.mjs')
          const { useLanguage } = await import('/ui/preferences.mjs')
          const { settings } = await import('/ui/settings.mjs')
          const { edit } = await import('/ui/transactions.mjs')
          const { newContract, planForm } = await import('/ui/contract-dialog.mjs')
          const { pickCategory } = await import('/ui/category-picker.mjs')
          const { default: german } = await import('/shared/languages/de.mjs')
          const { shopIndex } = await import('/shared/merchants.mjs')
          await useLanguage('${id}')
          const names = [...app.data.rows, ...shopIndex(app.data).list].map((x) => x.name)
          const all = Object.entries(german).map(([en, de]) => [en.replace(/\\|.*$/, ''), de])
          if ('${id}' === 'de') for (const both of all) both.reverse()
          // "{n} accounts" as a pattern for "3 accounts". "{n}st" has no word of its own.
          const patterns = (texts) =>
            texts
              .filter((text) => /\\p{L}/u.test(text.replace(/\\{\\w+\\}\\p{L}*/gu, '')))
              .map((text) => RegExp('^' + text.replace(/[.*+?^$()|[\\]]/g, '\\\\$&').replace(/{\\w+}/g, '.+') + '$'))
          const own = patterns(all.map(([text]) => text))
          const other = patterns(all.map(([, text]) => text))
          const found = new Set()
          const titles = new Set()
          // Without the last message and the last list of categories, which stay behind unseen.
          const look = (where, places = 'body > :not(.catPicker, [role=status])') => {
            const texts = []
            for (const place of document.querySelectorAll(places)) {
              const nodes = document.createTreeWalker(place, NodeFilter.SHOW_TEXT)
              while (nodes.nextNode())
                if (!names.includes(nodes.currentNode.data)) texts.push(nodes.currentNode.data)
              for (const el of place.querySelectorAll('[aria-label], [title], [placeholder]'))
                texts.push(el.ariaLabel, el.title, el.placeholder)
            }
            for (const text of new Set(texts.flatMap((x) => (x || '').split(' · ').map((y) => y.trim())))) {
              const fits = (pattern) => pattern.test(text)
              if (other.some(fits) && !own.some(fits)) found.add(where + ': ' + text)
            }
          }
          const dialog = document.querySelector('dialog')
          dialog.replaceChildren()
          for (const name of Object.keys(pages())) {
            location.hash = name
            render()
            titles.add(document.querySelector('main h1').innerText)
            look(name)
          }
          for (const act of ['', 'prefCategories', 'manageShops', 'modelPrefs', 'ownerSettings', 'bankSettings', 'dataPrefs']) {
            settings()
            if (act) dialog.querySelector('[data-act=' + act + ']').click()
            look('settings ' + act)
            // The icons of all merchants. A reload would break off what still loads.
            await Promise.allSettled([...dialog.querySelectorAll('img')].map((img) => img.decode()))
          }
          edit(0)
          look('booking')
          pickCategory(dialog.querySelector('[data-act=pickCategory]'))
          look('categories', '.catPicker')
          document.querySelector('.catPicker').close()
          planForm(app.active[0])
          look('contract')
          newContract()
          look('new contract')
          dialog.close()
          location.hash = 'overview'
          window.addNews()
          names.push(...app.data.rows.map((x) => x.name))
          document.querySelector('[data-act=allNews]').click()
          look('news')
          app.data = structuredClone(window.saved)
          return [titles.size, [...found]]`)
      await page(withNews + 'window.addNews = addNews')
      try {
        assert.deepEqual(await strangers('en'), [everyPage.length, []])
        assert.deepEqual(await strangers('de'), [everyPage.length, []])
      } finally {
        await page(germanAgain)
      }
      assert.deepEqual(errors, [])
    })
    await bookingTest('amounts, days and categories follow the language', async () => {
      const amount = 'dialog [name=planned]'
      const listed = () =>
        page(`
          return [...document.querySelectorAll('#results .row')]
            .slice(0, 3)
            .map((row) => [...row.children].slice(1).map((el) => el.innerText).join(' '))
            .map((line) => line.replace(/\\s+/g, ' ').trim())`)
      try {
        await click('[data-act=settings]')
        assert.equal((await settingLines())[0], 'Sprache → Deutsch')
        assert.equal(await page('return document.documentElement.lang'), 'de')
        await chosen('#language', 'en')
        await until('dialog h2', /^Settings$/)
        // The window is drawn again in the new language, and the choice keeps the focus.
        assert.equal((await settingLines())[0], 'Language → English')
        assert.deepEqual(
          await page('return [document.activeElement.id, document.documentElement.lang]'),
          ['language', 'en'],
        )
        assert.equal(await text('nav'), 'Overview\nTransactions\nContracts\nInsights')
        await page(
          withBookings +
            `
            app.data.labels.Modellbau = { parent: 'Freizeit' }
            booking({ amount: -123456, cat: 'Lebensmittel' })
            booking({ name: 'Buchladen Muster', cat: 'Modellbau' })
            booking({ name: unnamed, cat: 'Freizeit' })
            prepare(app.data)
            q('dialog').close()
            render()`,
        )
        const all = {
          Testladen: 'Testladen Groceries · Current account -€1,234.56',
          'Buchladen Muster': 'Buchladen Muster Modellbau · Current account -€10.00',
          'Bank transaction': 'Bank transaction Leisure · Current account -€10.00',
        }
        const today = (await page("return (await import('/ui/state.mjs')).app.today")).split('-')
        for (const [query, ...names] of [
          ['testladen', 'Testladen'],
          ['1,234.56', 'Testladen'],
          ['buchladen ' + today.reverse().join('/'), 'Buchladen Muster'],
          ['bank transaction', 'Bank transaction'],
        ]) {
          await typed('#query', query)
          assert.deepEqual(
            await listed(),
            names.map((name) => all[name]),
            query,
          )
        }
        // Only what is shown is translated. The data keeps the German names.
        assert.deepEqual(
          await page(`
            const { app } = await import('/ui/state.mjs')
            const names = ['Testladen', 'Buchladen Muster', 'Bankbuchung']
            return names.map((name) => app.data.rows.find((r) => r.name === name)?.cat)`),
          ['Lebensmittel', 'Modellbau', 'Freizeit'],
        )

        // An amount is typed as it is shown.
        await page(withContracts + 'openRent({ confirmed: true })')
        await typed(amount, '1,234.5')
        await click(saving)
        await page(withContracts + 'openContract(rent)')
        assert.deepEqual(
          await page(`
            const { app } = await import('/ui/state.mjs')
            const plan = Object.values(app.data.plans).find((x) => x.amount)
            return [plan.amount, document.querySelector('${amount}').value]`),
          [123450, '€1,234.50'],
        )
        await page("document.querySelector('dialog').close()")

        // The choice is still there after the app was closed.
        await reload()
        assert.equal(await text('nav'), 'Overview\nTransactions\nContracts\nInsights')
        // Without a choice a new app is in English. One that was in use before there was one stays
        // German.
        const forgotten = "sessionStorage.newcomer = 1; localStorage.removeItem('piepen-language');"
        await page(forgotten)
        await reload()
        assert.equal(await text('main h1'), 'Transactions')
        await page(
          forgotten +
            `
            const { app, storage } = await import('/ui/state.mjs')
            localStorage.setItem(storage, JSON.stringify(app.data))`,
        )
        await reload()
        assert.equal(await text('main h1'), 'Buchungen')
      } finally {
        await page(
          `
          const { app, example, storage } = await import('/ui/state.mjs')
          localStorage.removeItem(storage)
          sessionStorage.removeItem('newcomer')
          Object.assign(app, { demo: true, saved: null, query: '' })` +
            germanAgain +
            '; window.saved = example()',
        )
      }
      assert.deepEqual(errors, [])
    })
    await bankTest('the language is the same on all devices', async () => {
      await open('overview')
      await page(
        withBanks +
          `
          bank('Nordbank')
          connect()
          window.server.answers.language = ({ language }) => {
            window.server.settings.language = language
          }`,
      )
      try {
        await click('[data-act=settings]')
        await chosen('#language', 'en')
        await until('dialog h2', /^Settings$/)
        assert.equal(await page('return window.server.settings.language'), 'en')

        // If the server does not take it, the window shows what is really set.
        await page(`
          window.server.answers.language = () => ({ status: 502, error: 'The request failed.' })`)
        await chosen('#language', 'de')
        await until('dialog .settingsFeedback', /^The request failed\.$/)
        assert.equal((await settingLines())[0], 'Language → English')

        // Another device chooses German. It waits until the window is closed.
        const check = "await (await import('/ui/sync.mjs')).loadBank('state', {}, true)"
        await page("window.server.settings.language = 'de';" + check)
        assert.equal(await text('dialog h2'), 'Settings')
        await page("document.querySelector('dialog').close();" + check)
        assert.match(await text('nav'), /^Übersicht\n/)
        assert.equal(await page("return localStorage['piepen-language']"), 'de')
      } finally {
        await page(germanAgain)
      }
      assert.deepEqual(errors, [])
    })

    await bankTest('every page of the settings leads back step by step', async () => {
      await open('transactions')
      await page(
        withBanks +
          `
          bank('Nordbank')
          connect()
          Object.assign(app, { saved: example(), version: 0 })
          window.server.version = 0
          window.server.answers.devices = () => ({
            devices: [{ id: 'one', device: 'Testgerät', current: true, seen: iso(-1), until: iso(24) }],
          })
          window.server.answers['totp-setup'] = () => ({ secret: 'ABCDEFGH', uri: 'otpauth://totp/Test', qr: '' })` +
          saves,
      )
      try {
        await resize(320, 500)
        await click('[data-act=settings]')
        for (const [act, title] of Object.entries({
          prefCategories: 'Kategorien',
          manageShops: 'Händler verwalten',
          modelPrefs: 'Automatische Zuordnung',
          ownerSettings: 'Kontoinhaber',
          bankSettings: 'Bankabruf',
          notifications: 'Benachrichtigungen',
        }))
          assert.deepEqual(await walk(act, 'settings'), [title, 'Einstellungen'])
        const access = 'Anmeldung & Geräte'
        assert.deepEqual(
          await walk(
            'access',
            'setPassword',
            'access',
            'totpSetup',
            'access',
            'device-0',
            'access',
          ),
          [
            access,
            'Passwort ändern',
            access,
            'Andere App einrichten',
            access,
            'Gerät abmelden?',
            access,
          ],
        )
        // The second step of the app leads back as well.
        await walk('totpSetup')
        await page(
          "document.querySelector('[name=password]').value = 'Test'; document.querySelector('dialog form').requestSubmit()",
        )
        await until('dialog .appGuide p', /^Scanne den Code/)
        await click('.appGuide summary')
        assert.equal(await visible('.appGuide code'), true)
        assert.equal(await text('.appGuide code'), 'ABCD EFGH')
        assert.deepEqual(await walk('access', 'settings'), [access, 'Einstellungen'])

        // The settings are found again at the place where they were left.
        const place = () => page("return Math.round(document.querySelector('dialog').scrollTop)")
        await page("document.querySelector('dialog').scrollTop = 200")
        const data = 'Daten & Backup'
        assert.deepEqual(await walk('dataPrefs', 'migrate', 'dataPrefs', 'settings'), [
          data,
          'Lokale Daten übernehmen?',
          data,
          'Einstellungen',
        ])
        assert.equal(await place(), 200)
        await page("(await import('/ui/state.mjs')).app.managed = false")
        assert.deepEqual(await walk('dataPrefs', 'reset', 'dataPrefs', 'settings'), [
          data,
          'Alle eigenen Daten löschen?',
          data,
          'Einstellungen',
        ])
        await page("(await import('/ui/state.mjs')).app.managed = true")

        // Saving leads back as well.
        await walk('ownerSettings')
        await click('dialog [name=names]')
        await keys('Alex Beispiel, Jonas Muster,')
        await click(saving)
        await until('dialog .settingsFeedback', /^Kontoinhaber gespeichert · Synchronisiert$/)
        assert.deepEqual([await text('dialog h2'), await place()], ['Einstellungen', 200])
        assert.deepEqual(await page('return window.server.state.ownerNames'), [
          'Alex Beispiel',
          'Jonas Muster',
        ])
        await walk('modelPrefs')
        const learned = () => text('dialog .prefGroup:last-child')
        assert.match(await learned(), /^Stand\s+Braucht noch Beispiele[^]*\s0 von 6\s/)
        // Six merchants of two categories are enough to learn from.
        for (const [count, state] of [
          [5, /^Stand\s+Braucht noch Beispiele[^]*\s5 von 6\s/],
          [6, /^Stand\s+Genug Beispiele\s/],
        ]) {
          await page(`
            const { app } = await import('/ui/state.mjs')
            const names = [...new Set(app.data.rows.filter((r) => !r.transfer).map((r) => r.name))]
            for (const r of app.data.rows) {
              const place = names.indexOf(r.name)
              if (place >= 0 && place < ${count}) r.cat = place % 2 ? 'Mobilität' : 'Lebensmittel'
            }`)
          await walk('settings', 'modelPrefs')
          assert.match(await learned(), state)
        }
        await page(
          "(await import('/ui/state.mjs')).app.data.mlStats = { ready: true, merchants: 6 }",
        )
        await walk('settings', 'modelPrefs')
        assert.match(await learned(), /^Stand\s+Gelernt von\s+6 Händlern\s+Selbst eingeordnet\s/)
        await click('#enableModel')
        await until('dialog .settingsFeedback', /^Lernen ausgeschaltet/)
        assert.equal(await page('return window.server.state.mlEnabled'), false)
        assert.match(await learned(), /^Kategorien lernen\s/)
        assert.equal(await page('return document.activeElement.id'), 'enableModel')

        // Opened anew they start at the top.
        await page("document.querySelector('dialog').close()")
        await click('[data-act=settings]')
        assert.equal(await place(), 0)
      } finally {
        await page("delete (await import('/ui/state.mjs')).app.saved")
        await resize()
      }
      assert.deepEqual(errors, [])
    })

    await bankTest('changes of the bank sync are saved at once', async () => {
      await open('accounts')
      await page(
        withBanks +
          `
          bank('Nordbank')
          bank('Musterbank')
          Object.assign(app, { openingRefresh: true, attended: true, historyRange: '1y' })
          connect()
          window.asked = []
          const { answers, settings } = window.server
          for (const [path, id, name] of [
            ['sync-interval', 'syncInterval', 'interval'],
            ['opening-refresh', 'openingRefresh', 'enabled'],
            ['history-range', 'historyRange', 'range'],
          ])
            answers[path] = (args) => {
              window.asked.push(args)
              if (window.refused) return { status: 500, error: 'Im Moment nicht.' }
              settings[id] = args[name]
              return { ok: true }
            }`,
      )
      // What the server was told, once it is this much.
      const asked = (count) =>
        page(`
          while (window.asked.length < ${count}) await new Promise((done) => setTimeout(done, 20))
          return window.asked`)
      try {
        await click('[data-act=settings]')
        assert.deepEqual(await walk('bankSettings'), ['Bankabruf'])
        assert.deepEqual(await settingLines(), [
          'Im Hintergrund → Alle 8 Stunden',
          'Auch beim Öffnen der App / Höchstens alle zwei Stunden → an',
          'Erster Abruf / Soweit die Bank es erlaubt → 1 Jahr zurück',
          'Konto → Konto Nordbank',
          'Zeitraum → So weit wie möglich',
          'Bisher gespeichert → noch nichts',
          'Zugang → Eingerichtet',
        ])
        // The page behind the window tells the new time of the next fetch at once.
        const next = await page(`
          const nextSync = Date.now() + 24 * 3600000
          window.server.links = window.server.state.accounts
            .filter((a) => a.bank)
            .map(({ id, name }) => ({ id, name, until: '2099-01-01', nextSync, accounts: [{ id, name }] }))
          return new Date(nextSync).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })`)
        await chosen('#syncInterval', '24h')
        await until('dialog .settingsFeedback', /^Gespeichert$/)
        await until('.bankOverview', new RegExp('Nächster Abruf morgen gegen ' + next + '$'))
        await click('#openingRefresh')
        await chosen('#historyRange', '3y')
        assert.deepEqual(await asked(3), [{ interval: '24h' }, { enabled: false }, { range: '3y' }])
        assert.deepEqual(await walk('settings'), ['Einstellungen'])
        assert.ok((await settingLines()).includes('Bankabruf → Alle 24 Stunden'))

        // What was not saved does not stay on screen.
        await walk('bankSettings')
        const set = async () =>
          (await settingLines()).slice(0, 3).map((line) => line.split(' → ')[1])
        const saved = ['Alle 24 Stunden', 'aus', '3 Jahre zurück']
        assert.deepEqual(await set(), saved)
        await page('window.refused = true')
        for (const [count, change] of [
          [4, () => chosen('#syncInterval', '6h')],
          [5, () => click('#openingRefresh')],
          [6, () => chosen('#historyRange', '90d')],
        ]) {
          await change()
          await asked(count)
          await until('dialog [role=alert]', /^Nicht gespeichert\. Im Moment nicht\.$/)
          assert.deepEqual(await set(), saved)
        }
        await page('window.refused = false')
        await chosen('#historyRange', '2y')
        await until('dialog .settingsFeedback', /^Gespeichert$/)
        assert.equal(await text('dialog [role=alert]'), '')
        assert.deepEqual(await set(), ['Alle 24 Stunden', 'aus', '2 Jahre zurück'])

        // What was chosen on another device arrives with the next check.
        await click('dialog [data-act=close]')
        await page(
          "window.server.settings.syncInterval = '6h'; await (await import('/ui/sync.mjs')).refreshBank()",
        )
        await click('[data-act=settings]')
        assert.ok((await settingLines()).includes('Bankabruf → Alle 6 Stunden'))
        await walk('bankSettings')
        assert.deepEqual(await set(), ['Alle 6 Stunden', 'aus', '2 Jahre zurück'])

        // What loading older bookings has brought is in sight.
        await resize(390, 500)
        await page(`
          window.server.answers.backfill = (args) => {
            window.asked.push(args)
            return { added: 2 }
          }`)
        await click('dialog [data-act=backfill]')
        await until('#historyResult', /^2 neue Buchungen übernommen\.$/)
        assert.deepEqual(await page('return window.asked.at(-1)'), { id: 'bank0', range: 'max' })
        assert.ok(
          await page(`
            const bottom = (selector) => document.querySelector(selector).getBoundingClientRect().bottom
            return bottom('#historyResult') <= bottom('dialog')`),
        )

        // Without a bank there is nothing to fetch yet, only the way there.
        await page(
          "(await import('/ui/state.mjs')).app.links = []; (await import('/ui/banks.mjs')).bankSettings()",
        )
        assert.equal(
          (await settingLines()).at(-2),
          'Zu den Konten / Verbinde dort zuerst eine Bank',
        )
        assert.equal(await visible('dialog [data-act=backfill]'), false)
        await click('dialog [data-act=goto-accounts]')
        assert.equal(await visible('dialog'), false)
      } finally {
        await page('delete window.refused')
        await resize()
      }
      assert.deepEqual(errors, [])
    })

    await bankTest('a bank is connected by its country and its name', async () => {
      await open('accounts')
      await page(
        withBanks +
          `
          connect()
          Object.assign(window.server.answers, {
            banks: ({ country }) =>
              ({ DE: [], AT: ['Musterbank', 'Testbank'] })[country] ?? { error: country, status: 400 },
            connect: ({ country, name }) => ({ error: name + ' in ' + country, status: 400 }),
          })`,
      )
      await click('[data-act=connect]')
      const shown = () =>
        page(`
          const select = document.querySelector('dialog label select')
          return [
            document.querySelector('dialog h2').innerText,
            select.closest('label').firstChild.data,
            select.selectedOptions[0].text,
          ]`)
      assert.deepEqual(await shown(), ['Bank verbinden', 'Land', 'Deutschland'])
      assert.equal(
        await page(
          "return [...document.querySelectorAll('#country option')].map((x) => x.text).join(' ')",
        ),
        'Belgien Bulgarien Dänemark Deutschland Estland Finnland Frankreich Griechenland Irland ' +
          'Island Italien Kroatien Lettland Liechtenstein Litauen Luxemburg Malta Niederlande ' +
          'Norwegen Österreich Polen Portugal Rumänien Schweden Slowakei Slowenien Spanien ' +
          'Tschechien Ungarn Zypern',
      )

      // A country without banks can be exchanged for another one.
      await click(saving)
      await until('dialog [role=alert]', /^Keine Banken gefunden\.$/)
      await chosen('#country', 'AT')
      assert.deepEqual(await shown(), ['Bank verbinden', 'Land', 'Österreich'])
      await click(saving)
      await until('dialog h2', /^Bank auswählen$/)
      assert.deepEqual(await shown(), ['Bank auswählen', 'Bank', 'Musterbank'])
      await chosen('#institution', 'Testbank')
      await click(saving)
      await until('dialog [role=alert]', /^Testbank in AT$/)
      await click('dialog [data-act=close]')
      assert.deepEqual(errors, [])
    })

    // The steps of the setup with a mark for each that is done or on the screen, and its heading.
    const setupStep = () =>
      page(`
        const marks = { done: '✓ ', step: '→ ' }
        const { scrollWidth, clientWidth } = document.documentElement
        return [
          [...document.querySelectorAll('.setup ol li')]
            .map((li) => (marks[li.className || li.getAttribute('aria-current')] ?? '') + li.innerText)
            .join(', '),
          document.querySelector('.setup h2').innerText + (scrollWidth > clientWidth ? ' is too wide' : ''),
        ]`)
    // The width of the logo and the field that is ready for typing.
    const firstLook = () =>
      page(`
        const frame = () => new Promise(requestAnimationFrame)
        await frame()
        await frame()
        return [document.querySelector('main img').offsetWidth, document.activeElement.name]`)
    const next = '.signinForm > .primary'
    const password = 'Ein Test-Passwort mit 1 Zahl!'
    const choosePassword = async (first, second = first) => {
      await typed('.setup [name=password]', first)
      await typed('.setup [name=repeat]', second)
      await click(next)
    }
    // Chooses a file as the window of the browser would and waits until it was read.
    const chooseKey = (name, key) =>
      page(`
        const files = new DataTransfer()
        files.items.add(new File([${JSON.stringify(key)}], '${name}'))
        const input = document.querySelector('.keyFile input')
        input.files = files.files
        input.dispatchEvent(new Event('change', { bubbles: true }))
        while (document.querySelector('.keyFile small').innerText !== '${name}')
          await new Promise((done) => setTimeout(done, 20))`)
    const applicationId = '00000000-0000-4000-8000-000000000001'

    await t.test('the setup leads from its link to the first bank', async (t) => {
      const { address, token } = await newInstallation(t)
      const message = '.signinForm [role=alert]'
      try {
        await resize(320, 800)
        await open('', address)
        // A new installation starts in English.
        assert.match(await text('.signin'), /^Set up Piepen\s+Open the setup link/)
        // The link also works in the same tab. Its token does not stay in the address.
        await page("location.hash = 'setup=" + token + "'").catch(() => {})
        await until('.setup h2', /^Choose a password$/)
        assert.equal(await page('return location.href'), address)
        // The language stands above the first step. Changing it keeps what has been entered.
        const fields = () =>
          page(`
            const fields = document.querySelectorAll('.setup :is(select, h2, input[type=password])')
            return [...fields].map((el) => [el.name ?? el.innerText, el.value, el.offsetWidth])`)
        const [, , width] = (await fields())[0]
        const filled = (id, title) => [
          ['language', id, width],
          [title, null, width],
          ['password', 'too short', width],
          ['repeat', 'too short', width],
        ]
        await choosePassword('too short')
        await until(message, /^The password needs at least 16 characters, numbers and symbols\.$/)
        assert.deepEqual(await fields(), filled('en', 'Choose a password'))
        await chosen('.setup [name=language]', 'de')
        await until('.setup h2', /^Passwort festlegen$/)
        assert.deepEqual(await fields(), filled('de', 'Passwort festlegen'))
        await choosePassword('zu kurz')
        await until(message, /^Das Passwort braucht mindestens 16 Zeichen, Zahlen und Sonder/)
        await choosePassword(password, password + '?')
        await until(message, /^Die beiden Passwörter sind verschieden\.$/)
        await choosePassword(password)
        await until('.setup h2', /^Zwei-Faktor-App verbinden$/)

        // After a reload the setup starts over without needing the link again.
        await reload()
        const steps = ['Passwort', 'Zwei-Faktor-App', 'Enable Banking']
        const [first, second, third] = steps
        assert.deepEqual(await setupStep(), [
          ['→ ' + first, second, third].join(', '),
          'Passwort festlegen',
        ])
        assert.deepEqual(await firstLook(), [42, 'password'])
        // In a wide font the names of the steps wrap, so the page does not get wider.
        await page("document.querySelector('.setup ol').style.letterSpacing = '3px'")
        assert.equal((await setupStep())[1], 'Passwort festlegen')
        await click('.setup [name=remember]')
        await choosePassword(password)
        await until('.setup h2', /^Zwei-Faktor-App verbinden$/)
        assert.deepEqual(await setupStep(), [
          ['✓ ' + first, '→ ' + second, third].join(', '),
          'Zwei-Faktor-App verbinden',
        ])
        assert.equal(await visible('.appGuide svg'), true)
        await click('.appGuide summary')
        const secret = (await text('.appGuide code')).replaceAll(' ', '')
        await page(`
          const { fetch } = window
          window.fetch = (url, options) => {
            if (url.endsWith('setup-finish')) window.finished = JSON.parse(options.body)
            return fetch(url, options)
          }`)
        await typed('.setup [name=code]', '12345x')
        await page("document.querySelector('.setup form').noValidate = true")
        await click(next)
        await until(message, /Code/)
        await typed('.setup [name=code]', totpCode(secret, Math.floor(Date.now() / 30000)))
        await click(next)
        await until('.setup h2', /^Enable Banking einrichten$/)
        assert.deepEqual(
          await page('return [window.finished.remember, window.finished.language]'),
          [false, 'de'],
        )

        assert.deepEqual(await setupStep(), [
          ['✓ ' + first, '✓ ' + second, '→ ' + third].join(', '),
          'Enable Banking einrichten',
        ])
        assert.deepEqual(
          await page(
            "return [...document.querySelectorAll('.setupEntry')].map((el) => el.innerText)",
          ),
          [
            'Application name und description\nPiepen',
            'Allowed redirect URLs\n' + address + 'callback',
            'Privacy URL und Terms URL\n' + address.slice(0, -1),
            'Email for data protection matters\ndeine E-Mail-Adresse',
          ],
        )
        await page('navigator.clipboard.writeText = async (text) => { window.copied = text }')
        await click('.setupEntry [aria-label^=Allowed]')
        assert.equal(await page('return window.copied'), address + 'callback')
        await until('[role=status]', /^Kopiert$/)

        // What is missing at Enable Banking is still known after a reload.
        assert.equal(await page("return document.querySelector('" + next + "').disabled"), true)
        const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
        await chooseKey(applicationId + '.pem', privateKey.export({ type: 'pkcs8', format: 'pem' }))
        await click(next)
        const missing =
          /^Schlüsseldatei passt\s+Anwendung „Testfirma“, Production\s+Ändern\s+Adresse für die Rückkehr fehlt[^]+\/callback\s+Konten noch nicht freigeschaltet/
        await until('.setupPart', missing)
        await reload()
        await until('.setupPart', missing)
        assert.equal((await setupStep())[1], 'Enable Banking einrichten')
        await click(next)
        await until('.setup h2', /^Piepen ist eingerichtet$/)
        assert.deepEqual(await setupStep(), [
          steps.map((name) => '✓ ' + name).join(', '),
          'Piepen ist eingerichtet',
        ])

        // The access is in use without a restart of the server.
        await click(next)
        await until('dialog h2', /^Bank verbinden$/)
        await click(saving)
        await until('dialog h2', /^Bank auswählen$/)
        assert.equal(await page("return document.querySelector('#institution').value"), 'Nordbank')

        // The first sign-in needs the app that was connected just before.
        await click('dialog [data-act=close]')
        await click('[data-act=settings]')
        await click('dialog [data-act=lock]')
        await until('.signin h1', /^Willkommen zurück$/)
        assert.equal(await visible('.signin [name=code]'), true)
        // Another device gets the language from the server, whatever it remembers.
        for (const remembered of ['', "localStorage['piepen-language'] = 'en'"]) {
          await page('localStorage.clear();' + remembered)
          await reload()
          await until('.signin h1', /^Willkommen zurück$/)
        }
        assert.deepEqual(await firstLook(), [80, 'password'])
        assert.deepEqual(errors, [])
      } finally {
        await resize()
        await open('overview')
      }
    })

    await bankTest('the access to Enable Banking can be set up later', async () => {
      await open('overview')
      const found = (answer) => page('window.found = ' + JSON.stringify(answer))
      // The answer comes later, with window.answer.
      const pending = () => page('window.found = new Promise((done) => (window.answer = done))')
      const application = { name: 'Testfirma', production: true, redirect: true, active: true }
      await page(
        withBanks +
          `
          connect()
          Object.assign(window, { asked: [], found: { ready: false } })
          window.server.settings.bank = app.bankReady = false
          window.server.answers['check-bank-access'] = (args) => {
            window.asked.push(args)
            return window.found
          }
          render()`,
      )
      const title = 'Enable Banking einrichten'
      const guide = /^1\. Anwendung anlegen/
      await resize(320, 700)
      try {
        // Three ways lead there: the first bank, the list of the banks and the settings.
        await click('.head [data-act=connect]')
        await until('dialog h2', RegExp('^' + title + '$'))
        assert.equal(await visible('dialog .settingsBack'), false)
        await click('dialog [data-act=close]')
        await open('accounts')
        assert.match(
          await text('.bankList'),
          /^Bankverbindungen\s+Dafür braucht Piepen einen Zugang zu Enable Banking\.\s+Einrichten$/,
        )
        await click('.bankList [data-act=bankAccess]')
        await until('dialog h2', RegExp('^' + title + '$'))
        await click('dialog [data-act=close]')
        await click('[data-act=settings]')
        await walk('bankSettings')
        assert.deepEqual(await settingLines(), ['Zugang / Nötig für jeden Bankabruf → Einrichten'])
        assert.deepEqual(await walk('bankAccess', 'bankSettings', 'bankAccess'), [
          title,
          'Bankabruf',
          title,
        ])

        // A file under another name does not tell the application.
        await chooseKey('key.pem', 'first key')
        await typed('dialog [name=id]', ' ' + applicationId + ' ')
        assert.equal(await visible('dialog [name=id]'), true)
        await found({ ready: false, application: { ...application, production: false } })
        await click(saving)
        await until(
          'dialog .setupPart',
          /^Schlüsseldatei passt[^]+Sandbox[^]+Nur für Tests geeignet/,
        )
        assert.deepEqual(await page('return window.asked.at(-1)'), {
          id: applicationId,
          key: 'first key',
        })
        assert.equal(await text(saving), 'Neue Anwendung anlegen')
        await click(saving)
        await until('dialog .setupPart', guide)

        // What was chosen stays when it is refused. Until the next answer the button rests.
        await chooseKey(applicationId + '.pem', 'second key')
        assert.equal(await visible('dialog [name=id]'), false)
        await found({ status: 400, error: 'Nicht bekannt.' })
        await click(saving)
        await until('dialog [role=alert]', /^Nicht bekannt\.$/)
        assert.match(await text('.keyFile'), /^Schlüsseldatei ausgewählt/)
        await pending()
        await click(saving)
        assert.equal(await page("return document.querySelector('" + saving + "').disabled"), true)
        assert.equal(await text('dialog [role=alert]'), '')
        await page('window.answer({ ready: false, application: { active: false } })')
        await until(
          'dialog .setupPart',
          /^Schlüsseldatei passt\s+Ändern\s+Konten noch nicht freigeschaltet/,
        )
        await page('window.server.settings.bank = true')
        await found({ ready: true, application })
        await click(saving)
        await until('dialog h2', /^Bank verbinden$/)
        await until('dialog .settingsFeedback', /^Enable Banking ist eingerichtet$/)
        assert.deepEqual(await page('return window.asked.at(-1)'), {
          id: applicationId,
          key: 'second key',
        })

        // Banks that are linked already come back with the access.
        await page(`
          window.server.links = [{ id: 'one', name: 'Nordbank', until: '2099-01-01', accounts: [] }]
          ;(await import('/ui/state.mjs')).app.bankReady = false
          ;(await import('/ui/banks.mjs')).bankSettings()`)
        assert.deepEqual(await walk('bankAccess'), ['Bankabruf'])
        await until('dialog .settingsFeedback', /^Enable Banking ist eingerichtet$/)
        assert.equal((await settingLines()).at(-1), 'Zugang → Eingerichtet')

        // An access in use shows its state and can give way to another one.
        assert.deepEqual(await walk('bankAccess'), ['Zugang zu Enable Banking'])
        assert.match(
          await text('dialog .setupPart'),
          /^Schlüsseldatei passt\s+Anwendung „Testfirma“, Production\s+Ändern\s+Adresse für die Rückkehr stimmt\s+Konten sind freigeschaltet$/,
        )
        assert.deepEqual(await page('return window.asked.at(-1)'), {})
        assert.equal(await visible(saving), false)
        await click('dialog [data-act=otherKey]')
        await until('dialog .setupPart', guide)
        assert.match(await text('dialog form'), /musst du deine Banken danach neu verbinden\./)

        // Without an answer the stored key is checked again on request.
        await walk('bankSettings')
        await found({ status: 502, error: 'Im Moment nicht.' })
        await walk('bankAccess')
        await until('dialog [role=alert]', /^Im Moment nicht\.$/)
        assert.match(await text('dialog .setupPart'), /^Schlüsseldatei ist gespeichert\s+Ändern$/)
        await found({ ready: true, application })
        await click(saving)
        await until('dialog .setupPart', /Konten sind freigeschaltet$/)

        // A window that was closed before the answer stays closed.
        const closeEarly = async () => {
          await click('dialog [data-act=close]')
          await page('window.answer({ ready: false }); await new Promise((r) => setTimeout(r, 50))')
          assert.equal(await visible('dialog'), false)
        }
        await click('dialog [data-act=otherKey]')
        await chooseKey(applicationId + '.pem', 'third key')
        await pending()
        await click(saving)
        await closeEarly()
        await page("(await import('/ui/banks.mjs')).bankSettings()")
        await pending()
        await click('dialog [data-act=bankAccess]')
        await closeEarly()

        // An access from the server is not to be changed here.
        await page(`
          window.server.settings.accessInEnv = true
          await (await import('/ui/sync.mjs')).loadBank()
          ;(await import('/ui/banks.mjs')).bankSettings()`)
        assert.ok(!(await settingLines()).some((line) => line.startsWith('Zugang')))
      } finally {
        await resize()
      }
      assert.deepEqual(errors, [])
    })

    await bankTest('the setup after a reset and of older installations', async () => {
      await open('overview')
      await page(
        withBanks +
          `
          connect()
          Object.assign(window, { asked: [], session: { authenticated: true, twoFactor: true } })
          const answer = (path, value) =>
            (window.server.answers[path] = (args) => {
              window.asked.push(path)
              return value(args)
            })
          const setup = () => ({ secret: 'ABCDEFGH', uri: 'otpauth://totp/Test', qr: '' })
          answer('setup-start', setup)
          answer('totp-setup', setup)
          for (const path of ['setup-finish', 'totp-enable', 'skip-bank-access'])
            answer(path, () => ({ ok: true }))
          answer('session', () => window.session)
          answer('check-bank-access', () => ({ ready: !!window.ready }))`,
      )
      const enter = (session, token) =>
        page(`
          window.asked.length = 0
          const { app } = await import('/ui/state.mjs')
          app.bankReady = false
          await (await import('/ui/sign-in.mjs')).enter(${JSON.stringify(session)}, '${token}')`)
      const asked = () => page('return window.asked')
      const inApp = () => until('.head h1', /^Übersicht$/)

      // The bank access is still there after a reset.
      await enter({ setup: true, bankStep: false }, 'token')
      assert.deepEqual(await setupStep(), ['→ Passwort, Zwei-Faktor-App', 'Passwort festlegen'])
      await choosePassword(password)
      await until('.setup h2', /^Zwei-Faktor-App verbinden$/)
      assert.equal(await text(next), 'Einrichtung abschließen')
      await typed('.setup [name=code]', '123456')
      await click(next)
      await inApp()
      await until('[role=status]', /^Piepen ist eingerichtet$/)
      assert.deepEqual(await asked(), ['setup-start', 'setup-finish', 'session'])

      // Older installations only miss the app.
      await enter({ twoFactorMissing: true })
      assert.match(await text('.signin'), /^Zwei-Faktor-App einrichten\s+Piepen verlangt jetzt/)
      await typed('.signin [name=code]', '123456')
      await click(next)
      await inApp()
      assert.deepEqual(await asked(), ['totp-setup', 'totp-enable', 'session'])

      // The last step can wait, and after it the banks can wait as well.
      const last = { authenticated: true, twoFactor: true, bankStep: true }
      await enter(last)
      await until('.setup h2', /^Enable Banking einrichten$/)
      await click('.setup [data-act=skipBankAccess]')
      await inApp()
      assert.deepEqual(await asked(), ['check-bank-access', 'skip-bank-access'])
      await page('window.ready = true')
      await enter(last)
      await until('.setup h2', /^Piepen ist eingerichtet$/)
      await click('.setup [data-act=openApp]')
      await inApp()
      assert.equal(await visible('dialog'), false)
      assert.deepEqual(errors, [])
    })

    await bankTest('categories stand below their main category and are found again', async () => {
      await open('transactions')
      await page(
        withBanks +
          `
          bank('Nordbank')
          // Up to date, so nothing is migrated.
          app.data.shopSchema = 10
          app.data.labels = {
            Verein: { parent: 'Freizeit', color: '#e3a51e', symbol: '🎭' },
            // Such as after changes on two devices.
            Garten: { parent: 'Gibt es nicht', color: '', symbol: '' },
            Beet: { parent: 'Garten', color: '', symbol: '' },
            Halle: { parent: 'Verein', color: '', symbol: '' },
          }
          connect()` +
          saves,
      )
      const place = () =>
        page(
          "return [document.querySelector('#findCategory').value, Math.round(document.querySelector('dialog').scrollTop)]",
        )
      const saved = (name) =>
        page('return window.server.state.labels[' + JSON.stringify(name) + '] ?? null')
      try {
        await resize(390, 700)
        await click('[data-act=settings]')
        await walk('prefCategories')
        const all = await families()
        const known = await page(`
          const { app } = await import('/ui/state.mjs')
          const { labelNames, parentOf } = await import('/shared/engine.mjs')
          return labelNames(app.data).map((name) => [name, parentOf(app.data, name)])`)
        const shown = all.flatMap(([main, ...names]) => [
          [main, { Garten: 'Gibt es nicht', Halle: 'Verein' }[main] ?? ''],
          ...names.map((name) => [name.replace('🎭 ', ''), main]),
        ])
        assert.deepEqual(shown.sort(), known.sort(), 'each category once, below its main category')
        // Only a category with a color of its own has a dot.
        assert.deepEqual(
          await page(
            "return [...document.querySelectorAll('.catFamily > div button:has(i)')].map((el) => el.dataset.cat)",
          ),
          ['Verein'],
        )

        await typed('#findCategory', 'VER')
        assert.deepEqual(await families(), [
          ['Freizeit', 'Veranstaltungen', '🎭 Verein'],
          ['Lifestyle', 'Hosting & Server'],
          ['Versicherungen'],
        ])
        await typed('#findCategory', 'freiz')
        assert.deepEqual(await families(), [all.find(([main]) => main === 'Freizeit')])
        await typed('#findCategory', 'xyz')
        assert.deepEqual([await families(), await visible('#noCategories')], [[], true])

        // Back from a category the search is still there.
        await typed('#findCategory', 'ver')
        await click('[data-cat=Verein]')
        assert.equal(await text('dialog h2'), 'Kategorie bearbeiten')
        assert.deepEqual(await walk('back'), ['Kategorien'])
        assert.deepEqual([await place(), (await families()).length], [['ver', 0], 3])

        // Saving leads back to the same place.
        await typed('#findCategory', '')
        await page("document.querySelector('dialog').scrollTop = 700")
        await page("document.querySelector('[data-cat=Sport]').click()")
        await page("document.querySelector('[name=symbol]').value = '⚽'")
        await click(saving)
        await until('dialog .settingsFeedback', /^Kategorie gespeichert · Synchronisiert$/)
        assert.deepEqual(await place(), ['', 700])
        assert.equal(await text('[data-cat=Sport]'), '⚽ Sport')
        assert.equal((await saved('Sport')).symbol, '⚽')

        await click('.catTools button')
        assert.equal(await text('dialog h2'), 'Neue Kategorie')
        await click('[name=labelName]')
        await keys('Testgarten')
        await click(saving)
        await until('[data-cat=Testgarten]', /^Testgarten$/)
        assert.ok(await saved('Testgarten'))

        await click('[data-cat=Verein]')
        assert.deepEqual(await walk('delLabel', 'back', 'delLabel'), [
          'Kategorie löschen?',
          'Kategorie bearbeiten',
          'Kategorie löschen?',
        ])
        await click(saving)
        await until('dialog .settingsFeedback', /^Kategorie gelöscht · Synchronisiert$/)
        assert.equal(await text('dialog h2'), 'Kategorien')
        assert.deepEqual([await text('[data-cat=Verein]'), await saved('Verein')], [null, null])
      } finally {
        await resize()
      }
      assert.deepEqual(errors, [])
    })

    await bankTest('merchants are found again where the list was left', async () => {
      await open('transactions')
      await page(withBanks + "bank('Nordbank'); connect()" + saves)
      const place = () =>
        page(`
          const [query, mine, list] = ['#shopQuery', '#myShops', '.shopList'].map((x) => document.querySelector(x))
          return [query.value, mine.checked, Math.round(list.scrollTop)]`)
      await click('[data-act=settings]')
      await walk('manageShops')
      await page("document.querySelector('.shopList').scrollTop = 500")
      assert.deepEqual(await walk('shopItem-20', 'back'), [
        'Händler bearbeiten',
        'Händler verwalten',
      ])
      assert.deepEqual(await place(), ['', false, 500])

      assert.deepEqual(await walk('newShop'), ['Neuer Händler'])
      await click('[name=shopName]')
      await keys('Testladen')
      await click('[data-for=shopCat]')
      await keys('lebensm\uE007')
      await click(saving)
      await until('dialog .settingsFeedback', /^Händler gespeichert · Synchronisiert$/)
      assert.deepEqual(await place(), ['', false, 500])

      // The filter and the search stay as well.
      await click('#myShops')
      const own = await text('#shopCount')
      await walk('shopItem-0', 'back')
      assert.deepEqual([await place(), await text('#shopCount')], [['', true, 0], own])
      await click('#myShops')
      await typed('#shopQuery', 'testlad')
      assert.deepEqual(await walk('shopItem-0', 'resetShop', 'back', 'resetShop'), [
        'Händler bearbeiten',
        'Händler entfernen?',
        'Händler bearbeiten',
        'Händler entfernen?',
      ])
      await click(saving)
      await until('dialog .settingsFeedback', /^Händlerregel entfernt · Synchronisiert$/)
      assert.deepEqual(await place(), ['testlad', false, 0])
      assert.equal(await text('.shopList'), 'Kein passender Händler.')
      assert.deepEqual(errors, [])
    })

    await bankTest('a merchant takes a picture of the user', async () => {
      await open('transactions')
      await page(
        withBanks +
          `
          bank('Nordbank')
          app.data.rows = ['Spotify', 'Testladen'].map((name) => ({
            account: 'bank0', date: app.today, name, note: '', amount: -1000,
          }))
          app.data.plans = {}
          connect()` +
          saves,
      )
      const badge = 'dialog .ownPicture img'
      const source = (selector) =>
        page("return document.querySelector('" + selector + "')?.getAttribute('src') ?? null")
      const drawing = (content, size = 'width="300" height="200"') =>
        Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" ${size}>${content}</svg>`)
      // Chooses a picture and returns the colors of its icon at the given places.
      const choose = async (bytes, ...places) => {
        const before = await source(badge)
        await chooseFile(bytes, 'choosePicture', 'image/svg+xml')
        for (let i = 0; i < 40 && (await source(badge)) === before; i++) await sleep(50)
        return page(`
          const image = document.querySelector('${badge}')
          await image.decode()
          const canvas = document.createElement('canvas')
          const pen = canvas.getContext('2d')
          pen.drawImage(image, 0, 0)
          const color = ([x, y]) => [...pen.getImageData(x, y, 1, 1).data.subarray(0, 3)].join(' ')
          return [image.naturalWidth + 'x' + image.naturalHeight, ...${JSON.stringify(places)}.map(color)]`)
      }
      const [red, white, dark] = ['255 0 0', '255 255 255', '23 46 48']
      const kept = () =>
        page('const { shops, shopImages } = window.server.state; return { shops, shopImages }')

      await click('[data-act=settings]')
      await walk('manageShops')
      await typed('#shopQuery', 'spotify')
      await walk('shopItem-0')
      const standard = await text('dialog .ownPicture')
      assert.equal(standard, 'Eigenes Bild auswählen')
      await chooseFile(Buffer.from('Test'), 'choosePicture', 'image/png')
      const message = 'dialog .ownPicture [role=alert]'
      await until(
        message,
        /^Dieses Bild lässt sich nicht öffnen\. Nimm eine JPG- oder PNG-Datei\.$/,
      )
      assert.equal(await page("return document.querySelector('" + saving + "').disabled"), false)

      // A logo stays complete: with a margin on white, or up to the edge on its own color.
      const block = '<rect width="300" height="200" fill="red"/>'
      const oval = '<ellipse cx="150" cy="100" rx="150" ry="100" fill="red"/>'
      // In the middle, inside and outside of the margin on the left, and at the top.
      const spots = [
        [48, 48],
        [13, 48],
        [6, 48],
        [48, 3],
      ]
      assert.deepEqual(await choose(drawing(oval), ...spots), ['96x96', red, red, white, white])
      assert.equal(await text(message), '')
      const yellow = '<rect width="300" height="200" fill="#ff0"/>' + oval
      const ground = '255 255 0'
      assert.deepEqual(await choose(drawing(yellow), ...spots), ['96x96', red, red, red, ground])
      // One in white would not show on white.
      const bright = oval.replace('red', '#fff')
      assert.deepEqual(await choose(drawing(bright), ...spots), ['96x96', white, white, dark, dark])
      // An app icon fills the square up to its round corners.
      const round = '<rect width="200" height="200" rx="40" fill="red"/>'
      const square = 'width="200" height="200"'
      assert.deepEqual(await choose(drawing(round, square), ...spots, [0, 0]), [
        '96x96',
        red,
        red,
        red,
        red,
        white,
      ])
      // The middle of a photo fills it as well.
      const photo =
        '<rect width="100" height="200" fill="blue"/><rect x="100" width="200" height="200" fill="red"/>'
      const [, left, right, top] = await choose(drawing(photo), [3, 48], [92, 48], [48, 3])
      assert.match(left, /^\d \d 25\d$/)
      for (const color of [right, top]) assert.match(color, /^25\d \d \d$/)
      // A drawing without a size of its own keeps its shape.
      const [, ...cross] = await choose(
        drawing('<path d="M10 0h4v24h-4zM0 10h24v4H0z" fill="red"/>', 'viewBox="0 0 24 24"'),
        [14, 48],
        [81, 48],
        [48, 14],
        [48, 81],
      )
      assert.deepEqual(cross, [red, red, red, red])

      // The picture alone makes no rule, and it shows wherever the merchant does.
      await choose(drawing(block))
      const own = await source(badge)
      assert.match(own, /^data:image\/png;base64,/)
      assert.equal(await text('dialog .ownPicture'), 'Bild ändern\nBild entfernen')
      await click(saving)
      await until('dialog .settingsFeedback', /^Händler gespeichert · Synchronisiert$/)
      assert.deepEqual(await kept(), { shopImages: { spotify: own } })
      assert.equal(await source('dialog .shopItem img'), own)
      assert.equal(await text('dialog .shopItem small'), 'Streaming')
      await click('dialog [data-act=close]')
      assert.equal(await source('#results .logo img'), own)
      await click('#results [data-act^=edit-]')
      assert.equal(await source('dialog .logo img'), own)
      await click('dialog [data-act=close]')

      // It goes away again on its own.
      await click('[data-act=settings]')
      await walk('manageShops')
      await typed('#shopQuery', 'spotify')
      await walk('shopItem-0')
      await click('dialog [data-act=removePicture]')
      assert.equal(await text('dialog .ownPicture'), standard)
      await click(saving)
      await until('dialog .settingsFeedback', /^Händler gespeichert/)
      assert.deepEqual(await kept(), { shopImages: {} })

      // A new merchant shows its letters until it has a picture. An error of the form stands at
      // the form and leaves the picture in place.
      await walk('newShop')
      await typed('[name=shopName]', 'Spotify')
      assert.equal(await text('dialog .ownPicture .logo'), 'S')
      await choose(drawing(block))
      await click('[data-for=shopCat]')
      await keys('lebensm\uE007')
      await click(saving)
      await until(mainDialog + ' form > [role=alert]', /^Bereits vergeben an Spotify\.$/)
      assert.equal(await text(message), '')
      await typed('[name=shopName]', 'Testladen')
      assert.equal(await source(badge), own)
      await click(saving)
      await until('dialog .settingsFeedback', /^Händler gespeichert/)
      assert.deepEqual(await kept(), {
        shops: { '@testladen': { name: 'Testladen', cat: 'Lebensmittel', aliases: [] } },
        shopImages: { '@testladen': own },
      })
      await typed('#shopQuery', 'testladen')
      await walk('shopItem-0', 'resetShop')
      assert.equal(
        await text('dialog p:not([role=alert])'),
        'Deine Händlerregel und dein Bild für Testladen werden entfernt. Deine Buchungen bleiben erhalten.',
      )
      await click(saving)
      await until('dialog .settingsFeedback', /^Händlerregel entfernt/)
      assert.deepEqual(await kept(), { shops: {}, shopImages: {} })
      assert.deepEqual(errors, [])
    })

    await bankTest('data and backup say what is there and hand out files', async () => {
      await open('overview')
      await page(
        withBanks +
          `
          bank('Nordbank')
          connect()
          Object.assign(window.server.answers, {
            'last-backup': () => ({ at: window.at ?? 0 }),
            backup: () => ({ name: 'test.fmb', content: btoa('Test') }),
          })
          window.files = []
          window.openLink = HTMLAnchorElement.prototype.click
          HTMLAnchorElement.prototype.click = function () {
            window.files.push(this.download)
          }`,
      )
      try {
        await click('[data-act=settings]')
        await walk('dataPrefs')
        await until('dialog .prefValue', /^noch keins$/)
        const lines = [
          'Backup herunterladen / benötigt zum Entschlüsseln den FM_KEY',
          'Buchungen importieren / z. B. aus Finanzguru',
          'Buchungen exportieren / als CSV-Datei',
        ]
        assert.deepEqual(await settingLines(), ['Tägliches Backup → noch keins', ...lines])
        await page('window.at = new Date().setHours(1, 12)')
        await walk('settings', 'dataPrefs')
        await until('dialog .prefValue', /^heute, 01:12$/)

        await click('dialog [data-act=backup]')
        await until('dialog .settingsFeedback', /^Backup heruntergeladen/)
        await click('dialog [data-act=export]')
        assert.deepEqual(await page('return window.files'), ['test.fmb', 'Piepen.csv'])

        // Without a server there are no backups, and the data can be deleted.
        await page("(await import('/ui/state.mjs')).app.managed = false")
        await walk('settings', 'dataPrefs')
        assert.deepEqual(await settingLines(), lines.slice(1))
        assert.match(await text('dialog'), /\nNur in diesem Browser gespeichert\.\n/)
        assert.equal(await text('dialog [data-act=reset]'), 'Lokale Daten löschen')
      } finally {
        await page('HTMLAnchorElement.prototype.click = window.openLink')
      }
      assert.deepEqual(errors, [])
    })

    await bankTest('a window closed while it is saving stays closed', async () => {
      await open('transactions')
      await page(
        withBanks +
          `
          bank('Nordbank')
          connect()
          window.server.answers.save = ({ state }) =>
            new Promise((answer) => {
              window.answer = () => {
                window.server.state = state
                answer({ version: ++window.server.version })
              }
            })`,
      )
      await click('[data-act=settings]')
      await walk('prefCategories')
      await click('[data-cat=Sport]')
      await page("document.querySelector('[name=symbol]').value = '⚽'")
      await click(saving)
      await click('dialog [data-act=close]')
      await page('window.answer()')
      await until('[role=status]', /^Kategorie gespeichert · Synchronisiert$/)
      assert.equal(await visible('dialog'), false)
      assert.equal(await page('return window.server.state.labels.Sport.symbol'), '⚽')
      assert.deepEqual(errors, [])
    })

    await bankTest(
      'bank details separate diagnostics and allow excluding only missing accounts',
      async () => {
        await open('accounts')
        const result = await page(`
        const { app } = await import('/ui/state.mjs')
        const { render } = await import('/ui/render.mjs')
        const error={stage:'transactions',mode:'regular',durationMs:1250,page:2,status:422,code:'PSU_HEADER_INVALID',at:Date.now(),message:'Test'}
        app.links=[{name:'Testbank',id:'bank',until:'2099-12-31',failedCount:1,nextSync:Date.now()+3600000,
          accounts:[app.data.accounts[0],{id:'missing',name:'Zweitkonto',failed:true,retryStages:['transactions'],retryDue:Date.now()+900000,failure:error,diagnostics:[error]}]}]
        render()
        return document.querySelectorAll('[data-act^="excludeBank-"]').length`)
        assert.equal(result, 1)
        await click('.bankSchedule > summary')
        await click('.bankDiagnostics summary')
        assert.match(
          await page("return document.querySelector('.bankDiagnostics ol').innerText"),
          /1,25 s[\s\S]*Buchungen \(Seite 2\)/,
        )
        assert.match(
          await page("return document.querySelector('.bankSchedule').innerText"),
          /Automatischer Neuversuch .*Buchungen/,
        )
        assert.match(
          await page("return document.querySelector('.bankSchedule').innerText"),
          /Zweitkonto[^]*Nächster Abruf · .*\nFreigabe bis .*\s+Freigabe erneuern\s+Verbindung trennen\s+Diagnoseprotokoll[^]*PSU_HEADER_INVALID$/,
          'the log comes last',
        )
        assert.equal(
          await page(
            "return document.querySelector('.bankDiagnostics ol').innerText.includes('PSU_HEADER_INVALID')",
          ),
          true,
        )
        assert.equal(
          await page("return document.querySelector('[data-act=excludeBank-missing]').innerText"),
          'Vom Abruf ausschließen',
        )
      },
    )

    await bankTest(
      'partial accounts show separate dates and no invented zero balance',
      async () => {
        await open('accounts')
        const result = await page(`
        const { app }=await import('/ui/state.mjs')
        const { render }=await import('/ui/render.mjs')
        const a=app.data.accounts[0]
        Object.assign(a,{bank:true,updated:'2026-03-01T10:00:00',balanceAt:null,transactionsAt:'2026-03-01T10:00:00',partial:'balance',balance:0})
        app.links=[{name:'Testbank',id:'partial',until:'2099-12-31',failedCount:1,accounts:[a]}]
        render()
        return document.querySelector('.accountEntry').innerText`)
        assert.match(result, /Teilweise synchronisiert/)
        assert.doesNotMatch(result, /0,00/)
        await click('.bankSchedule > summary')
        assert.match(
          await page("return document.querySelector('.bankAccountStatus').innerText"),
          /Saldo · noch nicht abgerufen.*Buchungen · 01.03./s,
        )
      },
    )

    await bookingTest('messages of the bank show with their setting', async () => {
      await page(
        withBookings +
          `
          booking({ name: 'Testbank', amount: 0, note: 'Pflichtinformation' })
          prepare(app.data)
          render()`,
      )
      const switchNotices = async () => {
        await click('[data-act="settings"]')
        await click('#bankNotices')
        await click('dialog [data-act=close]')
      }
      assert.doesNotMatch(await text('#results'), /Testbank/)
      await switchNotices()
      assert.match(await text('#results'), /Testbank/)
      await switchNotices()
      assert.doesNotMatch(await text('#results'), /Testbank/)
    })

    // What the review page asks, for example "Vorschläge: Testdienst, Testladen".
    const reviewed = () =>
      page(`
        const name = (line) => line.querySelector('span:nth-child(2)').firstChild.textContent
        return [...document.querySelectorAll('main section')].map((section) => {
          const names = [...section.querySelectorAll('.contract')].map(name).sort()
          return (section.querySelector('h2') ?? section).innerText + (names.length ? ': ' + names.join(', ') : '')
        })`)
    const message = '[role=status]'

    await bookingTest('two equal debits are one contract or two', async () => {
      // Due in 5 and in 20 days, so on every day of the month neither of them is late.
      await page(
        withBookings +
          `
          Object.assign(app.data, { rows: [], plans: {}, cycles: {} })
          for (const n of [-4, -3, -2, -1])
            for (const ahead of [5, 20])
              booking({
                name: 'PayPal Europe', note: 'Apple Services', amount: -249,
                date: month(day(app.today, ahead), n),
              })
          prepare(app.data)
          window.before = structuredClone(app.data)`,
      )
      const question = 'main [data-act="compare-0"]'
      const ask = async () => {
        await page(
          withBookings +
            "app.data = structuredClone(window.before); location.hash = 'review'; render()",
        )
        await click(question)
      }
      const contracts = () =>
        page(
          withBookings +
            'return app.active.map((c) => [c.name, c.cat, c.dom, c.rows.length, !!c.manual])',
        )

      await ask()
      const days = await page(withBookings + 'return app.contractPairs[0].map((c) => c.dom)')
      const [first, second] = days
      // Both are settled by one answer, so the lists below do not ask for them again.
      assert.deepEqual(await reviewed(), ['Parallele Abos: Apple Services'])
      assert.equal(
        spaced(await text(question + ' > span:nth-child(2)')),
        ['Apple Services', ...days.map((d) => 'Girokonto · Monatlich am ' + d + '.')].join('\n'),
      )
      assert.equal(await text('dialog h2'), 'Ein Vertrag oder zwei?')
      assert.deepEqual(
        spaced(
          await page(`
            return [...document.querySelectorAll('.seriesCompare > div')].map((card) => [
              card.querySelector('small').innerText, card.querySelectorAll('li').length,
            ])`),
        ),
        days.map((d) => ['Monatlich am ' + d + '.', 4]),
      )

      // One contract keeps the bookings of both and goes on as the chosen one.
      await click('[data-act=joinPair]')
      assert.equal(await text('dialog h2'), 'Ein Vertrag')
      await click('dialog [data-act=back]')
      assert.equal(await text('dialog h2'), 'Ein Vertrag oder zwei?')
      await click('[data-act=joinPair]')
      await click('[data-act=keep-1]')
      await until(message, /^Verträge zusammengeführt/)
      assert.deepEqual(await contracts(), [['Apple Services', 'Digitale Dienste', second, 8, true]])
      assert.deepEqual(await reviewed(), ['Alle Verträge geprüft.'])

      // Two contracts get names and categories of their own.
      await ask()
      await click('[data-act=keepSeparate]')
      assert.equal(await text('dialog h2'), 'Zwei Verträge')
      await page(`
        const [first, second] = document.querySelectorAll('dialog [name^=title]')
        first.value = 'Cloudspeicher Plus'
        second.value = 'Haushaltsbuch'`)
      await click('[data-for=planCat1]')
      await keys('bankgeb\uE007')
      await click(saving)
      await until(message, /^Als zwei Verträge gespeichert/)
      assert.deepEqual(await contracts(), [
        ['Cloudspeicher Plus', 'Digitale Dienste', first, 4, true],
        ['Haushaltsbuch', 'Bankgebühren', second, 4, true],
      ])
      assert.deepEqual(await reviewed(), ['Alle Verträge geprüft.'])
      assert.deepEqual(errors, [])
    })

    await bookingTest('contracts are confirmed or rejected in their list', async () => {
      await page(
        withBookings +
          `
          Object.assign(app.data, { rows: [], plans: {}, cycles: {} })
          const series = (name, amount, months) => {
            for (const n of months) booking({ name, amount, date: month(app.today, n, 1) })
          }
          series('Ollama', -1100, [-4, -3, -1, 0])
          series('Netflix', -1200, [-2, -1, 0])
          series('Spotify', -1300, [-1, 0])
          // Three payments in four months may as well be single purchases.
          series('Testdienst', -1400, [-3, -1, 0])
          app.data.cycles['spotify|-1'] = 1
          prepare(app.data)
          location.hash = 'review'
          render()`,
      )
      assert.deepEqual(await reviewed(), [
        'Vorschläge: Testdienst',
        'Schon eingeplant: Netflix, Ollama',
      ])
      const reasons = () =>
        page(`
          return Object.fromEntries([...document.querySelectorAll('.reviewEntry .contract')].map((line) => [
            line.querySelector('span:nth-child(2)').firstChild.textContent,
            line.querySelector('.reason').innerText,
          ]))`)
      const { Testdienst, Netflix, Ollama } = await reasons()
      assert.match(Testdienst, /unregelmäßig|Bedarf/)
      assert.match(Netflix, /^Regelmäßig am 1\. des Monats/)
      assert.match(Ollama, /^Eine Abbuchung fehlt/)

      // Elsewhere only those that nobody has confirmed carry a mark.
      const marks = () =>
        page(`
          return Object.fromEntries([...document.querySelectorAll('main .contract')].map((line) => [
            line.querySelector('span:nth-child(2)').firstChild.textContent,
            line.querySelector('.unconfirmed')?.innerText ?? '',
          ]).sort())`)
      const mark = 'Nicht bestätigt'
      await open('contracts')
      assert.deepEqual(await marks(), { Netflix: mark, Ollama: mark, Spotify: '' })
      const filter = (value) =>
        page(`
          const filter = document.querySelector('#contractFilter')
          filter.value = '${value}'
          filter.dispatchEvent(new Event('change', { bubbles: true }))`)
      await filter('auto')
      assert.deepEqual(await marks(), { Netflix: mark, Ollama: mark })
      await filter('confirmed')
      assert.deepEqual(await marks(), { Spotify: '' })
      await filter('all')

      // The next entry moves up, so the second click of a double click must not answer that one.
      await open('review')
      await page(`
        const buttons = () => document.querySelectorAll('main [data-act^="confirmListed-"]')
        buttons()[0].click()
        while (buttons().length > 2) await new Promise((done) => setTimeout(done, 5))
        buttons()[0].click()
        await new Promise((done) => setTimeout(done, 600))`)
      await until(message, /^Vertrag bestätigt/)
      assert.deepEqual(await reviewed(), ['Schon eingeplant: Netflix, Ollama'])
      const asked = () => page('return document.activeElement.dataset.act.split("-")[0]')
      assert.equal(await asked(), 'confirmListed')

      // The bookings of a rejected one stay.
      const cycles = () =>
        page(withBookings + 'return [app.data.rows.length, Object.values(app.data.cycles).sort()]')
      assert.deepEqual(await cycles(), [12, [1, 1]])
      await click('main [data-act^="rejectListed-"]')
      await until(message, /^Kein Vertrag · Buchungen bleiben erhalten/)
      assert.deepEqual(await cycles(), [12, [0, 1, 1]])
      assert.equal(await asked(), 'rejectListed')
      await sleep(500)
      await click('main [data-act^="confirmListed-"]')
      await until('main section', /^Alle Verträge geprüft\.$/)
      await open('contracts')
      assert.deepEqual([...new Set(Object.values(await marks()))], [''])
      assert.deepEqual(errors, [])
    })

    await bookingTest('a debit that did not arrive has four answers', async () => {
      await page(
        withBookings +
          `
          Object.assign(app.data, { rows: [], plans: {}, cycles: {}, dismissedDebits: [] })
          for (const n of [-2, -1])
            booking({ name: 'Testdienst', date: month(day(app.today, -12), n), amount: -750 })
          prepare(app.data)
          window.before = structuredClone(app.data)`,
      )
      const ask = async () => {
        await page(
          withBookings +
            "app.data = structuredClone(window.before); location.hash = 'review'; render()",
        )
        await click('main [data-act="missed-0"]')
      }
      const state = () =>
        page(
          withBookings +
            `return {
              rows: app.data.rows.length,
              cycles: Object.values(app.data.cycles),
              end: Object.values(app.data.plans).map((plan) => plan.end),
            }`,
        )
      await ask()
      assert.deepEqual(await reviewed(), ['Abbuchung ausgeblieben?: Testdienst'])
      assert.match(
        spaced(await text('dialog .txSummary')),
        /Testdienst\nErwartet am \d+\. \S+\n-7,50 €$/,
      )

      // It is over. The last booking is the best guess for the end.
      await click('dialog [data-act=finishPlan]')
      assert.equal(await text('dialog h2'), 'Vertrag beendet')
      await click('dialog [data-act=back]')
      assert.equal(await text('dialog h2'), 'Abbuchung ausgeblieben?')
      await click('dialog [data-act=finishPlan]')
      await click(saving)
      await until(message, /^Vertragsende gespeichert/)
      const last = await page('return window.before.rows.map((r) => r.date).sort().at(-1)')
      assert.deepEqual(await state(), { rows: 2, cycles: [1], end: [last] })
      assert.deepEqual(await reviewed(), ['Alle Verträge geprüft.'])

      // It comes later, so only this question goes away.
      await ask()
      await click('dialog [data-act=dismissDue]')
      await until(message, /^Hinweis ausgeblendet/)
      assert.deepEqual(await state(), { rows: 2, cycles: [], end: [] })
      assert.doesNotMatch(String(await reviewed()), /ausgeblieben/)

      await ask()
      await click('dialog [data-act="rejectMissing-0"]')
      await until(message, /^Kein Vertrag · Buchungen bleiben erhalten/)
      assert.deepEqual(await state(), { rows: 2, cycles: [0], end: [] })

      // Something has changed: the window of the contract. Nobody denies a confirmed one.
      await page("Object.assign(window.before.cycles, { 'testdienst|-1': 1 })")
      await ask()
      assert.equal(await visible('dialog [data-act="rejectMissing-0"]'), false)
      await click('dialog [data-act=checkPlan]')
      assert.match(await text('dialog .nameHead strong'), /^Testdienst/)
      assert.equal(await visible('dialog [name=dom]'), true)
      assert.deepEqual(errors, [])
    })

    await bookingTest('the calendar sorts payments by month and can leave one out', async () => {
      // At the end of a month a weekend could move the payment into the next one.
      const due = `
        const soon = day(app.today, 5)
        const first = +soon.slice(8) > 24 ? month(soon, 1, 4) : soon`
      await page(
        withBookings +
          due +
          `
          Object.assign(app.data, { rows: [], plans: {}, cycles: {}, excludedPayments: [] })
          for (const name of ['Testdienst', 'Testarchiv', 'Musikschule Muster'])
            for (const n of [-3, -2, -1])
              booking({ name, amount: -750, date: month(first, n) })
          for (const a of app.data.accounts) a.pending = []
          app.data.accounts.find((a) => a.id === 'main').pending = [
            ['Testladen', -1250],
            ['Bäckerei Muster', -350],
          ].map(([name, amount]) => ({
            pending: true, account: 'main', name, amount, date: app.today, note: '',
          }))
          prepare(app.data)
          location.hash = 'calendar'
          render()`,
      )
      const months = await page(
        withBookings +
          due +
          `
          return [0, 1, 2].map((n) => date(month(first, n), { month: 'long', year: 'numeric' }))`,
      )
      const calendar = () =>
        page(`
          return [...document.querySelectorAll('main section')].map((section) => [
            section.querySelector('h2').innerText,
            ...[...section.querySelectorAll('.paymentItem small')].map((el) => el.innerText),
          ])`)
      const shown = await calendar()
      assert.deepEqual(
        shown.map(([title]) => title),
        months,
      )
      const weekday = /^(Mo|Di|Mi|Do|Fr|Sa|So)\., \d+\. \S+$/
      // Only what the contracts bring stands here. Reservations belong to the bookings.
      for (const [, ...dates] of shown) {
        assert.equal(dates.length, 3)
        for (const text of dates) assert.match(text, weekday)
      }

      const payment = 'main .paymentItem [data-act^="payment-"]'
      await click(payment)
      assert.equal(await text('dialog h2'), 'Erwartete Zahlung')
      assert.match(
        await text('dialog .txBox'),
        /^Konto\s+Girokonto\s+Vertrag\s+Monatlich\s+Zuletzt am \d+\. \S+\s+Diesen Termin einplanen\s+Zählt in „Verfügbar“ und Prognose mit$/,
      )
      assert.equal(await visible(saving), false)
      await click('dialog [name=planned]')
      assert.match(await text('dialog .txToggle small'), /^Zählt nicht mit\./)
      await click(saving)
      await until(message, /^Termin ausgelassen/)
      const [[, left, ...others]] = await calendar()
      assert.match(left, /^Ausgeschlossen · (Mo|Di|Mi|Do|Fr|Sa|So)\., /)
      assert.ok(others.every((text) => weekday.test(text)))

      // The overview names the reservations in one line and the next five debits below it.
      await open('overview')
      const lines = () =>
        page(
          "return [...document.querySelectorAll('main .paymentItem')].map((el) => el.innerText.replace(/\\s+/g, ' '))",
        )
      const [reservations, ...next] = await lines()
      assert.equal(reservations, '2 vorgemerkte Umsätze Noch nicht endgültig gebucht -16,00 €')
      assert.equal(next.length, 5)
      assert.ok(next.every((line) => !/Ausgeschlossen|Vorgemerkt/.test(line)))
      await click('main .paymentItem [data-act="goto-transactions"]')
      assert.match(await text('#results .dayHead'), /^Vorgemerkt$/i)

      await open('calendar')
      await click(payment)
      await click('dialog [name=planned]')
      await click(saving)
      await until(message, /^Termin eingeplant/)
      assert.deepEqual(await calendar(), shown)
      assert.deepEqual(errors, [])
    })

    await bookingTest('budgets name their days and the forecast its mode', async () => {
      const show = (change) => page(withBookings + change + ';prepare(app.data);render()')
      await open('budgets')
      await show("app.data.availableUntil = 'month'; app.data.budgets = {}")
      assert.equal(await visible('.budgetPeriod'), false)
      await show("app.data.budgets = { 'Essen & Trinken': 45000 }")
      assert.match(await text('.budgetPeriod'), /^1\. \S+ – \d+\. \S+\s+noch (1 Tag|\d+ Tage)$/)
      // Without a salary the period reaches only until today.
      await show(
        "app.data.availableUntil = 'salary'; app.data.rows = app.data.rows.filter((r) => r.amount < 0)",
      )
      assert.match(await text('.budgetPeriod'), /^1\. \S+ – \d+\. \S+$/)

      await open('forecast')
      for (const [mode, hint] of [
        ['fixed', /^Nur Verträge und bekannte Termine, ohne tägliche Ausgaben$/],
        ['safe', /^Mit \d+\s% höheren täglichen Ausgaben$/],
        ['real', /^Mit täglichen Ausgaben wie in den letzten \d+ Tagen$/],
      ]) {
        await click('[data-act=mode-' + mode + ']')
        assert.match(await text('.modeHint'), hint)
      }
      assert.deepEqual(errors, [])
    })

    await t.test('evaluations use the whole width of the page', async () => {
      const columns = async (name) => {
        await open(name)
        return page(`
          const box = document.querySelector('.head').getBoundingClientRect()
          const sections = [...document.querySelectorAll('.insights > section')]
          const places = sections.map((el) => {
            const { left, right } = el.getBoundingClientRect()
            return left - box.left > 1 ? 'right' : box.right - right > 1 ? 'left' : 'wide'
          })
          return places.join(' ')`)
      }
      try {
        await resize(1200, 850)
        assert.equal(await columns('statistics'), 'left right wide')
        assert.equal(await columns('year'), 'left right left right')
        assert.equal(await columns('reserve'), 'left right')
        assert.equal(await columns('spending'), 'wide')
        assert.equal(await columns('forecast'), 'wide wide')
        await resize(390, 720)
        assert.equal(await columns('statistics'), 'wide wide wide')
      } finally {
        await resize()
      }
    })

    await bankTest('the window of an account is saved after a change', async () => {
      await open('accounts')
      await page(
        withBanks +
          `
          bank('Nordbank')
          bank('Musterbank')
          const [first, second] = app.data.accounts.filter((a) => a.bank)
          first.pending = [
            { name: 'Testladen', amount: -2375, date: app.today, note: '' },
            { name: 'Testfirma', amount: -4810, date: app.today, note: '' },
          ]
          first.balanceType = 'ITBD'
          Object.assign(second, { balanceAt: iso(-30), partial: 'balance' })
          connect()` +
          saves,
      )
      const line = '[data-act=account-bank0]'
      const facts = () =>
        page(`
          return [...document.querySelectorAll('dialog .txBox div.txRow')].map((row) =>
            row.innerText.replace(/\\s+/g, ' '))`)
      const pending = '2 Umsätze · -71,85 €'
      assert.equal(spaced(await text(line)), 'Konto Nordbank\n2 vorgemerkte Umsätze\n1,00 €')
      await click(line)
      assert.match(await text('dialog .txSummary'), /Konto Nordbank\s+Nordbank · Stand heute, /)
      assert.deepEqual(spaced(await facts()), [
        'Vorgemerkt ' + pending + ' Im Kontostand noch nicht abgezogen',
      ])
      assert.equal(await visible(saving), false)

      // Not every bank says whether its balance contains the reservations.
      for (const [type, amount, expected] of [
        ['ITAV', -2375, pending + ' Im Kontostand schon abgezogen'],
        ['OTHR', -2375, pending],
        ['CLBD', 9810, '2 Umsätze · +50,00 € Im Kontostand noch nicht enthalten'],
      ]) {
        await page(`
          const { app } = await import('/ui/state.mjs')
          const a = app.data.accounts.find((a) => a.id === 'bank0')
          a.balanceType = '${type}'
          a.pending[0].amount = ${amount}
          document.querySelector('dialog').close()`)
        await click(line)
        assert.deepEqual(spaced(await facts()), ['Vorgemerkt ' + expected])
      }

      await click('dialog [data-act=rename]')
      await keys('Haushalt')
      await click(saving)
      await until(message, /^Konto gespeichert/)
      assert.match(await text(line), /^Haushalt\s/)
      // Left empty it is called what the bank calls it.
      await click(line)
      await click('dialog [data-act=rename]')
      await keys('\ue003')
      await page(`
        const kind = document.querySelector('dialog [name=kind]')
        kind.value = 'Sparkonto'
        kind.dispatchEvent(new Event('change', { bubbles: true }))`)
      await click(saving)
      await until('.accountBlock:last-child', /^Sparkonten \(2\)[^]*\nNordbank\s/)

      // Only a fetch that was cut short gives balance and bookings a time of their own.
      await click('[data-act=account-bank1]')
      const [held, bookings] = await facts()
      assert.equal(held, 'Vorgemerkt Keine Umsätze')
      assert.match(
        bookings,
        /^Buchungen Stand heute, \d\d:\d\d$|^Buchungen Stand gestern, \d\d:\d\d$/,
      )
      await click('dialog [data-act=close]')

      // One window sorts all accounts, group by group.
      const order = () =>
        page(
          "return [...document.querySelectorAll('.accountEntry .acct > span:nth-child(2)')].map((el) => el.firstChild.textContent)",
        )
      const before = await order()
      await click('[data-act=sortAccounts]')
      await page(`
        const [first] = document.querySelectorAll('#accountOrder select')
        first.selectedIndex = 1
        first.dispatchEvent(new Event('change', { bubbles: true }))`)
      await click(saving)
      await until(message, /^Reihenfolge gespeichert/)
      assert.deepEqual(await order(), [before[1], before[0], ...before.slice(2)])
      assert.deepEqual(errors, [])
    })

    await bankTest('an account shows its number and copies it without gaps', async () => {
      await open('accounts')
      await page(
        withBanks +
          `
          bank('Nordbank')
          bank('Kartenbank', {
            accounts: [
              { id: 'bank1', name: 'Kartenbank' },
              { id: 'joint', name: 'Testkonto', about: { label: 'Haushalt', iban: '4712' } },
            ],
          })
          app.data.accounts.find((a) => a.id === 'bank0').iban = 'DE00123456780000004711'
          app.data.excludedBankIds = ['joint']
          connect()
          const { about } = app.links[1].accounts[1]
          window.asked = 0
          window.server.answers.describeAccount = () =>
            window.asked++
              ? { about, iban: 'DE00123456780000004712' }
              : { status: 502, error: 'Im Moment nicht.' }
          navigator.clipboard.writeText = async (text) => { window.copied = text }`,
      )
      const number = 'dialog .txNumber'
      const copy = async () => {
        await click(number + ' button')
        await until('dialog .settingsFeedback', /^Kopiert$/)
        return page('return window.copied')
      }
      const close = () => page("document.querySelector('dialog').close()")
      await click('[data-act=account-bank0]')
      assert.equal(await text(number), 'DE00 1234 5678 0000 0047 11')
      assert.equal(await copy(), 'DE00123456780000004711')
      assert.equal(await visible(saving), false, 'copying is no change')
      await close()
      await click('[data-act=account-bank1]')
      assert.equal(await visible(number), false, 'the bank told no number')
      await close()

      // For an excluded account the bank is asked. Without an answer all stays as it was.
      const facts = 'dialog .txFacts'
      await click('.inactiveBanks > summary')
      await click('[data-act=excluded-joint]')
      await page('await new Promise((r) => setTimeout(r, 50))')
      assert.match(await text(facts), /\nIBAN\nEndet auf 4712\n/)
      assert.equal(await visible('.accountNote'), false)
      await close()
      for (let i = 0; i < 2; i++) {
        await click('[data-act=excluded-joint]')
        await until(number, /^DE00 1234 5678 0000 0047 12$/)
        assert.equal(await copy(), 'DE00123456780000004712')
        await close()
      }
      assert.equal(await page('return window.asked'), 2)

      // The longest number there is still fits on the smallest phone.
      try {
        await resize(320, 700)
        await page(`
          const { app } = await import('/ui/state.mjs')
          app.data.accounts.find((a) => a.id === 'bank0').iban = 'MT00' + 'W'.repeat(30)`)
        await click('[data-act=account-bank0]')
        const space = await page(`
          const dialog = document.querySelector('dialog')
          const button = dialog.querySelector('.txNumber button').getBoundingClientRect()
          return [dialog.scrollWidth - dialog.clientWidth, button.width, button.height]`)
        assert.deepEqual(space, [0, 40, 40])
      } finally {
        await resize()
      }
      assert.deepEqual(errors, [])
    })

    await bankTest('a closed account leaves the sums and keeps its bookings', async () => {
      // In the demo no bank is asked, so the switch does not speak of it.
      await open('accounts')
      await click('[data-act=account-card]')
      assert.equal(
        await text('dialog .txToggle'),
        'Konto als geschlossen markieren\nEs zählt dann nicht mehr zum Gesamtsaldo. Die Buchungen bleiben erhalten.',
      )
      await page(
        withBanks +
          `
          const { day, prepare, setContract } = await import('/shared/engine.mjs')
          document.querySelector('dialog').close()
          app.data.accounts = []
          app.data.rows = []
          bank('Nordbank')
          bank('Musterbank', { failedCount: 1, nextSync: Date.now() + hour })
          bank('Kartenbank')
          const message = 'The bank cannot find this account.'
          const failure = { stage: 'balance', status: 404, code: 'ACCOUNT_DOES_NOT_EXIST', message }
          Object.assign(app.links[1].accounts[0], { failed: true, failure })
          const book = (account, days) =>
            app.data.rows.push({ account, date: day(app.today, -days), name: 'Testladen', note: '', amount: -1000 })
          book('bank0', 5); book('bank1', 40); book('bank1', 75)
          setContract(prepare(app.data), undefined, {
            name: 'Vermieter Muster', account: 'bank1', amount: -60000, start: day(app.today, 9), interval: 1,
          })
          connect()
          // What the server says about the connection follows from the saved state.
          const links = JSON.stringify(app.links)
          window.server.answers.save = ({ state }) => {
            const { server } = window
            Object.assign(server, { state, links: JSON.parse(links) })
            if (state.accounts.find((a) => a.id === 'bank1').closed) {
              server.links[1].failedCount = 0
              server.links[1].accounts = [{ id: 'bank1', name: 'Musterbank', failed: false }]
            }
            return { version: ++server.version }
          }`,
      )
      const blocks = async () =>
        spaced(
          await page(
            "return [...document.querySelectorAll('.accountBlock')].map((b) => b.innerText.replace(/\\n+/g, ' | '))",
          ),
        )
      const lastMonth = (days) =>
        page(`
          const { day } = await import('/shared/engine.mjs')
          const { app } = await import('/ui/state.mjs')
          return new Date(day(app.today, -${days})).toLocaleDateString('de-DE', {
            month: 'long', year: 'numeric', timeZone: 'UTC',
          })`)
      const opened = [
        'Tägliche Konten (3) | Konto Nordbank | 1,00 € | Konto Musterbank | 1,00 € | Konto Kartenbank | 1,00 €',
      ]
      const closed = [
        'Tägliche Konten (2) | Konto Nordbank | 1,00 € | Konto Kartenbank | 1,00 €',
        'Geschlossen (1) | Konto Musterbank | 2 Buchungen bis ' + (await lastMonth(40)),
      ]
      assert.deepEqual(await blocks(), opened)
      assert.match(await text('.bankOverview'), /^2 von 3 Konten aktuell/)

      // Where the bank does not know the account, it can be marked right away.
      await click('[data-fold=bank-bank1] > summary')
      await click('.bankAccountStatus [data-act=closeAccount-bank1]')
      await until(message, /^Konto als geschlossen markiert/)
      await until('.bankOverview', /^Alle Konten aktuell/)
      assert.deepEqual(await blocks(), closed)
      assert.equal(spaced(await text('.balanceHeader strong')), '2,00 €')
      assert.equal(await visible('.retryBank'), false)

      // The switch in its window takes it back, and marks it as well.
      const flip = async () => {
        await click('[data-act=account-bank1]')
        assert.equal(await visible(saving), false)
        await click('dialog .txToggle input')
        await click(saving)
      }
      await flip()
      await until(message, /^Konto wieder geöffnet/)
      await until('.bankOverview', /^2 von 3 Konten aktuell/)
      assert.deepEqual(await blocks(), opened)
      await flip()
      await until(message, /^Konto als geschlossen markiert/)
      assert.deepEqual(await blocks(), closed)
      await click('[data-act=account-bank1]')
      assert.match(await text('dialog .txToggle'), /\nPiepen ruft es dann nicht mehr ab und zählt/)
      await click('dialog [data-act=close]')
      assert.equal(
        await page("return window.server.state.accounts.find((a) => a.id === 'bank1').balance"),
        100,
      )
      // Other changes in the window do not touch the mark.
      await click('[data-act=account-bank1]')
      await click('dialog [data-act=rename]')
      await keys('Altes Konto')
      await click(saving)
      await until(message, /^Konto gespeichert/)
      assert.match((await blocks())[1], /^Geschlossen \(1\) \| Altes Konto \| 2 Buchungen/)

      // Sorting offers the open ones and leaves the closed one in its place.
      await click('[data-act=sortAccounts]')
      assert.equal(await page("return document.querySelectorAll('.orderRow').length"), 2)
      await page(`
        const [first] = document.querySelectorAll('#accountOrder select')
        first.selectedIndex = 1
        first.dispatchEvent(new Event('change', { bubbles: true }))`)
      await click(saving)
      await until(message, /^Reihenfolge gespeichert/)
      assert.deepEqual(
        await page('return window.server.state.accounts.map((a) => [a.id, !!a.closed])'),
        [
          ['bank2', false],
          ['bank0', false],
          ['bank1', true],
        ],
      )

      // Its bookings are still there. Everything about money of today leaves it out.
      const offered = (id) =>
        page("return [...document.querySelector('#" + id + "').options].map((o) => o.text)")
      await open('overview')
      assert.doesNotMatch(await text('main'), /Altes Konto/)
      await open('transactions')
      assert.deepEqual((await offered('accountFilter')).slice(3), [
        'Konto Kartenbank',
        'Konto Nordbank',
        'Altes Konto (geschlossen)',
      ])
      await page(`
        const filter = document.querySelector('#accountFilter')
        filter.value = 'bank1'
        filter.dispatchEvent(new Event('change', { bubbles: true }))`)
      await until('#results', /Testladen[^]*Testladen/)
      await open('forecast')
      assert.deepEqual(await offered('scope'), [
        'Alle Konten',
        'Konto Kartenbank',
        'Konto Nordbank',
      ])
      // A contract that was planned for it keeps it. A new one cannot take it.
      await open('contracts')
      await click('[data-act=newPlan]')
      assert.deepEqual(await offered('account'), ['Konto Kartenbank', 'Konto Nordbank'])
      // Not even with a partner that was last paid from it.
      await page(`
        const { app } = await import('/ui/state.mjs')
        const { day } = await import('/shared/engine.mjs')
        const old = { account: 'bank1', date: day(app.today, -41), name: 'Musikschule Muster', amount: -4500 }
        app.data.rows.push({ ...old, note: '' })`)
      await click('dialog [name=partner]')
      await keys('musiksch')
      await click('.knownPartners button')
      assert.deepEqual(
        await page(
          "return ['partner', 'account'].map((n) => document.querySelector('dialog [name=' + n + ']').value)",
        ),
        ['Musikschule Muster', 'bank2'],
      )
      await click('dialog [data-act=close]')
      await click('main [data-act^=plan-]')
      assert.deepEqual(await offered('account'), [
        'Konto Kartenbank',
        'Konto Nordbank',
        'Altes Konto (geschlossen)',
      ])
      assert.equal(await page("return document.querySelector('#account').value"), 'bank1')
      assert.deepEqual(errors, [])
    })

    await bankTest('older bookings come from a file and go away again', async () => {
      await open('overview')
      await click('[data-act=settings]')
      await click('[data-act=dataPrefs]')
      assert.equal(await visible('dialog [data-act=importPage]'), false, 'not into the demo')
      await click('dialog [data-act=close]')

      // The banks know the last two months. An account of the third one was excluded.
      const [giro, card, old, away] = ['4711', '', '4700', '4712'].map(
        (end) => 'DE0012345678000000' + (end || 'card'),
      )
      const today = await page("return (await import('/ui/state.mjs')).app.today")
      const known = [5, 20, 41, 60].flatMap((n) => [
        { account: giro, date: day(today, -n), amount: -1000 - n, name: 'Testladen' },
        {
          account: card,
          title: 'Visa',
          date: day(today, -n),
          amount: -2000 - n,
          name: 'Testladen',
        },
      ])
      await page(
        withBanks +
          `
          app.data.accounts = []
          app.data.rows = []
          bank('Nordbank')
          bank('Kartenbank')
          bank('Musterbank')
          app.data.accounts[0].own = '${createHash('sha256').update(giro).digest('hex')}'
          app.data.accounts.pop()
          app.data.excludedBankIds = ['bank2']
          app.links[2].accounts[0].about = { iban: '4712' }
          for (const [i, { account, date, amount, name }] of ${JSON.stringify(known)}.entries())
            app.data.rows.push({ account: account === '${giro}' ? 'bank0' : 'bank1', date, amount, name, note: '', bankId: 'b' + i })
          app.data.imports = undefined
          connect()
          window.before = JSON.stringify([app.data.rows.length, app.data.accounts.length])
          window.server.answers.save = ({ state }) => {
            Object.assign(window.server, { state })
            return { version: ++window.server.version, mlStats: state.mlStats }
          }`,
      )

      // The file goes back for years, at first with a single account.
      const year = +today.slice(0, 4)
      const [begin, complete] = [year - 5 + '-05-05', year - 3 + '-01-01']
      const shop = { name: 'Testladen', main: 'Lifestyle', sub: 'Shopping' }
      const file = [
        ...known,
        ...[begin, year - 5 + '-08-08', year - 4 + '-05-05'].map((date) => ({
          account: giro,
          date,
          amount: -100,
          ...shop,
        })),
        ...[11, 23, 35].map((n) => ({
          account: giro,
          date: month(today, -n),
          amount: -24000,
          name: 'Testversicherung',
          main: 'Versicherungen',
          sub: 'Hausrat',
          contract: 'c1',
        })),
        ...[1, 2, 3].map((n) => ({
          account: old,
          date: year - 2 + '-11-0' + n,
          amount: -100 * n,
          ...shop,
        })),
        ...[1, 2].map((n) => ({
          account: away,
          title: 'Tagesgeld',
          date: year - 2 + '-12-0' + n,
          amount: 50,
          ...shop,
        })),
        {
          account: giro,
          date: year - 2 + '-07-07',
          amount: -4200,
          name: 'Alex Beispiel',
          main: 'Sonstiges',
          sub: 'Sonstige Ausgaben',
        },
        {
          account: giro,
          date: year - 2 + '-07-08',
          amount: -4200,
          name: 'Testladen',
          currency: 'CHF',
        },
      ]
      const days = distance(day(today, -60), complete)
      for (let i = 0; i < days; i++)
        file.push({
          account: i % 2 ? card : giro,
          title: i % 2 ? 'Visa' : 'Girokonto',
          date: day(complete, i),
          amount: -500 - ((i * 37) % 101),
          ...shop,
        })
      await inImport()
      await chooseFile(Buffer.from('Datum;Betrag'))
      assert.equal(
        await text('dialog .steps'),
        'Tippe in Finanzguru oben rechts auf dein Profil.\nWähle „Buchungen exportieren“.\nLade die Datei hier hoch.',
      )
      const alert = 'dialog .importFile [role=alert]'
      await until(alert, /^Das ist keine Excel-Datei\.$/)
      await chooseFile(excelFile([['Buchungstag', 'Referenzkonto', 'Betrag']]))
      await until(
        alert,
        /^Das ist kein Export aus Finanzguru\. Es fehlt die Spalte „Begünstigter\/Auftraggeber“\.$/,
      )
      assert.equal(await text('dialog [data-act=import]'), 'Excel-Datei auswählen')

      const bytes = finanzguruFile(file)
      await chooseFile(bytes)
      const header = 'dialog .importHead'
      await until(header, /dazu/)
      const first = day(today, -60)
      const added = (from, ...accounts) =>
        file.filter(
          (r) => accounts.includes(r.account) && r.date >= from && r.date < first && !r.currency,
        ).length
      const count = (n) => n.toLocaleString('de-DE')
      const longMonth = (date) =>
        new Date(date).toLocaleDateString('de-DE', {
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        })
      // Every switch on screen with its text.
      const lines = () =>
        page(`
          return [...document.querySelectorAll('dialog .txToggle')]
            .filter((line) => line.checkVisibility())
            .map((line) => line.innerText.replaceAll('\\n', ': ') + (line.querySelector('input').checked ? '' : ' (aus)'))`)
      const since = (from) =>
        page(`
          const start = document.querySelector('dialog #from')
          start.value = '${from}'
          start.dispatchEvent(new Event('change', { bubbles: true }))
          return start.closest('label').querySelector('small').textContent`)
      const until1 = await page(`
        const { nearDate } = await import('/ui/dom.mjs')
        return ${JSON.stringify([giro, card].map((a) => file.filter((r) => r.account === a && r.date < first).at(-1).date))}.map(nearDate)`)
      const giroLine = (from) =>
        'Konto Nordbank: ' + count(added(from, giro)) + ' Buchungen bis ' + until1[0]
      const cardLine = (from) =>
        'Konto Kartenbank: ' + count(added(from, card)) + ' Buchungen bis ' + until1[1]
      const missing = [
        'Tagesgeld …4712: 2 Buchungen bis Dezember ' +
          (year - 2) +
          ' · vom Abruf ausgeschlossen (aus)',
        'Girokonto …4700: 3 Buchungen bis November ' + (year - 2),
      ]
      assert.deepEqual(await lines(), [giroLine(complete), cardLine(complete), ...missing])
      const total = added(complete, giro, card, old)
      assert.equal(
        await text(header),
        count(total) + ' Buchungen kommen dazu\n8 weitere sind schon in Piepen',
      )
      assert.match(await text('dialog'), /\n1 Buchung in anderer Währung bleibt weg\./)
      assert.deepEqual(
        await page(
          "return [...document.querySelectorAll('dialog #from option')].map((o) => o.text)",
        ),
        [begin, ...[4, 3, 2, 1, 0].map((n) => year - n + '-01-01').filter((d) => d < first)].map(
          longMonth,
        ),
      )
      assert.equal(await page("return document.querySelector('dialog #from').value"), complete)

      // An earlier start says what it brings, a later one leaves accounts out.
      const only = ' ist nur ein Konto in der Datei'
      assert.equal(await since(begin), 'Vor ' + longMonth(complete) + only)
      assert.equal((await lines())[0], giroLine(begin))
      const lastYear = year - 1 + '-01-01'
      assert.equal(await since(lastYear), '')
      assert.deepEqual(await lines(), [giroLine(lastYear), cardLine(lastYear)])
      assert.doesNotMatch(await text('dialog'), /Fehlende Konten/)
      assert.equal(await since(complete), 'Davor' + only)
      await resize(320, 800)
      assert.equal(
        await page(
          "const d = document.querySelector('dialog'); return d.scrollWidth - d.clientWidth",
        ),
        0,
      )
      await resize()
      // Without an account there is nothing to do.
      const flip = async () => {
        for (const i of [0, 1, 3]) await click('dialog #take' + i)
      }
      await flip()
      assert.match(await text(header), /^0 Buchungen kommen dazu/)
      assert.equal(await page("return document.querySelector('" + saving + "').disabled"), true)
      await flip()

      // Without an answer from the server nothing counts as imported.
      const kept = () =>
        page(`
          const { app } = await import('/ui/state.mjs')
          return [app.data.rows.length, app.data.accounts.length, app.data.imports ?? null]`)
      const importLines = () =>
        page(`
          return [...document.querySelectorAll('dialog .prefRow')].map((el) => el.innerText)`)
      await page(`
        const { answers } = window.server
        window.save = answers.save
        answers.save = () => ({ status: 500, error: 'Fehler' })`)
      await click(saving)
      const feedback = 'dialog .settingsFeedback'
      await until(feedback, /^Speichern nicht bestätigt/)
      assert.equal(await visible('dialog .steps'), true)
      assert.deepEqual([await importLines(), await kept()], [[], [8, 2, null]])
      await page('window.server.answers.save = window.save')

      await chooseFile(bytes)
      await until(header, /dazu/)
      await click(saving)
      await until(header, /importiert/)
      const contract = 'dialog [data-act=goto-contracts]'
      const review = 'dialog [data-act=reviewModel]'
      assert.deepEqual(await Promise.all([header, contract, review].map(text)), [
        count(total) +
          ' Buchungen importiert\n' +
          longMonth(complete) +
          ' bis ' +
          longMonth(day(first, -1)),
        '1 Vertrag neu erkannt\nTestversicherung',
        // The eight of the banks were open before.
        '9 Buchungen prüfen\nIhre Kategorie ist noch offen',
      ])
      assert.equal(await page('return window.server.packed'), true)
      assert.deepEqual(await kept(), [8 + total, 3, [{ id: '1', date: today }]])
      await click(contract)
      assert.match(await text('main'), /Testversicherung/)
      await open('accounts')
      assert.match(
        spaced(await text('.accountList')),
        new RegExp(
          'Geschlossen \\(1\\)\\s+Girokonto …4700\\s+3 Buchungen bis November ' + (year - 2),
        ),
      )
      assert.equal(spaced(await text('.balanceHeader strong')), '2,00 €')

      // What was left out can follow, and then the file has nothing more to give.
      await inImport()
      const imported = (n) =>
        page(`
          const { longDate } = await import('/ui/transactions.mjs')
          return '${n} Buchungen\\nAm ' + longDate('${today}') + '\\nRückgängig machen'`)
      assert.deepEqual(await importLines(), [await imported(count(total))])
      await chooseFile(bytes)
      await until(header, /^0 Buchungen kommen dazu/)
      await since(begin)
      assert.match(await text(header), /^3 Buchungen kommen dazu/)
      await click('dialog #take1')
      await click(saving)
      await until(header, /^5 Buchungen importiert/)
      assert.equal(await text(contract), null)
      await click(review)
      assert.match(await text('#results'), /Alex Beispiel/)
      await inImport()
      const both = [await imported(count(total)), await imported(5)]
      assert.deepEqual(await importLines(), both)
      await chooseFile(bytes)
      await until(header, /^Die Datei enthält nichts Neues/)
      assert.equal(
        await text(header),
        'Die Datei enthält nichts Neues\n' + count(total + 13) + ' Buchungen sind schon in Piepen',
      )
      assert.equal(await visible(saving), false)
      assert.equal(await text('dialog [data-act=importPage]'), 'Andere Datei wählen')
      await click('dialog [data-act=importPage]')

      // Each import goes away on its own, and with the last one all is as before.
      await click('dialog [data-act=undoImport-1]')
      assert.equal(
        await text('dialog p:not([role=alert])'),
        'Damit werden ' +
          count(total) +
          ' Buchungen und 1 Konto entfernt, auch was du daran geändert hast.',
      )
      await click(saving)
      await until(feedback, /^Import rückgängig gemacht/)
      assert.deepEqual(
        [await importLines(), await kept()],
        [both.slice(1), [13, 3, [{ id: '2', date: today }]]],
      )
      // One whose bookings have all come from the bank by now is not offered.
      const offers = await page(`
        const { app } = await import('/ui/state.mjs')
        const { importPage } = await import('/ui/import-dialog.mjs')
        const { imports } = app.data
        app.data.imports = [...imports, { id: '3', date: app.today }]
        importPage()
        app.data.imports = imports
        return [...document.querySelectorAll('dialog [data-act^=undoImport]')].map((el) => el.dataset.act)`)
      assert.deepEqual(offers, ['undoImport-2'])
      await click('dialog [data-act=undoImport-2]')
      await click(saving)
      await until('dialog .steps', /Lade die Datei hier hoch/)
      assert.deepEqual([await importLines(), await kept()], [[], [8, 2, null]])
      assert.equal(
        await page('return window.server.packed'),
        false,
        'a few bookings are not worth it',
      )
      assert.deepEqual(errors, [])
    })

    await bankTest('without a bank every page says how to begin', async () => {
      await open('overview')
      await page(
        withBanks +
          `
          app.data = { accounts: [], rows: [], tags: {}, cycles: {}, plans: {}, balance: 0 }
          connect()`,
      )
      for (const name of everyPage.filter((id) => id !== 'accounts')) {
        await open(name)
        assert.match(
          await text('main > :last-child'),
          /^Verbinde deine erste Bank\s+Danach findest du hier .+\.\s+Bank verbinden$/,
          name,
        )
        assert.equal(
          await page("return document.querySelectorAll('main .primary').length"),
          1,
          name,
        )
      }
      await click('main .primary')
      assert.equal(await text('dialog h2'), 'Bank verbinden')

      // The first fetch takes a moment. Until then there is a bank without accounts.
      await page(
        withBanks +
          `
          document.querySelector('dialog').close()
          app.data = { accounts: [], rows: [], tags: {}, cycles: {}, plans: {}, balance: 0 }
          bank('Nordbank')
          app.data.accounts = []
          location.hash = 'overview'
          render()`,
      )
      assert.doesNotMatch(await text('main'), /erste Bank/)
      assert.deepEqual(errors, [])
    })

    // The browser draws an open list with the colors of its options. If one of them has no background,
    // some browsers put it on white, whatever the theme.
    await bookingTest('the open list of a choice is readable in both themes', async () => {
      const lists = () =>
        page(`
          const { dataset } = document.documentElement
          const { theme } = dataset
          const brightness = (color) => {
            const [r, g, b] = color.match(/[\\d.]+/g).map((part) => (part / 255) ** 2.2)
            return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05
          }
          const contrast = ({ color, backgroundColor }) => {
            if (backgroundColor.startsWith('rgba')) return 0
            const [low, high] = [color, backgroundColor].map(brightness).sort((a, b) => a - b)
            return high / low
          }
          const values = ['light', 'dark'].flatMap((mode) => {
            dataset.theme = mode
            return [...document.querySelectorAll('dialog option')].map((el) => contrast(getComputedStyle(el)))
          })
          dataset.theme = theme
          return [values.length, Math.min(...values)]`)
      const settings = "const { settings } = await import('/ui/settings.mjs'); settings()"
      for (const window of ['openRent()', settings]) {
        await page(withContracts + window)
        const [count, contrast] = await lists()
        assert.ok(count >= 10, window + ' has ' + count + ' options')
        assert.ok(contrast >= 4.5, window + ' has a contrast of ' + contrast)
      }
    })
    // Firefox cuts the letters below the line when the text fills a choice exactly.
    await bookingTest('the letters of a choice have room below the line', async () => {
      const tight = () =>
        page(`
          const probe = document.createElement('span')
          probe.textContent = 'gjpq'
          document.body.append(probe)
          const list = [...document.querySelectorAll('select')].filter((el) => el.checkVisibility())
          const result = list.map((el) => {
            const style = getComputedStyle(el)
            const sizes = [style.paddingTop, style.paddingBottom, style.borderTopWidth, style.borderBottomWidth]
            const room = el.offsetHeight - sizes.reduce((sum, size) => sum + parseFloat(size), 0)
            const { fontSize, fontFamily, fontWeight } = style
            Object.assign(probe.style, { fontSize, fontFamily, fontWeight, lineHeight: 'normal' })
            probe.style.display = 'inline-block'
            return [el.id || el.name, Math.round((room - probe.getBoundingClientRect().height) * 10) / 10]
          })
          probe.remove()
          return [result.length, result.filter(([, spare]) => spare < 1)]`)
      const settings = "const { settings } = await import('/ui/settings.mjs'); settings()"
      for (const [name, window] of [
        ['transactions'],
        ['contracts'],
        ['forecast'],
        ['contracts', 'openRent()'],
        ['overview', settings],
      ]) {
        await open(name)
        if (window) await page(withContracts + window)
        const [count, list] = await tight()
        assert.ok(count > 0, name + ' has no choice')
        assert.deepEqual(list, [], name)
      }
    })
    await t.test('markup in bank and user text is shown as text everywhere', async () => {
      await open('overview')
      // Bank names, purposes, notes, account and category names are all foreign text.
      await page(`
        const evil = '"><img src=x onerror="window.injected=(window.injected||0)+1"><svg onload="window.injected=1">'
        const { app } = await import('/ui/state.mjs')
        const { render } = await import('/ui/render.mjs')
        const { merchant } = await import('/shared/engine.mjs')
        const note = 'remittanceinformation:Zweck ' + evil
        const foreign = { account: 'evil', name: evil, note, iban: evil, amount: -999 }
        app.data.accounts.push({
          id: 'evil',
          name: evil,
          kind: 'Girokonto',
          balance: 100,
          pending: [{ ...foreign, mcc: evil, date: app.today, pending: true }],
        })
        app.data.labels[evil] = { symbol: evil.slice(0, 8), parent: '' }
        app.data.tags[merchant(foreign)] = evil
        for (const n of [0, 1, 2, 3])
          app.data.rows.push({
            ...foreign,
            // A long purpose is cut in two.
            note: (note + ' ').repeat(n ? 1 : 3),
            date: new Date(Date.parse(app.today) - n * 30 * 864e5).toISOString().slice(0, 10),
            memo: '</textarea>' + evil,
            cat: evil,
          })
        app.data.rows.push({ account: 'main', date: app.today, name: 'Bankbuchung', amount: 999 })
        app.bankReady = true
        app.links = [{
          id: 'evil', name: evil, until: '2099-12-31', consent: 'ending', failedCount: 1,
          accounts: [
            { id: 'evil', name: evil, failed: true, failure: { stage: 'balance', message: evil } },
            {
              id: 'away', name: evil, diagnostics: [{ at: Date.now(), status: 500, message: evil }],
              about: { type: evil, label: evil, product: evil + '2', holder: evil, number: evil },
            },
          ],
        }]
        app.data.excludedBankIds = ['away']
        render()
        app.data.plans[app.active.find((c) => c.name === evil).id] = { title: 'Eigener "><img src=x onerror="window.injected=2">' }
        render()`)
      const clean = () =>
        page(
          'return !window.injected && !document.querySelector(\'img[src="x"], svg[onload], [onerror]\')',
        )
      for (const name of everyPage) {
        await open(encodeURI(name))
        assert.equal(await clean(), true, name)
      }
      await page(
        "(await import('/ui/state.mjs')).app.progress = { total: 1, done: 0, added: 0, active: ['evil'] }",
      )
      for (const name of ['overview', 'accounts']) {
        await open(name)
        assert.match(await text('.syncLabel'), /<img.* wird abgerufen …$/)
        assert.equal(await clean(), true, 'progress on ' + name)
      }
      await page("(await import('/ui/state.mjs')).app.progress = null")
      await click('.bankRow > [data-act=renew-evil]')
      assert.match(await text('dialog'), /Lesezugriff für "><img/)
      assert.equal(await clean(), true, 'consent dialog')
      await page('document.querySelector("dialog").close()')
      await click('.inactiveBanks > summary')
      await click('[data-act=excluded-away]')
      // The bank, its description, the product, the number, the holder and the last failure.
      assert.equal((await text('dialog .txFacts')).split('"><i').length - 1, 6)
      assert.equal(await clean(), true, 'excluded account')
      await page('document.querySelector("dialog").close()')
      await open('transactions')
      assert.match(await page('return document.querySelector(".pair").textContent'), /<img/)
      // Both sides, the number and the purpose. The first one adds the symbol and the name of
      // its category, the second one repeats the purpose.
      for (const [kind, count] of [
        ['hold', 6],
        ['edit', 5],
      ]) {
        await page('document.querySelector("dialog").close()')
        const booking = await page(
          'return [...document.querySelectorAll("#results [data-act^=' +
            kind +
            '-]")].find((b) => b.innerText.includes("<img"))?.dataset.act',
        )
        await click('#results [data-act="' + booking + '"]')
        const facts = await text('dialog .txFacts')
        assert.equal(facts.split('"><i').length - 1, count, facts)
        assert.equal(await clean(), true, kind + ' dialog')
      }
      assert.match(await text('.txContractBox > summary'), /Eigener "><img/)
      await click('[data-act=wholePurpose]')
      assert.match(await text('dialog .txFacts'), /<img[^]*<img[^]*<img[^]*weniger$/)
      assert.equal(await clean(), true, 'whole purpose')
      assert.match(await page('return document.querySelector(".txOthers").textContent'), /<img/)
      await click('.txCategory .catPick button')
      assert.equal(await clean(), true, 'category picker')
      await page('for (const d of document.querySelectorAll("dialog")) d.close()')
      await page('document.querySelector(".pairArrow + .pairSide").click()')
      assert.match(await page('return document.querySelector(".txPair").textContent'), /<img/)
      assert.equal(await clean(), true, 'other side of a transfer')
      await page('document.querySelector("dialog").close()')
      await open('contracts')
      const contract = await page(
        'return [...document.querySelectorAll("main [data-act^=plan-]")]' +
          '.find((b) => b.innerText.includes("<img"))?.dataset.act',
      )
      assert.ok(contract, 'the injected contract is listed')
      await click('main [data-act="' + contract + '"]')
      assert.equal(
        await page('return document.querySelector(' + JSON.stringify(mainDialog) + ').open'),
        true,
      )
      assert.equal(await clean(), true, 'contract dialog')
      assert.match(await text('dialog'), /Empfänger\n"><img/)
      await page(`
        const { app } = await import('/ui/state.mjs')
        const { planForm } = await import('/ui/contract-dialog.mjs')
        const q = (selector) => document.querySelector(selector)
        q('dialog [data-act=rename]').click()
        planForm(app.active.find((c) => c.name === 'Netflix'))
        q('.contractBookings').open = true
        q('[data-act=addBooking]').click()
        q('#contractSearch').value = 'img'
        q('#contractSearch').dispatchEvent(new Event('input'))`)
      assert.match(await text('.contractAdd'), /"><img.* · Vertrag Eigener "><img/)
      assert.equal(await clean(), true, 'bookings of another contract')
      await page(`
        const { app } = await import('/ui/state.mjs')
        const { newContract } = await import('/ui/contract-dialog.mjs')
        const name = 'Laden ' + app.data.accounts.at(-1).name
        app.data.rows.push({ account: 'evil', date: app.today, name, note: '', amount: -500 })
        newContract()
        const { partner } = document.querySelector('dialog form').elements
        partner.value = 'laden'
        partner.dispatchEvent(new Event('input', { bubbles: true }))`)
      assert.match(await text('.knownPartners'), /^Laden "><img[^]* · "><img/)
      assert.equal(await clean(), true, 'offered partners')
      await click('[data-partner]')
      assert.match(await text('.nameHead strong'), /^Laden "><img/)
      assert.equal(await clean(), true, 'new contract')
      const evil = '"><img src=x onerror="window.injected=1">'
      const today = await page(`
        const { app } = await import('/ui/state.mjs')
        app.demo = false
        document.querySelector('dialog').close()
        return app.today`)
      await inImport()
      await chooseFile(
        finanzguruFile(
          [1, 2, 3].map((n) => ({
            account: evil,
            title: evil,
            date: month(today, -n),
            amount: -1500,
            name: evil,
            note: evil,
            main: evil,
            sub: evil,
            contract: evil,
            tags: evil,
          })),
        ),
      )
      await until('dialog .importHead', /^3 Buchungen kommen dazu/)
      assert.match(await text('dialog .txToggle'), /^"><img/)
      assert.equal(await clean(), true, 'accounts of a file')
      await click(saving)
      await until('dialog [data-act=goto-contracts]', /^1 Vertrag neu erkannt\n"><img/)
      assert.equal(await clean(), true, 'contracts of a file')
      assert.deepEqual(errors, [])
    })
  },
)
