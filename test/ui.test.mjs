// Real clicks in headless Firefox through WebDriver BiDi. Pages, dialogs and the
// category picker broke in Firefox before while every unit test still passed.
// Skipped when no Firefox is installed, unless PIEPEN_UI_TESTS=required.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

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
  let timer
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error('Timed out: ' + label)), ms)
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

// Headless Firefox on Windows sometimes never answers the first command, so a
// stuck start is retried with a fresh process and profile.
class BrowserUnavailable extends Error {}
const prefs = [
  'browser.shell.checkDefaultBrowser", false',
  'datareporting.policy.dataSubmissionEnabled", false',
  'toolkit.telemetry.reportingpolicy.firstRun", false',
  'app.update.disabledForTesting", true',
]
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
        'about:blank',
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
    const [, address] = await output(fox, /WebDriver BiDi listening on (ws:\/\/\S+)\s/)
    const socket = new WebSocket(address + '/session')
    await within(once(socket, 'open'), 'WebSocket')
    t.after(() => socket.close())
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
    try {
      await send('session.new', { capabilities: {} }, 8000)
      return { send, errors }
    } catch (error) {
      socket.close()
      stop(fox)
      if (attempt === 3) throw new BrowserUnavailable(error.message)
      await sleep(3000)
    }
  }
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
  await send('browsingContext.setViewport', { context, viewport: { width: 1000, height: 900 } })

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
    const box = await page(
      'const el = document.querySelector(' +
        JSON.stringify(selector) +
        ');' +
        'if (!el) return null; el.scrollIntoView({ block: "nearest" });' +
        'await new Promise((r) => setTimeout(r, 200)); const b = el.getBoundingClientRect();' +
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
  const open = async (hash) => {
    await send('browsingContext.navigate', {
      context,
      url: 'http://localhost:' + port + '/#' + hash,
      wait: 'complete',
    })
    await page(
      'for (let i = 0; i < 100 && !document.querySelector("main")?.children.length; i++)' +
        ' await new Promise((r) => setTimeout(r, 50))',
    )
  }
  return { page, click, pointer, keys, open, errors }
}

