// Every page, the evaluations and the forecast.
import assert from 'node:assert/strict'
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { month } from '../shared/dates.mjs'
import { finanzguruFile } from './excel-file.mjs'
import {
  mainDialog,
  message,
  saving,
  uiTest,
  windowMessage,
  withBanks,
  withBookings,
  withContracts,
} from './ui-app.mjs'

uiTest(
  'pages and evaluations',
  async ({
    t,
    page,
    click,
    hover,
    open,
    resize,
    errors,
    text,
    until,
    visible,
    bankTest,
    bookingTest,
    inImport,
    chooseFile,
    pageNames,
  }) => {
    const everyPage = await pageNames()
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
          chosen: [...document.querySelectorAll('.monthTrail [aria-current]')].map(text),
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
            assert.match(now.rest, / frei verfügbar( Ø .+ pro Tag)?$/)
            assert.deepEqual(now.about, ['Was je ' + name + ' übrig war'])
            assert.equal(now.history.length, 6)
            assert.deepEqual(now.chosen, [])
            const month = now.period.slice(0, 3)
            assert.deepEqual(
              now.history.filter((line) => line.startsWith(month)),
              [],
              month + ' is not over',
            )
            assert.equal(new Set(now.history.map((line) => line.slice(0, 3))).size, 6)

            // Each one leads to its period. The history stays as it is and marks it.
            for (const place of [6, 5]) {
              await click('.monthTrail button:nth-child(' + place + ')')
              const past = await shown()
              assert.match(past.rest, / übrig$/)
              assert.deepEqual(past.history, now.history)
              assert.deepEqual(past.chosen, [now.history[place - 1]])
              const [chosen] = past.chosen
              assert.ok(chosen.startsWith(past.period.slice(0, 3)), JSON.stringify(past))
              assert.ok(
                chosen.endsWith(' ' + past.rest.replace(' übrig', '')),
                JSON.stringify(past),
              )
            }
            // Nothing is older than what the demo holds.
            assert.equal(await visible('[data-act^="history-"]'), false)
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

    await bookingTest('the monthly statement sums up its period in a few lines', async () => {
      await open('statistics')
      const show = (change) => page(withBookings + change + '\nprepare(app.data)\nrender()')
      const card = () =>
        page(`
        const card = document.querySelector('.calendarNav').closest('section')
        return [...card.querySelectorAll('.calendarNav b, .hint, .bar, .net, .link')]
          .map((el) => el.innerText.replace(/\\s+/g, ' '))`)
      const top = (selector) =>
        page(
          'return document.querySelector(' +
            JSON.stringify(selector) +
            ').getBoundingClientRect().top',
        )
      const list = ':is(.periodLine, .periodEmpty)'
      const change = 'main [data-act=settings]'
      try {
        await resize(600, 900)
        await show(`
        app.monthOffset = 0
        Object.assign(app.data, {
          rows: [], plans: {}, cycles: {}, excludedPayments: [], availableUntil: 'month',
        })
        for (const account of app.data.accounts) delete account.pending
        booking({ name: 'Gehalt · Studio Muster', amount: 200000 })
        booking({ name: 'Testladen', cat: 'Bekleidung', amount: -50000 })
        booking({ name: 'Musterwerk', cat: 'Sparen', amount: -30000 })
        booking({ name: 'Testarchiv', cat: 'Futter & Tierbedarf', amount: -900, date: month(app.today, -1, 1) })
        booking({ name: 'Cafe Muster', cat: 'Restaurants', amount: -400, date: month(app.today, -2, 15) })`)
        const [months, daily] = await page(
          withBookings +
            `
          const { fmt } = await import('/ui/dom.mjs')
          const days = +day(month(app.today, 1, 1), -1).slice(8) - +app.today.slice(8) + 1
          const named = (n) => date(month(app.today, n, 1), { month: 'long', year: 'numeric' })
          return [[named(0), named(-1), named(-2)], fmt(Math.round(120000 / days)).replace(/\\s/, ' ')]`,
        )
        // The name of a calendar month says which days it has.
        assert.deepEqual(await card(), [
          months[0],
          'Einnahmen 2.000,00 €',
          'Ausgaben 500,00 €',
          'Gespart 300,00 €',
          '1.200,00 € frei verfügbar Ø ' + daily + ' pro Tag',
        ])
        await click(change)
        assert.equal(await text('dialog h2'), 'Einstellungen')
        await page("document.querySelector('dialog').close()")

        // On a phone the totals below are in sight without scrolling, and nothing is cut off.
        await resize(390, 844)
        assert.ok((await top('.periodBreakdown:last-of-type summary')) + 40 < (await top('nav')))
        await show('for (const r of app.data.rows) r.amount *= 1000')
        await resize(320, 640)
        assert.ok(await page('return document.documentElement.scrollWidth <= innerWidth'))
        await show('for (const r of app.data.rows) r.amount /= 1000')
        await resize(600, 900)

        // From month to month the lines below stay where they are.
        await show("app.data.rows = app.data.rows.filter((r) => r.name !== 'Musterwerk')")
        const place = await top(list)
        await click('[data-act="older"]')
        assert.deepEqual(await card(), [
          months[1],
          'Einnahmen 0,00 €',
          'Ausgaben 9,00 €',
          '-9,00 € übrig',
        ])
        assert.equal(await top(list), place)
        assert.equal(await visible(change), false)
        await click('[data-act="older"]')
        const [, remark] = await card()
        assert.equal(remark, 'Buchungen erst ab dem 15. ' + months[2].split(' ')[0])

        // A pay cycle names its days below the month. Without the next salary it has no end yet.
        const cycle = /^\S+ \d{4} \d+\. \S+ – \d+\. \S+$/
        const salaries = (since) => `
        app.monthOffset = 0
        Object.assign(app.data, { rows: [], availableUntil: 'salary' })
        // From the first of a month on it would be a calendar month.
        const payday = day(app.today, -${since})
        const last = payday.endsWith('-01') ? day(payday, 1) : payday
        for (const n of [0, -1, -2, -3])
          booking({ name: 'Gehalt · Studio Muster', amount: 200000, date: month(last, n) })`
        await show(salaries(10))
        const paid = await card()
        assert.match(paid[0], cycle)
        assert.match(paid.at(-1), /^2\.000,00 € frei verfügbar Ø .+ pro Tag$/)
        assert.equal(paid.length, 4)
        assert.equal(await top(list), place)
        await show(salaries(40))
        const late = await card()
        assert.match(late[0], cycle)
        assert.equal(late[1], 'Gehalt ausstehend')
        assert.match(late.at(-1), / € frei verfügbar$/)
      } finally {
        await resize()
      }
      assert.deepEqual(errors, [])
    })

    await bookingTest('hover keeps the colors of losses and gains in the history', async () => {
      await open('statistics')
      await page(
        withBookings +
          `
        Object.assign(app.data, { rows: [], plans: {}, cycles: {}, availableUntil: 'month' })
        booking({ name: 'Sonderkauf', amount: -13754, date: month(app.today, -2, 1) })
        booking({ name: 'Einnahme', amount: 70497, date: month(app.today, -1, 15) })
        prepare(app.data)
        render()`,
      )
      const color = (sign) =>
        page(`
        const tile = document.querySelector('.monthTrail .${sign}')
        return [tile.matches(':hover'), getComputedStyle(tile.querySelector('b')).color,
          getComputedStyle(tile).outlineColor]`)
      for (const sign of ['negative', 'green']) {
        await hover('.history h2')
        const [over, before] = await color(sign)
        assert.equal(over, false)
        await hover('.monthTrail .' + sign)
        assert.deepEqual(await color(sign), [true, before, before])
      }
    })

    await bookingTest('the history goes back a year at a time to the first booking', async () => {
      await open('statistics')
      // The amount of each month tells how long ago it was.
      const first = 40
      const today = await page(
        withBookings +
          `
        Object.assign(app, { monthOffset: 0 })
        Object.assign(app.data, { rows: [], plans: {}, cycles: {}, availableUntil: 'month' })
        for (const account of app.data.accounts) delete account.pending
        booking({ name: 'Bäckerei Muster', amount: -300 })
        for (let n = 1; n <= ${first}; n++) booking({ amount: 100 * n, date: month(app.today, -n, 1) })
        prepare(app.data)
        render()
        return app.today`,
      )
      const shown = () =>
        page(`
        const text = (el) => el.innerText.replace(/\\s+/g, ' ')
        return [...document.querySelectorAll('.history .monthTrail')].map((trail) => [
          trail.previousElementSibling.matches('h3') ? text(trail.previousElementSibling) : '',
          [...trail.children].map(text),
        ])`)
      // The months since then, each year on its own and the newest one first.
      const since = (back) =>
        page(
          withBookings +
            `
          const years = {}
          for (let n = ${back}; n; n--) {
            const start = month(app.today, -n, 1)
            const tile = date(start, { month: 'short' }) + ' ' + n + ',00 €'
            ;(years[start.slice(0, 4)] ??= []).push(tile)
          }
          return Object.entries(years).reverse()`,
        )
      const wholeYear = (back) => {
        while (back < first && !month(today, -back, 1).endsWith('-01-01')) back++
        return back
      }
      const older = '.history [data-act^="history-"]'
      await page("document.querySelector('.periodBreakdown').id = 'untouched'")
      const atFirst = await shown()
      assert.deepEqual(atFirst, [['', (await since(6)).reverse().flatMap(([, tiles]) => tiles)]])
      for (let back = 6; back < first;) {
        back = wholeYear(back + 1)
        await click(older)
        assert.deepEqual(await shown(), await since(back))
      }
      assert.equal(await visible(older), false)
      assert.ok(await visible('#untouched'))

      // The way to a period leaves the history as it is.
      const chosen = () =>
        page(`
        return [
          document.querySelector('.calendarNav b').innerText,
          ...[...document.querySelectorAll('.monthTrail [aria-current]')].map((el) => el.dataset.act),
        ]`)
      const named = (back) =>
        page(
          withBookings +
            'return date(month(app.today, -' +
            back +
            ", 1), { month: 'long', year: 'numeric' })",
        )
      await click('[data-act="historyMonth-20"]')
      assert.deepEqual(await chosen(), [await named(20), 'historyMonth-20'])
      assert.deepEqual(await shown(), await since(first))

      // Another page starts over. The arrows lead further back as well.
      await click('nav [data-act="goto-overview"]')
      await click('main [data-act="goto-statistics"]')
      assert.deepEqual(await shown(), atFirst)
      await page(withBookings + 'app.monthOffset = -6; render()')
      await click('[data-act="older"]')
      assert.deepEqual(await chosen(), [await named(7), 'historyMonth-7'])
      assert.deepEqual(await shown(), await since(wholeYear(7)))

      // A pay cycle belongs to the year of the month it is named after.
      await page(
        withBookings +
          `
        for (let n = 0; n <= ${first}; n++) {
          const date = month(app.today, -n, 25)
          if (date <= app.today) booking({ name: 'Gehalt · Studio Muster', amount: 200000, date })
        }
        Object.assign(app, { monthOffset: 0, historyBack: 13 })
        app.data.availableUntil = 'salary'
        prepare(app.data)
        render()`,
      )
      const months = (await shown()).map(([, tiles]) => tiles.map((tile) => tile.split(' ')[0]))
      assert.equal(await text('.history p'), 'Was je Gehaltszeitraum übrig war')
      assert.ok(months.length > 1)
      const year = months.at(-1)
      assert.deepEqual([year.length, year[0]], [12, 'Jan'])
      for (const names of months) assert.deepEqual(names, year.slice(0, names.length))
      assert.deepEqual(errors, [])
    })

    const press = (selector) =>
      page('document.querySelector(' + JSON.stringify(selector) + ').click()')
    // Gives the booking on screen another category, which is saved right away.
    const changeCategory = (cat) =>
      page(
        "const cat = document.querySelector('#cat'); cat.value = " +
          JSON.stringify(cat) +
          "; cat.dispatchEvent(new Event('change', { bubbles: true }))",
      )
    // The lines of the statement and the window that one of them opens.
    const lines = () =>
      page(`
      const section = document.querySelector('.periodLine, .periodEmpty').closest('section')
      return [...section.querySelectorAll('.periodLine, .periodEmpty, summary, .compareRow')]
        .filter((el) => el.checkVisibility())
        .map((el) => el.innerText.replace(/\\s+/g, ' '))`)
    const openLine = (name) =>
      page(
        "[...document.querySelectorAll('.periodLine, .compareRow')]" +
          '.find((el) => el.innerText.includes(' +
          JSON.stringify(name) +
          ')).click()',
      )
    // The title of the window, what stands below it and its lines, or nothing if it is closed.
    const shown = () =>
      page(`
      const window = document.querySelector('dialog')
      const parts = (el) =>
        el.matches('h3')
          ? el.innerText
          : [el.querySelector('span:nth-child(2)').firstChild.data, ...['small', 'time', 'b']
              .map((part) => el.querySelector(part).innerText)].join(' | ')
      return window.open && [
        window.querySelector('h2').innerText,
        window.querySelector('.partNote').innerText,
        ...[...window.querySelectorAll('.partList > *')].map(parts),
      ].map((line) => line.replace(/\\s+/g, ' '))`)
    const back = 'dialog .settingsBack'
    const close = 'dialog [data-act=close]'
    await bookingTest('the statement opens the bookings behind each of its lines', async () => {
      await open('statistics')
      const [now, before, paid] = await page(
        withBookings +
          `
        app.monthOffset = 0
        Object.assign(app.data, {
          rows: [], plans: {}, cycles: {}, excludedPayments: [], availableUntil: 'month',
        })
        for (const account of app.data.accounts) delete account.pending
        app.data.accounts.find((a) => a.id === 'main').pending = [{
          pending: true, account: 'main', name: 'Cafe Muster', amount: -400, date: app.today,
          note: '', mcc: '5812',
        }]
        booking({ name: 'Gehalt · Studio Muster', amount: 200000 })
        for (const [name, cat, amount] of [
          ['Bäckerei Muster', 'Lebensmittel', -1000],
          ['Pizzeria Muster', 'Restaurants', -2500],
          ['Testladen', 'Bekleidung', -5000],
          ['Testarchiv', 'Futter & Tierbedarf', -900],
        ])
          booking({ name, cat, amount })
        // A contract whose next payment is due about now. At the end of a month a weekend could
        // move it into the next one.
        const due = day(app.today, +app.today.slice(8) > 24 ? -4 : 0)
        for (const n of [1, 2, 3, 4])
          booking({
            name: 'Zeitung Digital', cat: 'Bücher & Zeitungen', amount: -1500, date: month(due, -n),
          })
        transferOf('Alex Beispiel')
        prepare(app.data)
        render()
        const title = (n) => date(month(app.today, n, 1), { month: 'long', year: 'numeric' })
        return [title(0), title(-1), date(month(due, -1))]`,
      )
      const groups = ['Einnahmen 2.000,00 €', 'Verträge -15,00 €', 'Sparen & Anlegen 0,00 €']
      const ignored = 'Nicht mitgezählt 2'
      assert.deepEqual(await lines(), [
        ...groups,
        'Sonstige Ausgaben -98,00 €',
        'Lifestyle 1 Buchung -50,00 €',
        'Essen & Trinken 3 Buchungen -39,00 €',
        'Haustiere 1 Buchung -9,00 €',
        ignored,
      ])
      // The categories are there from the start and stay folded once somebody folds them.
      const fold = '.periodBreakdown > summary'
      await click(fold)
      await page(withBookings + 'render()')
      assert.deepEqual(await lines(), [...groups, 'Sonstige Ausgaben -98,00 €', ignored])
      await press(fold)

      const held = [
        'Vorgemerkt -4,00 €',
        'Cafe Muster | Restaurants · Vorgemerkt | Heute | -4,00 €',
      ]
      const bakery = 'Bäckerei Muster | Lebensmittel | Heute | -10,00 €'
      const pizzeria = 'Pizzeria Muster | Restaurants | Heute | -25,00 €'
      const food = [
        'Essen & Trinken',
        now + ' · 3 Buchungen',
        ...held,
        'Bereits gebucht -35,00 €',
        bakery,
        pizzeria,
      ]
      await click('.periodBreakdown .compareRow:nth-of-type(2)')
      assert.deepEqual(await shown(), food)
      // Whatever is opened here leads back to the list.
      for (const [n, title] of [
        [1, 'Vorgemerkt'],
        [2, 'Buchung'],
      ]) {
        await press('dialog .partList h3:nth-of-type(' + n + ') + .row')
        assert.equal(await text('dialog h2'), title)
        assert.equal(await text(back), 'Essen & Trinken')
        await click(back)
        assert.deepEqual(await shown(), food)
      }
      // A booking with another category is gone from the list, and an empty list closes.
      await press('dialog [data-act^="edit-"]')
      await changeCategory('Geschenke')
      await until(windowMessage, /^Buchung gespeichert/)
      await press(back)
      assert.deepEqual(await shown(), [
        food[0],
        now + ' · 2 Buchungen',
        ...held,
        'Bereits gebucht -25,00 €',
        pizzeria,
      ])
      await press('dialog [data-act^="hold-"]')
      await changeCategory('Geschenke')
      await press(back)
      assert.deepEqual(await shown(), [
        food[0],
        now + ' · 1 Buchung',
        'Bereits gebucht -25,00 €',
        pizzeria,
      ])
      await press(close)
      await openLine('Haustiere')
      await press('dialog [data-act^="edit-"]')
      await changeCategory('Geschenke')
      await press(back)
      assert.equal(await shown(), false)
      assert.deepEqual(await lines(), [
        ...groups,
        'Sonstige Ausgaben -98,00 €',
        'Lifestyle 4 Buchungen -73,00 €',
        'Essen & Trinken 1 Buchung -25,00 €',
        ignored,
      ])

      // The same goes for the payments of contracts.
      await openLine('Einnahmen')
      assert.deepEqual((await shown()).slice(0, 3), [
        'Einnahmen',
        now + ' · 1 Buchung',
        'Bereits gebucht 2.000,00 €',
      ])
      await press(close)
      await openLine('Verträge')
      const [title, note, label, payment, ...others] = await shown()
      assert.deepEqual(
        [title, note, label, others],
        ['Verträge', now + ' · 1 Buchung', 'Noch erwartet -15,00 €', []],
      )
      assert.match(
        payment,
        /^Zeitung Digital \| Bücher & Zeitungen( · Überfällig)? \| (Heute|\d+\. \S+) \| -15,00 €$/,
      )
      await press('dialog .partList .row')
      assert.match(await text('dialog h2'), /^(Erwartete|Überfällige) Zahlung$/)
      await press(back)
      assert.equal((await shown())[3], payment)
      const togglePayment = async (done) => {
        await press('dialog .partList .row')
        await press('dialog [name=planned]')
        await press(saving)
        await until(message, done)
      }
      await togglePayment(/^Termin ausgelassen/)
      assert.equal(await shown(), false)
      assert.deepEqual((await lines()).slice(1, 2), ['Verträge 0,00 €'])
      await openLine('Nicht mitgezählt')
      const uncounted = async () => (await shown()).map((line) => line.replace(/ \|.*\|/, ''))
      const transfers = [
        'Interne Umbuchungen 0,00 €',
        'Alex Beispiel +123,00 €',
        'Alex Beispiel -123,00 €',
      ]
      assert.deepEqual(await uncounted(), [
        'Nicht mitgezählt',
        now + ' · 3 Buchungen',
        'Ausgeschlossene Termine -15,00 €',
        'Zeitung Digital -15,00 €',
        ...transfers,
      ])
      await togglePayment(/^Termin eingeplant/)
      assert.deepEqual(await uncounted(), [
        'Nicht mitgezählt',
        now + ' · 2 Buchungen',
        ...transfers,
      ])
      await press(close)

      // An earlier period names its own bookings.
      await page(withBookings + 'app.monthOffset = -1; render()')
      assert.deepEqual(await lines(), [
        'Einnahmen 0,00 €',
        'Verträge -15,00 €',
        'Sparen & Anlegen 0,00 €',
        'Sonstige Ausgaben 0,00 €',
        'Nicht mitgezählt 0',
      ])
      await openLine('Verträge')
      assert.deepEqual(await shown(), [
        'Verträge',
        before + ' · 1 Buchung',
        'Bereits gebucht -15,00 €',
        'Zeitung Digital | Bücher & Zeitungen | ' + paid + ' | -15,00 €',
      ])
      await press(close)

      // A long list keeps its title in sight, also on a small phone, and the place it was left at.
      const place = () =>
        page(`
        const window = document.querySelector('dialog')
        await Promise.all(window.getAnimations({ subtree: true }).map((a) => a.finished))
        return {
          title: window.querySelector('h2').getBoundingClientRect().top,
          scrolled: window.scrollTop,
          fits: window.scrollWidth <= window.clientWidth,
        }`)
      try {
        await resize(320, 640)
        await page(
          withBookings +
            `
          for (let n = 0; n < 30; n++)
            booking({ name: 'Bäckerei Muster an der langen Musterstraße', cat: 'Lebensmittel' })
          app.monthOffset = 0
          prepare(app.data)
          render()`,
        )
        await openLine('Essen & Trinken')
        const atFirst = await place()
        assert.ok(atFirst.fits)
        await page("document.querySelector('dialog').scrollTop = 900")
        assert.deepEqual(await place(), { ...atFirst, scrolled: 900 })
        await page("document.querySelectorAll('dialog .partList .row')[15].click()")
        await press(back)
        assert.deepEqual(await place(), { ...atFirst, scrolled: 900 })
      } finally {
        await resize()
      }

      // A list that got empty in the meantime closes as well.
      await press('dialog .partList .row')
      await page(
        withBookings +
          `
        app.data.rows = []
        for (const account of app.data.accounts) delete account.pending
        prepare(app.data)
        render()`,
      )
      await press(back)
      assert.equal(await shown(), false)
      assert.deepEqual(errors, [])
    })

    await bookingTest('savings unfold into the own subcategories and the payees', async () => {
      await open('statistics')
      const now = await page(
        withBookings +
          `
        app.monthOffset = 0
        Object.assign(app.data, {
          rows: [], excludedPayments: [], availableUntil: 'month',
          cycles: { 'alex beispiel|-1': 1 }, plans: { 'alex beispiel|-1': { title: 'Urlaubskasse' } },
        })
        app.data.labels.Fonds = { parent: 'Sparen' }
        for (const account of app.data.accounts) delete account.pending
        for (const [name, cat, amount] of [
          ['Musterbank', 'Sparen', -15000],
          ['Musterbank', 'Sparen', -25000],
          ['Testdepot', 'Fonds', -20000],
          ['Goldhaus Muster', 'Fonds', -11000],
          ['Bäckerei Muster', 'Lebensmittel', -1000],
        ])
          booking({ name, cat, amount })
        // A contract goes by the title that the user gave it.
        for (const n of [0, 1, 2])
          booking({ name: 'Alex Beispiel', cat: 'Sparen', amount: -5000, date: month(app.today, -n) })
        prepare(app.data)
        render()
        return date(app.today, { month: 'long', year: 'numeric' })`,
      )
      const before = ['Einnahmen 0,00 €', 'Verträge 0,00 €', 'Sparen & Anlegen -760,00 €']
      const after = [
        'Sonstige Ausgaben -10,00 €',
        'Essen & Trinken 1 Buchung -10,00 €',
        'Nicht mitgezählt 0',
      ]
      const holiday = 'Urlaubskasse 1 Buchung -50,00 €'
      const savings = ['Musterbank 2 Buchungen -400,00 €', 'Fonds 2 Buchungen -310,00 €', holiday]
      assert.deepEqual(await lines(), [...before, ...savings, ...after])
      // They are folded apart from the other spending.
      const fold = '.periodBreakdown > summary'
      await click(fold)
      await page(withBookings + 'render()')
      assert.deepEqual(await lines(), [...before, ...after])
      await press(fold)
      assert.deepEqual(await lines(), [...before, ...savings, ...after])

      await openLine('Urlaubskasse')
      assert.deepEqual(await shown(), [
        'Urlaubskasse',
        now + ' · 1 Buchung',
        'Bereits gebucht -50,00 €',
        'Alex Beispiel | Sparen | Heute | -50,00 €',
      ])
      await press(close)
      // A booking that gets a subcategory moves to its line.
      await openLine('Musterbank')
      assert.deepEqual((await shown()).slice(0, 2), ['Musterbank', now + ' · 2 Buchungen'])
      await press('dialog [data-act^="edit-"]')
      await changeCategory('Fonds')
      await until(windowMessage, /^Buchung gespeichert/)
      await press(back)
      assert.deepEqual((await shown()).slice(0, 2), ['Musterbank', now + ' · 1 Buchung'])
      await press(close)
      const [fonds, bank, ...others] = (await lines()).slice(before.length)
      assert.match(fonds, /^Fonds 3 Buchungen -(4|5)60,00 €$/)
      assert.match(bank, /^Musterbank 1 Buchung -(1|2)50,00 €$/)
      assert.deepEqual(others, [holiday, ...after])
      assert.deepEqual(errors, [])
    })

    await bankTest('a session that ends while saving leaves only the sign-in', async () => {
      await open('statistics')
      await page(
        withBanks +
          `
        app.monthOffset = 0
        connect()
        window.server.answers.save = () => ({ status: 401, error: 'Please sign in again.' })`,
      )
      await press('.periodLine')
      assert.equal(await text('dialog h2'), 'Einnahmen')
      await press('dialog [data-act^="edit-"]')
      await changeCategory('Geschenke')
      await until('.signin h1', /^Willkommen zurück$/)
      assert.equal(await visible('dialog[open]'), false)
      assert.deepEqual(errors, [])
    })

    await bookingTest('the window of a category follows the chosen column', async () => {
      await open('spending')
      // Food every month but the third, once with a second subcategory. The cat is new.
      await page(
        withBookings +
          `
        Object.assign(app, { monthOffset: 0 })
        Object.assign(app.data, { rows: [], plans: {}, cycles: {}, budgets: {}, availableUntil: 'month' })
        for (const account of app.data.accounts) delete account.pending
        const buy = (n, name, cat, amount) => booking({ name, cat, amount, date: month(app.today, -n, 1) })
        for (let n = 0; n < 12; n++) {
          buy(n, 'Testladen', 'Kleidung', -5000)
          if (n !== 3) buy(n, 'Bäckerei Muster', 'Lebensmittel', -1000 - 200 * n)
        }
        buy(2, 'Cafe Muster', 'Restaurants', -400)
        buy(2, 'Pizzeria Muster', 'Restaurants', -2100)
        buy(0, 'Testarchiv', 'Futter & Tierbedarf', -900)
        prepare(app.data)
        render()`,
      )
      const openCategory = (name) =>
        page(
          "[...document.querySelectorAll('[data-act^=compareCategory-]')]" +
            '.find((el) => el.innerText.includes(' +
            JSON.stringify(name) +
            ')).click()',
        )
      const shown = () =>
        page(`
        const window = document.querySelector('dialog')
        // While it opens, the window still moves.
        await Promise.all(window.getAnimations().map((animation) => animation.finished))
        const text = (el) => el.innerText.replace(/\\s+/g, ' ')
        return {
          detail: text(window.querySelector('.columnDetail')).replace(/^\\S+ \\d+: /, ''),
          parts: [...window.querySelectorAll('.compareRow')].map(text),
          links: [...window.querySelectorAll('.link')].map(text),
          top: window.querySelector('.columns').getBoundingClientRect().top,
        }`)
      const column = (n) => 'dialog .columns button:nth-last-of-type(' + (n + 1) + ')'
      const all = (n) => 'Alle Buchungen anzeigen (' + n + ')'
      await openCategory('Essen & Trinken')
      const { top } = await shown()
      const now = {
        detail: '10,00 € · 1 Buchung',
        parts: ['Lebensmittel Sonst 16 € 10,00 €'],
        links: [all(1), 'Budget festlegen'],
        top,
      }
      assert.deepEqual(await shown(), now)
      for (const [n, state] of [
        [1, { detail: '12,00 € · 1 Buchung', parts: ['Lebensmittel Sonst 19 € 12,00 €'] }],
        [
          3,
          {
            detail: '0,00 € · 0 Buchungen',
            parts: ['Lebensmittel Sonst 23 € 0,00 €'],
            links: ['Budget festlegen'],
          },
        ],
        [0, {}],
        [
          2,
          {
            detail: '39,00 € · 3 Buchungen',
            parts: ['Restaurants 25,00 €', 'Lebensmittel Sonst 21 € 14,00 €'],
            links: [all(3), 'Budget festlegen'],
          },
        ],
      ]) {
        await click(column(n))
        assert.deepEqual(await shown(), { ...now, ...state }, n + ' months ago')
      }

      // Both ways to the bookings lead to those of the chosen month.
      const list = () =>
        page(`
        return [
          document.querySelector('.expenseFilter span').innerText,
          ...[...document.querySelectorAll('#results .row b')].map((el) => el.innerText),
        ].map((line) => line.replace(/\\s+/g, ' '))`)
      const period = await page(
        withBookings + "return date(month(app.today, -2, 1), { month: 'long', year: 'numeric' })",
      )
      const back = '.expenseFilter [data-act="goto-spending"]'
      await click('dialog .categoryPeriod .link')
      const [title, ...amounts] = await list()
      assert.equal(title, 'Essen & Trinken · ' + period + ' · 39,00 €')
      assert.deepEqual(amounts.sort(), ['-14,00 €', '-21,00 €', '-4,00 €'])
      await click(back)
      await openCategory('Essen & Trinken')
      assert.deepEqual(await shown(), now)
      await click(column(2))
      await click('dialog .compareRow')
      assert.deepEqual((await list())[0], 'Restaurants · ' + period + ' · 25,00 €')
      await click(back)

      // Without any spending only the budget is left.
      await openCategory('Haustier')
      await click(column(1))
      assert.deepEqual(await shown(), {
        detail: '0,00 € · 0 Buchungen',
        parts: [],
        links: ['Budget festlegen'],
        top,
      })
      assert.deepEqual(errors, [])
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

    const next = '.signinForm > .primary'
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
      // The filters name the account and the category they are set to.
      const filters = await page(`
        const { app } = await import('/ui/state.mjs')
        const { render } = await import('/ui/render.mjs')
        const filter = Object.keys(app.data.labels).find((name) => name.includes('<img'))
        Object.assign(app, { accountFilter: 'evil', filter })
        render()
        const names = [...document.querySelectorAll('.filter.used .pick > :is(span, button)')]
        Object.assign(app, { accountFilter: '', filter: '' })
        return names.map((el) => el.innerText.includes('<img'))`)
      assert.deepEqual(filters, [true, true])
      assert.equal(await clean(), true, 'filters')
      await open('transactions')
      // Both sides, the number and the purpose, which the second one repeats.
      for (const [kind, count] of [
        ['hold', 4],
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
        // The symbol and the name.
        const category = await text('dialog .txCategory .catPick')
        assert.equal(category.split('"><i').length - 1, 2, category)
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
