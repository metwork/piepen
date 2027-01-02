// Which bookings follow when one of them gets another category.
import assert from 'node:assert/strict'
import {
  category,
  mainDialog,
  saving,
  spaced,
  uiTest,
  withBookings,
  withFollowers,
  withPayPal,
  withPerson,
} from './ui-app.mjs'

uiTest(
  'categories of bookings',
  async ({
    t,
    page,
    click,
    keys,
    open,
    errors,
    text,
    visible,
    resize,
    chosen,
    bookingTest,
    chooseCategory,
    chooseAutomatic,
  }) => {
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

    await bookingTest('the word that led to a category is not broken on a phone', async () => {
      await resize(360, 640)
      try {
        const found = await page(
          withBookings +
            `
          const word = 'Kapitalertragsteuer'
          show(booking({ name: word + ' aus EUR 80,00 Habenzins per 29.12.2026' }))
          const hint = q('#txSource').firstChild
          const range = document.createRange()
          range.setStart(hint, hint.data.indexOf(word))
          range.setEnd(hint, hint.data.indexOf(word) + word.length)
          return [hint.data, range.getClientRects().length]`,
        )
        assert.deepEqual(found, ['Erkannt an „Kapitalertragsteuer“', 1])
        assert.equal(await visible('.acceptCategory'), true)
      } finally {
        await resize()
      }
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

    await bookingTest('the refunds of other shops do not follow a new category', async () => {
      const seen = await page(
        withFollowers +
          `
        for (const days of [30, 20]) {
          const note = 'Bestellung 4711' + days
          booking({ name: 'Zalando', note, date: day(app.today, -days) })
          booking({ name: 'Zalando', note: 'Erstattung ' + note, amount: 1000, date: day(app.today, 2 - days) })
        }
        const r = booking({ amount: -900 })
        prepare(app.data)
        show(r)
        const confirming = state()[2]
        return [app.data.refunds.size, confirming, choose('cat', 'Drogerie')[2]]`,
      )
      assert.deepEqual(seen, [2, '', 'von Testladen\nAlle künftigen'])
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
      const open = async (count, term) => {
        await page(
          withBookings +
            `
          app.data.rows = app.data.rows.filter((r) => r.name !== 'Testladen')
          for (let i = 0; i <= ${count}; i++) booking({ date: day(app.today, -i), amount: -1000 - 10 * i })
          show(app.data.rows.find((r) => r.name === 'Testladen'))`,
        )
        await chooseCategory(term)
        await click('.txReach')
      }
      const shown = () =>
        page(`
        const lines = [...document.querySelector('.followerList').children]
        return [lines.filter((x) => x.matches('label')).length, lines.at(-1).textContent.slice(0, 9)]`)
      await open(70, 'restaurants')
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
      await open(10, 'drogerie')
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
        const read = () => [...state().slice(0, 2), lines()]
        const seen = [read()]
        // It can be a little more than usual. A much smaller amount belongs to no contract.
        for (const amount of [54000, 1700]) {
          hold({ name: person, amount })
          render()
          pendingDialog(0)
          seen.push(read())
        }
        // Another one goes to the contract, so the payment follows it.
        hold({ name: person, amount: 50000 })
        render()
        pendingDialog(0)
        seen.push(choose('cat', 'Mieteinnahmen'))
        q('dialog form').requestSubmit()
        await closed()
        pendingDialog(0)
        seen.push(read(), plans(), app.data.pendingChoices)
        return seen`,
      )
      const line = (cat) => cat + ' · Vorgemerkt · Girokonto'
      const agreed = (cat) => [cat, 'Kategorie des Vertrags', line(cat)]
      assert.deepEqual(shown, [
        agreed('Miete'),
        agreed('Miete'),
        ['Einnahmen', 'Keine passende Regel gefunden', line('Einnahmen')],
        ['Mieteinnahmen', '', 'dieses Vertrags\n6 weitere und alle künftigen'],
        agreed('Mieteinnahmen'),
        [{ cat: 'Mieteinnahmen' }],
        [],
      ])
      assert.deepEqual(errors, [])
    })

    await bookingTest('a pending payment can get a category before it is booked', async () => {
      const shown = await page(
        withFollowers +
          `
        // Some banks only put "VISA" in front once a payment is booked.
        const shop = 'VISA TESTFIRMA 1234'
        for (const days of [3, 9]) booking({ name: shop, date: day(app.today, -days) })
        prepare(app.data)
        const button = () => !q('dialog form > .primary').hidden
        const line = () =>
          [...document.querySelectorAll('main .row')]
            .map((row) => row.innerText)
            .find((text) => text.includes('Testfirma 5678'))
            .split('\\n')[2]
        const saved = async () => {
          while (q('dialog[open]')) await new Promise((done) => setTimeout(done, 20))
          return [line(), found(shop), app.data.pendingChoices.map((r) => r.cat)]
        }
        const seen = {}
        hold({ name: 'Testfirma 5678', amount: -2500 })
        seen.first = [...state(), button()]
        // Only a booking can be marked as a transfer.
        q('dialog .catPick button').click()
        seen.offered = ['Geschenke', 'Umbuchung'].map((x) => !!q('.catPicker [data-cat=' + x + ']'))
        q('.catPicker').close()
        seen.chosen = [...choose('cat', 'Geschenke'), button()]
        q('button.txReach').click()
        q('.followerList input').click()
        q('dialog form').requestSubmit()
        seen.saved = await saved()
        pendingDialog(0)
        seen.again = [...state(), button()]
        choose('cat', '')
        q('dialog form').requestSubmit()
        seen.automatic = await saved()
        pendingDialog(0)
        press('acceptCategory')
        seen.confirmed = await saved()
        return seen`,
      )
      const reach = '\n2 weitere und alle künftigen'
      const confirm = 'Auch andere von Testfirma 5678 bestätigen' + reach
      const [gift, other] = ['Geschenke', 'Sonstiges'].map((x) => x + ' · Vorgemerkt · Girokonto')
      assert.deepEqual(shown, {
        first: ['Sonstiges', 'Keine passende Regel gefunden', confirm, false],
        offered: [true, false],
        chosen: ['Geschenke', '', 'von Testfirma 5678' + reach, false],
        saved: [gift, 'Sonstiges?,Geschenke', ['Geschenke']],
        again: ['Geschenke', '', '', false],
        automatic: [other, 'Sonstiges?,Sonstiges?', []],
        confirmed: [other, 'Sonstiges?,Sonstiges', ['Sonstiges']],
      })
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
  },
)