test(
  'Firefox: pages, dialogs and the category picker work with real clicks',
  { skip: !firefox && !required && 'Firefox not installed', timeout: 90000 },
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
    const { page, click, pointer, keys, open, errors } = session
    const mainDialog = 'dialog:not(.catPicker)'
    await open('overview')
    const everyPage = await page('return Object.keys((await import("/ui/render.mjs")).pages)')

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
      // The assignment sits behind "Ändern" in the contract section.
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

    await t.test('the contract dialog removes and adds bookings on save', async () => {
      await open('contracts')
      const result = await page(`
        const { app } = await import('/ui/state.mjs')
        const { planForm } = await import('/ui/contracts.mjs')
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
        const q = (s) => document.querySelector(s)
        const contract = () => [...app.active, ...app.suggestions].find((c) => c.name === 'Spotify Premium')
        const id = contract().id
        const rows = contract().rows.length
        planForm(contract())
        document.querySelectorAll('[data-pay^="drop-"]')[1].click()
        q('#contractSearch').value = 'REWE 54,62'
        q('#contractSearch').dispatchEvent(new Event('input'))
        q('.contractCandidates [data-pay^="take-"]').click()
        const count = q('.contractCount').textContent
        q('dialog form').requestSubmit()
        await sleep(300)
        const rewe = app.data.rows.find((r) => r.name === 'REWE' && r.amount === -5462)
        planForm(contract())
        while (q('[data-pay^="drop-"]')) q('[data-pay^="drop-"]').click()
        q('dialog form').requestSubmit()
        await sleep(100)
        const error = q('dialog [role=alert]').textContent
        q('dialog').close()
        return {
          rows,
          count,
          after: contract().rows.length,
          rewe: rewe.contractId === id,
          removed: app.data.rows.filter((r) => r.contractId === 'none').length,
          error,
        }`)
      assert.deepEqual(result, {
        rows: 5,
        count: '5',
        after: 5,
        rewe: true,
        removed: 1,
        error: 'Ein Vertrag braucht mindestens eine Buchung. Mit „Kein Vertrag“ lehnst du ihn ab.',
      })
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

    await t.test('a booking opened from a contract leads back to it', async () => {
      await open('contracts')
      const result = await page(`
        const { app } = await import('/ui/state.mjs')
        const { planForm } = await import('/ui/contracts.mjs')
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
        const q = (s) => document.querySelector(s)
        const title = () => q('dialog h2').textContent
        planForm([...app.active, ...app.suggestions].find((c) => c.name === 'Spotify Premium'))
        document.querySelectorAll('[data-pay^="drop-"]')[1].click()
        q('[data-pay^="open-"]').click()
        const booking = title()
        const back = q('[data-act="bookingBack"]').textContent
        q('[data-act="bookingBack"]').click()
        const returned = title()
        const kept = document.querySelectorAll('.contractPayment[data-state="removed"]').length
        q('[data-pay^="open-"]').click()
        q('dialog form').requestSubmit()
        await sleep(300)
        const saved = { open: q('dialog').open, title: title() }
        q('dialog').close()
        return { booking, back, returned, kept, saved }`)
      assert.deepEqual(result, {
        booking: 'Buchung bearbeiten',
        back: 'Zurück zum Vertrag',
        returned: 'Vertrag bearbeiten',
        kept: 1,
        saved: { open: true, title: 'Vertrag bearbeiten' },
      })
    })

    await t.test('a transfer and its counter booking change together', async () => {
      await open('transactions')
      const result = await page(`
        const { app } = await import('/ui/state.mjs')
        const { edit } = await import('/ui/transactions.mjs')
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
        const sides = () => app.data.rows.filter((r) => r.name === 'Kartenabrechnung').map((r) => r.transfer)
        const before = sides()
        edit(app.data.rows.findIndex((r) => r.name === 'Kartenabrechnung'))
        const shown = document.querySelector('.txPair').textContent.includes('Gegenbuchung')
        document.querySelector('input[name=transfer]').click()
        const offer = document.querySelector('.txPair label span').textContent
        document.querySelector('dialog form').requestSubmit()
        await sleep(300)
        const off = sides()
        edit(app.data.rows.findIndex((r) => r.name === 'Kartenabrechnung'))
        document.querySelector('input[name=transfer]').click()
        document.querySelector('dialog form').requestSubmit()
        await sleep(300)
        return { before, shown, offer, off, on: sides() }`)
      assert.deepEqual(result, {
        before: [true, true],
        shown: true,
        offer: 'Gegenbuchung ebenfalls zurücksetzen',
        off: [false, false],
        on: [true, true],
      })
    })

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
      await click(mainDialog + ' form > .primary')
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

    await t.test(
      'Pending card details distinguish the purchase from the projected posting',
      async () => {
        await open('transactions')
        const facts = await page(`
        const { app } = await import('/ui/state.mjs')
        const { pendingDialog } = await import('/ui/transactions.mjs')
        const a=app.data.accounts[0], saved=a.pending
        a.pending=[{account:a.id,name:'Test',date:'2027-01-04',purchaseDate:'2026-12-10',pending:true,amount:-1500}]
        pendingDialog(0)
        const box=document.querySelector('.paymentDates')
        const result=box.textContent
        box.closest('dialog').close()
        a.pending=saved
        return result`)
        assert.match(facts, /Kaufdatum10.12.2026Voraussichtliche Buchung04.01.2027/)
      },
    )
    await t.test(
      'the transaction dialog shows a short purpose, folds rare fields and keeps the monthly scale',
      async () => {
        await open('transactions')
        const result = await page(`
        const { app } = await import('/ui/state.mjs')
        const { edit } = await import('/ui/transactions.mjs')
        const i = app.data.rows.push({name:'Test Cafe',date:app.today,account:app.data.accounts[0].id,amount:-1640,note:'mandatereference:,creditorid:,remittanceinformation:1234567890123/PP.1234.PP/. Kauf <Test> RG100200/01.12.2026'})-1
        edit(i)
        const bars = document.querySelector('.txBars')
        const purpose = document.querySelector('.txSummary + .txShort')
        const folded = !document.querySelector('.txContractBox').open && !document.querySelector('.txMore').open && document.querySelector('.txMemo').hidden
        document.querySelector('[data-act=addMemo]').click()
        const memo = !document.querySelector('.txMemo').hidden && !document.querySelector('[data-act=addMemo]')
        const ok = folded && memo && purpose.nextElementSibling.matches('.txCategory') && purpose.textContent === '„Kauf <Test> RG100200/01.12.2026“' && document.querySelector('.txBank:not(.txMore) dd:last-of-type').textContent.includes('1234567890123')
        const labels = Array.from(bars.querySelectorAll(':scope > div > span'), s=>s.textContent)
        bars.closest('dialog').close()
        app.hidden = true
        edit(i)
        const masked = !document.querySelector('.txBars')
        document.querySelector('.txSummary').closest('dialog').close()
        app.hidden = false
        app.data.rows.pop()
        return {ok,labels,masked}`)
        assert.deepEqual(result, {
          ok: true,
          labels: ['0 €', '5 €', '10 €', '15 €', '20 €'],
          masked: true,
        })
      },
    )

    await t.test(
      'bank summary uses the successful update even after a failed attempt',
      async () => {
        await open('accounts')
        const summary = await page(`
        const { app } = await import('/ui/state.mjs')
        const { accountsPage } = await import('/ui/accounts.mjs')
        const a = app.data.accounts[0]
        a.updated = '2025-01-02T12:30:00'
        app.links = [{id:'test',name:'Testbank',accounts:[a],failedCount:1,attempt:Date.now(),nextSync:Date.now()+3600000,until:'2099-12-31'}]
        const box = document.createElement('div')
        box.innerHTML = accountsPage()
        return box.querySelector('.bankSchedule summary').textContent`)
        assert.match(summary, /Letzter erfolgreicher Abruf .*02\.01\..*12:30.*Nächster Abruf/)
      },
    )

    await t.test(
      'bank details separate diagnostics and allow excluding only missing accounts',
      async () => {
        await open('accounts')
        const result = await page(`
        const { app } = await import('/ui/state.mjs')
        const { render } = await import('/ui/render.mjs')
        const error={stage:'transactions',mode:'regular',durationMs:1250,page:2,status:422,code:'PSU_HEADER_INVALID',at:Date.now(),message:'HTTP 422 · Test'}
        app.links=[{name:'Testbank',id:'bank',until:'2099-12-31',failedCount:1,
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

    await t.test('partial accounts show separate dates and no invented zero balance', async () => {
      await open('accounts')
      const result = await page(`
        const { app }=await import('/ui/state.mjs')
        const { render }=await import('/ui/render.mjs')
        const a=app.data.accounts[0]
        Object.assign(a,{bank:true,updated:'2026-03-01T10:00:00',balanceAt:null,transactionsAt:'2026-03-01T10:00:00',partial:'balance',balance:0})
        app.links=[{name:'Testbank',id:'bank',until:'2099-12-31',failedCount:1,accounts:[a]}]
        render()
        return document.querySelector('.accountEntry').innerText`)
      assert.match(result, /Teilweise synchronisiert/)
      assert.doesNotMatch(result, /0,00/)
      await click('.bankSchedule > summary')
      assert.match(
        await page("return document.querySelector('.bankAccountStatus').innerText"),
        /Saldo · noch nicht abgerufen.*Buchungen · 01.03./s,
      )
    })

    await t.test('Review a parallel subscription and filter bank notices', async () => {
      await open('transactions')
      await page(`
        const { app }=await import('/ui/state.mjs')
        const { render }=await import('/ui/render.mjs')
        const { month }=await import('/shared/engine.mjs')
        const account=app.data.accounts[0].id
        app.data.rows.push({name:'Testbank',amount:0,note:'Pflichtinformation',date:app.today,account})
        for(const n of [-3,-2,-1])for(const dom of [6,21])
          app.data.rows.push({name:'PayPal Europe',note:'Apple Services',account,date:month(app.today,n,dom),amount:-249})
        render()`)
      assert.equal(
        await page('return document.querySelector("#results").innerText.includes("Testbank")'),
        false,
      )
      // Bank notices are shown through a setting, not a filter of the list.
      await click('[data-act="settings"]')
      await page(
        'const el=document.querySelector("#bankNotices");el.value="show";el.dispatchEvent(new Event("change",{bubbles:true}));document.querySelector("dialog").close()',
      )
      assert.equal(
        await page('return document.querySelector("#results").innerText.includes("Testbank")'),
        true,
      )
      await click('[data-act="settings"]')
      await page(
        'const el=document.querySelector("#bankNotices");el.value="";el.dispatchEvent(new Event("change",{bubbles:true}));document.querySelector("dialog").close()',
      )
      assert.equal(
        await page('return document.querySelector("#results").innerText.includes("Testbank")'),
        false,
      )
      await open(encodeURI('prüfen'))
      await click('main [data-act^="compare-"]')
      assert.match(
        await page('return document.querySelector(".seriesCompare").innerText'),
        /Reihe 2/,
      )
      const snapshot = await page("const {app}=await import('/ui/state.mjs');return app.data")
      const restore = async () => {
        await page(
          `const {app}=await import('/ui/state.mjs');const {render}=await import('/ui/render.mjs');app.data=${JSON.stringify(snapshot)};render()`,
        )
        await click('main [data-act^="compare-"]')
      }
      const result = () =>
        page(
          "const {app}=await import('/ui/state.mjs');return app.active.filter(c=>c.name==='Apple Services').map(c=>[c.dom,c.rows.length,!!c.end])",
        )
      await page('document.querySelector("#chosen").value="1"')
      await click('dialog[open] button.primary')
      assert.deepEqual(await result(), [[21, 6, false]])
      await restore()
      await click('[data-act=finishPlan]')
      await click('dialog[open] button.primary')
      assert.deepEqual(await result(), [
        [21, 3, false],
        [6, 3, true],
      ])
      await restore()
      assert.match(
        await page('return document.querySelector(".seriesCompare").innerText'),
        /Erkennungssicherheit/,
      )
      await click('[data-act=rejectPair0]')
      assert.deepEqual(await result(), [[21, 3, false]])
      await restore()
      await click('[data-act=keepSeparate]')
      await page(
        'document.querySelector("[name=title0]").value="Cloudspeicher";document.querySelector("[name=title1]").value="Budget-App"',
      )
      await click('[data-for=planCat0]')
      await keys('digitale dienste\uE007')
      await click('[data-for=planCat1]')
      await keys('bankgeb\uE007')
      await click(mainDialog + ' form > .primary')
      assert.deepEqual(
        await page(
          "const {app}=await import('/ui/state.mjs');return app.active.filter(c=>['Cloudspeicher','Budget-App'].includes(c.name)).map(c=>[c.name,c.cat]).sort()",
        ),
        [
          ['Budget-App', 'Bankgebühren'],
          ['Cloudspeicher', 'Digitale Dienste'],
        ],
      )
      assert.equal(
        await page('return document.querySelectorAll("main [data-act^=compare-]").length'),
        0,
      )
    })
    await t.test(
      'Reject a missing debit from its alert without removing transactions',
      async () => {
        await open(encodeURI('prüfen'))
        const before = await page("const {app}=await import('/ui/state.mjs');return app.data")
        await page(`
        const { app }=await import('/ui/state.mjs')
        const { render }=await import('/ui/render.mjs')
        const { month,day }=await import('/shared/engine.mjs')
        const account=app.data.accounts[0].id
        const due=day(app.today,-12)
        app.data.rows=[-2,-1].map(n=>({name:'Testdienst',account,date:month(due,n),amount:-750}))
        app.data.plans={}
        app.data.cycles={}
        render()`)
        assert.match(
          await page("return document.querySelector('.reviewEntry').innerText"),
          /Mittel/,
        )
        await click('[data-act=rejectMissing-0]')
        assert.deepEqual(
          await page(
            "const {app}=await import('/ui/state.mjs');return [app.missing.length,app.data.rows.length,Object.values(app.data.cycles)[0]]",
          ),
          [0, 2, 0],
        )
        await page(`const {app}=await import('/ui/state.mjs');app.data=${JSON.stringify(before)}`)
      },
    )
    await t.test('Confidence badges distinguish three levels in both themes', async () => {
      await open(encodeURI('prüfen'))
      const results = await page(`
        const {app}=await import('/ui/state.mjs')
        const {render}=await import('/ui/render.mjs')
        const {month}=await import('/shared/engine.mjs')
        const saved=app.data
        const root=document.documentElement
        const theme=root.dataset.theme
        const rows=(name,months)=>months.map(n=>({name,amount:-1200,account:saved.accounts[0].id,date:month(app.today,n,1)}))
        app.data={...saved,plans:{},cycles:{},availableUntil:'month',rows:[
          ...rows('Ollama',[-4,-3,-1,0]),...rows('Netflix',[-2,-1,0]),...rows('Testdienst',[-3,-1,0])
        ]}
        render()
        const badges=[...document.querySelectorAll('main .contract .confidenceLevel')]
        const values=['light','dark'].map(mode=>{
          root.dataset.theme=mode
          return badges.map(el=>[el.textContent,getComputedStyle(el).color])
        })
        if(theme) root.dataset.theme=theme
        else delete root.dataset.theme
        app.data=saved
        render()
        return values`)
      for (const badges of results) {
        assert.deepEqual(badges.map(([level]) => level).sort(), ['Hoch', 'Mittel', 'Niedrig'])
        assert.equal(new Set(badges.map(([, color]) => color)).size, 3)
      }
    })
    await t.test('markup in bank and user text is shown as text everywhere', async () => {
      await open('overview')
      // Bank names, purposes, notes, account and category names are all foreign text.
      await page(`
        const evil = '"><img src=x onerror="window.injected=(window.injected||0)+1"><svg onload="window.injected=1">'
        const { app } = await import('/ui/state.mjs')
        const { render } = await import('/ui/render.mjs')
        app.data.accounts.push({ id: 'evil', name: evil, kind: 'Girokonto', balance: 100 })
        app.data.labels[evil] = { symbol: evil.slice(0, 8), parent: '' }
        for (const n of [0, 1, 2, 3])
          app.data.rows.push({
            account: 'evil',
            date: new Date(Date.parse(app.today) - n * 30 * 864e5).toISOString().slice(0, 10),
            name: evil,
            note: evil,
            memo: evil,
            amount: -999,
            cat: evil,
          })
        render()`)
      const clean = () =>
        page(
          'return !window.injected && !document.querySelector(\'img[src="x"], svg[onload], [onerror]\')',
        )
      for (const name of everyPage) {
        await open(encodeURI(name))
        assert.equal(await clean(), true, name)
      }
      await open('transactions')
      await click('main [data-act^="edit-"]')
      assert.equal(await clean(), true, 'transaction dialog')
      await click('.txCategory .catPick button')
      assert.equal(await clean(), true, 'category picker')
      await page('for (const d of document.querySelectorAll("dialog")) d.close()')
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
      assert.deepEqual(errors, [])
    })
  },
)
