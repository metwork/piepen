// Contracts in their list and what Piepen asks about them.
import assert from 'node:assert/strict'
import { sleep } from './firefox.mjs'
import { message, saving, spaced, uiTest, withBookings, withContracts } from './ui-app.mjs'

uiTest(
  'the list of contracts',
  async ({ page, click, keys, open, errors, text, until, visible, bookingTest }) => {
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

    // What the review page asks, for example "Vorschläge: Testdienst, Testladen".
    const reviewed = () =>
      page(`
      const name = (line) => line.querySelector('span:nth-child(2)').firstChild.textContent
      return [...document.querySelectorAll('main section')].map((section) => {
        const names = [...section.querySelectorAll('.contract')].map(name).sort()
        return (section.querySelector('h2') ?? section).innerText + (names.length ? ': ' + names.join(', ') : '')
      })`)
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

    await bookingTest('a suggestion beside contracts is only about its own payments', async () => {
      await page(
        withBookings +
          `
        Object.assign(app.data, { rows: [], plans: {}, cycles: {} })
        const pay = (amount, date) => booking({ name: 'Musterwerk', amount, date })
        for (let i = 0; i < 6; i++) {
          pay(-10500, month(day(app.today, -2), -i))
          pay(-2000, month(day(app.today, -12), -i))
        }
        pay(-15900, day(app.today, -1))
        for (const n of [70, 110]) pay(-15500, day(app.today, -n))
        prepare(app.data)
        window.before = structuredClone(app.data)`,
      )
      const ask = async () => {
        await page(
          withBookings +
            "app.data = structuredClone(window.before); location.hash = 'review'; render()",
        )
        assert.deepEqual(await reviewed(), [
          'Vorschläge: Musterwerk',
          'Schon eingeplant: Musterwerk, Musterwerk',
        ])
      }
      // Each contract with its name, its amount, whether it is confirmed and how many payments it has.
      const contracts = () =>
        page(
          withBookings +
            `
          const list = app.active.map((c) => [c.name, c.amount, c.manual, c.rows.length])
          return list.sort((a, b) => a[1] - b[1])`,
        )
      const others = [-10500, -2000].map((amount) => ['Musterwerk', amount, false, 6])
      await ask()
      await click('main [data-act="confirmListed-2"]')
      await until(message, /^Vertrag bestätigt/)
      assert.deepEqual(await contracts(), [['Musterwerk', -15900, true, 3], ...others])
      assert.deepEqual(await reviewed(), ['Schon eingeplant: Musterwerk, Musterwerk'])

      await ask()
      await click('main [data-act="rejectListed-2"]')
      await until(message, /^Kein Vertrag/)
      assert.deepEqual(await contracts(), others)
      assert.deepEqual(await reviewed(), ['Schon eingeplant: Musterwerk, Musterwerk'])

      // Its window shows what saving leads to, also after a look at one of the bookings.
      await ask()
      await click('main [data-act="plan-2"]')
      const steps = await page(
        withContracts +
          `
        const seen = () => [header()[2], states()[0], q('[name=interval]').value]
        const steps = [seen()]
        set('interval', '1')
        steps.push(seen(), header()[1])
        q('.contractBookings [data-pay^="open-"]').click()
        q('dialog [name=memo]').value = 'Notiz'
        q('dialog form').requestSubmit()
        while (!q('.contractBookings')) await new Promise((done) => setTimeout(done, 5))
        steps.push(seen())
        drop(2)
        press('rename')
        set('title', 'Mein Vertrag')
        steps.push(seen(), header()[0])
        return steps`,
      )
      const next = steps.splice(2, 1)[0]
      assert.match(next, /^Nächste Zahlung/)
      const amount = '-159,00\u00a0€'
      assert.deepEqual(steps, [
        [amount, { kept: 3 }, '2'],
        [amount, { kept: 3 }, '1'],
        [amount, { kept: 3 }, '1'],
        [amount, { kept: 2, removed: 1 }, '1'],
        'Mein Vertrag',
      ])
      await click('[data-act=confirmPlan]')
      await until(message, /^Vertrag gespeichert/)
      assert.deepEqual(await contracts(), [['Mein Vertrag', -15900, true, 2], ...others])
      const loose = await page(
        withBookings +
          'return app.data.rows.filter((r) => r.contractId === "none").map((r) => r.amount)',
      )
      assert.deepEqual(loose, [-15500])

      await ask()
      await click('main [data-act="plan-2"]')
      await click('[data-act=rejectPlan]')
      await until(message, /^Kein Vertrag/)
      assert.deepEqual(await contracts(), others)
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
  },
)
