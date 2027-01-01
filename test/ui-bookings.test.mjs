// The window of a booking, what stands in it and the filter of the list by amount.
import assert from 'node:assert/strict'
import { sleep } from './firefox.mjs'
import {
  category,
  mainDialog,
  saving,
  spaced,
  uiTest,
  withBookings,
  withContracts,
  windowMessage,
  withPayPal,
  withPurchases,
} from './ui-app.mjs'

uiTest(
  'the window of a booking',
  async ({
    t,
    page,
    click,
    pointer,
    keys,
    open,
    resize,
    errors,
    text,
    until,
    visible,
    chosen,
    bankTest,
    bookingTest,
    chooseCategory,
  }) => {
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

    await bookingTest('a possible single transfer can be confirmed or dismissed', async () => {
      await page(
        withBookings +
          `
        app.data.ownerNames=['Alex Beispiel']
        for(const amount of [31415, -15264]) booking({name:'Alex Beispiel', amount, peer:'unknown'})
        prepare(app.data)
        render()
      `,
      )
      await click('[data-fold=transfers] > summary')
      assert.equal(await page("return document.querySelectorAll('.pairSide').length"), 2)
      await click('[data-act="confirmPair-0"]')
      await sleep(600)
      await click('[data-act="rejectPair-0"]')
      assert.deepEqual(
        await page(
          withBookings +
            "return app.data.rows.filter(r=>r.peer==='unknown').map(r=>[r.transfer,r.noTransfer])",
        ),
        [
          [true, false],
          [false, true],
        ],
      )
      assert.equal(await text('[data-fold=transfers]'), null)
      await page(withBookings + "app.folds.delete('transfers')")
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
        reserved: [...from, 'An: Testladen', 'Vormerkung: Seit ' + yesterday],
        pending: [
          ...from,
          'An: Testladen\n' + number,
          'Zweck: Rechnung 118',
          'Buchung: Voraussichtlich ' + today,
        ],
      })
      assert.deepEqual(errors, [])
    })

    await bookingTest('a text of the bank names the payee and stays the purpose', async () => {
      const note = 'CARTE 12/03/26 TESTPAPETERIE CB*1234'
      const shown = await page(
        withBookings +
          `
        const text = { name: ${JSON.stringify(note)}, note: ${JSON.stringify(note)} }
        const read = () => [q('dialog .txSummary strong').textContent, ...facts()]
        show(booking(text))
        const booked = read()
        const titles = [...document.querySelectorAll('#results .row span:nth-child(2)')]
        const listed = titles.map((el) => el.firstChild.textContent)
        hold(text)
        q('dialog').close()
        prepare(app.data)
        pendingDialog(0)
        return { booked, listed, pending: read() }`,
      )
      const name = 'TESTPAPETERIE'
      const facts = ['Von: Girokonto', 'An: ' + name, 'Zweck: ' + note]
      assert.ok(shown.listed.includes(name))
      assert.deepEqual(shown.booked, [name, ...facts])
      assert.equal(shown.pending[0], name)
      for (const fact of facts) assert.ok(shown.pending.includes(fact), fact)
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

    await bookingTest('the button to save only comes with a new note or contract', async () => {
      const reopen = () =>
        page(withBookings + "show(app.data.rows.find((r) => r.name === 'Testladen'))")
      await page(withBookings + "show(booking({ note: 'Kauf' }))")
      for (const fold of ['.txContractBox', '.txMore']) await click(fold + ' > summary')
      await click('.txBars [data-detail]')
      assert.equal(await visible(saving), false, 'looking around changes nothing')
      assert.equal(await visible('.txPair'), false, 'no transfer, no other side')
      await chosen('[name=assignment]', 'none')
      assert.equal(await visible(saving), true)
      // A switch saves right away, and everything else along with it.
      await click('input[name=transfer]')
      await until(windowMessage, /^Buchung gespeichert/)
      assert.deepEqual([await visible(saving), await visible('.txPair')], [false, true])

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

      // Both ways lead back to the window as it was left.
      for (const way of [line, back]) {
        await click(line)
        assert.deepEqual(await state(), ['+123,00 €', '', 'Umbuchung'])
        assert.match(await text(line), /^Gegenbuchung\nGirokonto\n/)
        assert.equal(await text(back), 'Zurück zur Buchung')
        await click(way)
        assert.deepEqual(await state(), ['-123,00 €', 'Für Lena', 'Umbuchung'])
        assert.deepEqual([await visible(back), await visible(saving)], [false, true])
      }

      // Once something is saved there, this window is built anew. Only the note is still typed.
      await click(line)
      await chooseCategory('drogerie')
      await until(windowMessage, /^Buchung gespeichert/)
      assert.deepEqual(await state(), ['+123,00 €', '', 'Drogerie'])
      await click(back)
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

    const next = '.signinForm > .primary'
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

    // The bar above the bookings, the amounts it leaves over and the window of the filter by amount.
    const withAmounts =
      withBookings +
      withPurchases +
      `
      const { clearFilters } = await import('/ui/transactions.mjs')
      const listed = () => [...document.querySelectorAll('#results .row b')].map((el) => el.innerText)
      // What each filter says, with a cross if it can be removed, and what they leave over.
      const bar = () =>
        [...document.querySelectorAll('.filter')].map(
          (el) =>
            el.querySelector('.pick > :is(span, button)').innerText.trim() +
            (el.querySelector(':scope > button') ? ' ×' : ''),
        )
      const total = () => q('.found span')?.innerText ?? ''
      const field = () => bar()[2]
      const result = () => [field(), total(), ...listed()]
      const choose = (kind) => q('dialog [name=kind][value="' + kind + '"]').click()
      const chosen = () => {
        const { direction, kind, from, to } = q('dialog form').elements
        const amounts = [from, to].filter((x) => x.checkVisibility()).map((x) => x.value)
        return [direction.value, kind.value, ...amounts]
      }
      const filterBy = (direction, kind, ...amounts) => {
        q('[data-act=amountFilter]').click()
        const { elements } = q('dialog form')
        elements.direction.value = direction
        choose(kind)
        for (const [i, amount] of amounts.entries()) elements[['from', 'to'][i]].value = amount
        q('dialog form').requestSubmit()
        return result()
      }
      `
    await bookingTest('the list can be narrowed to an amount', async () => {
      await page(
        withAmounts +
          `
        noBookings()
        hold({ name: 'Musterwerk', amount: -8000 })
        q('dialog').close()
        for (const [i, amount] of [-2000, -5000, -5001, 5000, 12000].entries())
          booking({ amount, date: day(app.today, -i), name: i % 2 ? 'Testladen' : 'Musterwerk' })
        prepare(app.data)
        render()`,
      )
      const all = ['-80,00 €', '-20,00 €', '-50,00 €', '-50,01 €', '+50,00 €', '+120,00 €']
      const [hold, ...booked] = all
      const seen = async (code) => spaced(await page(withAmounts + code))
      const active = () => page('return document.activeElement.name')
      assert.deepEqual(await seen('return result()'), ['Betrag', '', ...all])

      // A tap on a line leads straight to its amount. The arrow keys stay on the lines.
      await click('[data-act=amountFilter]')
      assert.equal(await text('dialog h2'), 'Nach Betrag filtern')
      assert.deepEqual(await seen('return chosen()'), ['', ''])
      await click('.amountKinds > label:nth-child(2)')
      assert.equal(await active(), 'from')
      await page("document.querySelector('[name=kind]:checked').focus()")
      await keys('\uE015')
      assert.equal(await active(), 'kind')
      assert.deepEqual(await seen('return chosen()'), ['', 'between', '', ''])
      await keys('\uE015\uE00450\uE007')
      const above = ['Höher als 50,00 € ×', '3 Buchungen · -10,01 €', hold, '-50,01 €', '+120,00 €']
      assert.deepEqual(await seen('return result()'), above)

      const found = await seen(`return {
        exact: filterBy('', 'exact', '50'),
        between: filterBy('', 'between', '50', '20,00'),
        below: filterBy('out', 'below', '50,00'),
        spending: filterBy('out', ''),
        income: filterBy('in', ''),
        none: filterBy('', ''),
      }`)
      assert.deepEqual(found, {
        exact: ['50,00 € ×', '2 Buchungen · 0,00 €', '-50,00 €', '+50,00 €'],
        between: [
          '20,00 € – 50,00 € ×',
          '3 Buchungen · -20,00 €',
          ...['-20,00 €', '-50,00 €', '+50,00 €'],
        ],
        below: ['Niedriger als 50,00 € Ausgaben ×', '1 Buchung · -20,00 €', '-20,00 €'],
        spending: ['Ausgaben ×', '4 Buchungen · -200,01 €', hold, ...booked.slice(0, 3)],
        income: ['Einnahmen ×', '2 Buchungen · +170,00 €', ...booked.slice(3)],
        none: ['Betrag', '', ...all],
      })

      // The window opens with what is set. What it cannot read stays in it.
      const again = await seen(`
        filterBy('out', 'between', '20', '1.250,50')
        q('[data-act=amountFilter]').click()
        const before = chosen()
        const { from, to } = q('dialog form').elements
        const names = [from.ariaLabel, to.ariaLabel]
        const refused = ['', 'viel'].map((value) => {
          from.value = value
          q('dialog form').requestSubmit()
          return [q('dialog').open, from.validity.valid, q('dialog [role=alert]').textContent]
        })
        q('dialog').close()
        return { before, names, refused, after: field() }`)
      assert.deepEqual(again, {
        before: ['out', 'between', '20', '1250,50'],
        names: ['Niedrigster Betrag', 'Höchster Betrag'],
        refused: [
          [true, false, ''],
          [true, true, 'Ungültiger Betrag'],
        ],
        after: '20,00 € – 1.250,50 € Ausgaben ×',
      })

      const together = await seen(`
        app.query = 'testladen'
        app.accountFilter = 'main'
        app.rowLimit = 150
        const both = [...filterBy('out', 'above', '30'), app.rowLimit]
        app.accountFilter = 'savings'
        render()
        const none = result()
        app.accountFilter = 'main'
        app.hidden = true
        render()
        q('[data-act=amountFilter]').click()
        const typed = getComputedStyle(q('dialog [name=from]')).webkitTextSecurity
        const hidden = [field(), typed]
        q('dialog').close()
        app.hidden = false
        clearFilters()
        render()
        return { both, none, hidden, reset: result() }`)
      assert.deepEqual(together, {
        both: ['Höher als 30,00 € Ausgaben ×', '1 Buchung · -50,00 €', '-50,00 €', 50],
        none: ['Höher als 30,00 € Ausgaben ×', '0 Buchungen'],
        hidden: ['Höher als •••• € Ausgaben ×', 'disc'],
        reset: ['Betrag', '', ...all],
      })
      assert.deepEqual(errors, [])
    })

    await bookingTest('a filter shows what it is set to and can be removed', async () => {
      const seen = async (code = '') =>
        spaced(await page(withAmounts + code + '\nreturn [...bar(), total()]'))
      const focused = () =>
        page(`
        const { id, dataset } = document.activeElement
        return id || dataset.act || ''`)
      await seen(`
        noBookings()
        booking({ amount: -2000, cat: 'Restaurants' })
        booking({ amount: -3000, cat: 'Lebensmittel', account: 'savings' })
        booking({ amount: -500, cat: 'Restaurants', name: 'Musterwerk' })
        prepare(app.data)
        render()`)
      assert.deepEqual(await seen(), ['Konto', 'Kategorie', 'Betrag', ''])

      // The list of accounts lies over the name. An account alone gets no total, because that is not
      // its balance.
      const under = await page(`
        const { x, y, width, height } = document.querySelector('.filter').getBoundingClientRect()
        const { id, ariaLabel } = document.elementFromPoint(x + width / 2, y + height / 2)
        return [id, ariaLabel]`)
      assert.deepEqual(under, ['accountFilter', 'Konto'])
      await click('#query')
      await keys('\uE004\uE015')
      assert.deepEqual(await seen(), ['Tägliche Konten ×', 'Kategorie', 'Betrag', '2 Buchungen'])
      await click('#query')
      await keys('testladen')
      assert.equal((await seen())[3], '1 Buchung · -20,00 €')
      await click('.filter:nth-child(2)')
      await keys('restaur\uE007')
      const three = await seen("filterBy('out', '')")
      const spent = '1 Buchung · -20,00 €'
      assert.deepEqual(three, ['Tägliche Konten ×', 'Restaurants ×', 'Ausgaben ×', spent])

      // With the keyboard the field keeps the focus. A tap must not open the list of accounts.
      await click('#query')
      await keys('\uE004\uE004\uE004\uE004\uE007')
      assert.deepEqual(await seen(), ['Tägliche Konten ×', 'Kategorie', 'Ausgaben ×', spent])
      assert.equal(await focused(), 'pickCategory')
      await click('.filter > button')
      assert.deepEqual(await seen(), ['Konto', 'Kategorie', 'Ausgaben ×', '2 Buchungen · -50,00 €'])
      assert.equal(await focused(), '')

      // All at once, but not what was typed. An account can be gone by now.
      await page(
        withAmounts + "Object.assign(app, { accountFilter: 'gone', rowLimit: 150 })\nrender()",
      )
      assert.deepEqual(await seen(), ['Konto ×', 'Kategorie', 'Ausgaben ×', '0 Buchungen'])
      await click('.found .link')
      assert.deepEqual(await seen(), ['Konto', 'Kategorie', 'Betrag', ''])
      const left = await page(withAmounts + "return [q('#query').value, app.rowLimit, ...listed()]")
      assert.deepEqual(spaced(left), ['testladen', 50, '-20,00 €', '-30,00 €'])

      // The list of a merchant has a line of its own, whose button takes back everything.
      const own = await page(
        withAmounts +
          `
        const { payeeName } = await import('/shared/engine.mjs')
        const seen = () => [q('.expenseFilter span')?.innerText ?? '', total(), ...bar()]
        const shop = payeeName(app.data.rows.find((r) => r.name === 'Testladen'), app.data)
        Object.assign(app, { merchantFilter: shop, filter: 'Restaurants' })
        render()
        const before = seen()
        q('.expenseFilter .link').click()
        return { before, after: seen() }`,
      )
      assert.deepEqual(own, {
        before: ['Testladen · 1', '', 'Konto', 'Restaurants ×', 'Betrag'],
        after: ['', '', 'Konto', 'Kategorie', 'Betrag'],
      })
      assert.deepEqual(errors, [])
    })

    await bookingTest('the filters fit on every phone', async () => {
      try {
        for (const width of [320, 375, 390]) {
          await resize(width, 640)
          const shown = await page(
            withAmounts +
              `
            const boxes = (selector) =>
              [...document.querySelectorAll(selector)].map((el) => el.getBoundingClientRect())
            const inside = () => {
              const [{ left, right }] = boxes('.filterBar')
              return boxes('.find, .filter').every((x) => x.left >= left && x.right <= right + 0.5)
            }
            const rest = [inside(), new Set(boxes('.filter').map((x) => x.top)).size]
            app.data.accounts[0].name = 'Gemeinschaftskonto der ganzen Familie Muster'
            Object.assign(app, {
              accountFilter: 'main',
              filter: 'Internet & Telefon',
              amountFilter: { direction: 'out', kind: 'between', from: 125050, to: 1250050 },
            })
            render()
            const crosses = [...document.querySelectorAll('.filter > button')].map((el) => {
              const { left, top, width, height } = el.getBoundingClientRect()
              const hit = document.elementFromPoint(left + 1, top + height / 2).closest('button')
              return hit === el && width >= 34 && height >= 40
            })
            // An iPhone zooms in on smaller type.
            const type = ['#query', '#accountFilter'].map((id) => getComputedStyle(q(id)).fontSize)
            return { rest, used: inside(), crosses, type }`,
          )
          const [fits, lines] = shown.rest
          assert.ok(fits && lines <= (width < 375 ? 2 : 1), width + 'px: ' + shown.rest)
          assert.deepEqual(
            { used: shown.used, crosses: shown.crosses, type: shown.type },
            { used: true, crosses: [true, true, true], type: ['16px', '16px'] },
            width + 'px',
          )
          await page(withAmounts + 'clearFilters()\nrender()')
        }
      } finally {
        await resize()
      }
    })

    await bookingTest('the window of the filter by amount fits on every phone', async () => {
      try {
        for (const width of [320, 375, 390]) {
          await resize(width, 640)
          const window = await page(
            withAmounts +
              `
            q('[data-act=amountFilter]').click()
            await Promise.all(q('dialog').getAnimations().map((a) => a.finished))
            choose('between')
            const { from, to } = q('dialog form').elements
            from.value = to.value = '1250,50'
            const edge = (selector) => q(selector).getBoundingClientRect()
            return {
              wide: q('dialog').scrollWidth > q('dialog').clientWidth,
              cut: [from, to].some((x) => x.scrollWidth > x.clientWidth),
              inside: edge('.amountKinds').right <= edge('dialog form').right,
              high: edge('dialog').bottom > 540,
            }`,
          )
          assert.deepEqual(
            window,
            { wide: false, cut: false, inside: true, high: false },
            width + 'px',
          )
          await page("document.querySelector('dialog').close()")
        }
      } finally {
        await resize()
      }
    })
  },
)
