// What is chosen in a window is saved right away, while it stays open.
import assert from 'node:assert/strict'
import {
  category,
  mainDialog,
  saving,
  spaced,
  uiTest,
  windowMessage,
  withBanks,
  withFollowers,
} from './ui-app.mjs'

// The saved data as text. What the model adds and empty values say nothing about a choice.
const withSaved =
  withFollowers +
  `
  const savedNow = () =>
    JSON.stringify(app.data, (key, value) => (['ml', 'mlStats'].includes(key) || !value ? undefined : value))
  // A choice is saved in its turn, right after it was made.
  const turn = () => new Promise((done) => setTimeout(done))
  const choice = async (name, value) => {
    choose(name, value)
    await turn()
  }
  const flip = async (name) => {
    q('[name=' + name + ']').click()
    await turn()
  }
  // Chooses a category in another window, like somebody who uses the picker.
  const pick = async (name, cat) => {
    q('[data-for=' + name + ']').click()
    q('.catPicker [data-cat="' + cat + '"]').click()
    await turn()
  }
  const picked = () => q('dialog:not(.catPicker) .catPick button span').firstChild.data
  const button = () => !q('dialog form > .primary').hidden
  const title = () => q('dialog h2').innerText
  const said = () => q('dialog .settingsFeedback').innerText
`
// The same with a bank whose server takes a change only if it belongs to the current version.
const onServer = (steps) =>
  withSaved +
  '{' +
  withBanks +
  `
  const connected = () => {
    bank('Nordbank')
    connect()
    const { server } = window
    Object.assign(server, { saves: 0, state: JSON.parse(JSON.stringify(app.data)) })
    server.answers.save = async ({ version, state }) => {
      await server.wait
      if (version !== server.version) return { error: 'Die Daten haben sich geändert.', status: 409 }
      Object.assign(server, { state, saves: server.saves + 1 })
      return { version: ++server.version }
    }
    return server
  }
  // Another device saves something in the meantime.
  const elsewhere = (change) => {
    window.server.state = structuredClone(window.server.state)
    change(window.server.state)
    window.server.version++
  }
  const saved = async () => {
    await turn()
    while (app.saving) await turn()
  }
  // A save that takes until it is released, or that fails then.
  const slowly = (fails) => {
    const { server } = window
    server.works ??= server.answers.save
    server.wait = new Promise((done) => (server.release = done))
    server.answers.save = async (args) => {
      if (!fails) return server.works(args)
      await server.wait
      return { status: 500, error: 'Im Moment nicht.' }
    }
  }
` +
  steps +
  '}'

uiTest(
  'choices that are saved right away',
  async ({
    page,
    click,
    errors,
    text,
    until,
    visible,
    keys,
    open,
    bankTest,
    bookingTest,
    chooseCategory,
    chooseAutomatic,
  }) => {
    await bookingTest('a new category is saved as soon as it is chosen', async () => {
      await page(
        withSaved +
          `
        for (const days of [9, 3]) booking({ date: day(app.today, -days) })
        show(booking())
        window.before = savedNow()`,
      )
      const now = () =>
        page(withSaved + "return [found('Testladen'), rules(), document.activeElement.dataset.act]")
      const all = (cat) => [[cat, cat, cat].join(), { testladen: cat }, 'pickCategory']
      await chooseCategory('restaurants')
      await until(windowMessage, /^Buchung gespeichert · Demo$/)
      assert.deepEqual(await now(), all('Restaurants'))
      assert.deepEqual([await visible(mainDialog), await visible(saving)], [true, false])
      const usable = await page(`
        const message = document.querySelector('dialog .settingsFeedback')
        const { x, y, width, height } = message.getBoundingClientRect()
        return document.elementFromPoint(x + width / 2, y + height / 2) !== message`)
      assert.ok(usable, 'what the message covers can still be used')
      assert.match(await text('main .row small'), /^Restaurants · /, 'also in the list behind')

      // Another one takes its place, and nothing is left of the first.
      await chooseCategory('drogerie')
      assert.deepEqual(await now(), all('Drogerie'))
      assert.match(await chooseAutomatic(), /^Sonstiges \(automatisch\)$/)
      assert.equal(await page(withSaved + 'return savedNow() === window.before'), true)
      assert.deepEqual(
        [await text(category), await visible('.acceptCategory')],
        ['Sonstiges', true],
      )
      await click('dialog [data-act=close]')
      assert.deepEqual(errors, [])
    })

    await bookingTest('who follows a new category is saved right away as well', async () => {
      const steps = await page(
        withSaved +
          `
        for (const days of [9, 3]) booking({ date: day(app.today, -days) })
        // A rule from an earlier choice.
        app.data.tags.testladen = 'Kleidung'
        show(booking())
        const before = savedNow()
        const rule = () => app.data.tags.testladen
        const now = () => [found('Testladen'), rule(), q('button.txReach').innerText]
        const steps = {}
        await choice('cat', 'Geschenke')
        steps.all = now()
        await flip('remember')
        steps.none = now()
        await flip('remember')
        q('button.txReach').click()
        const lines = () => [...document.querySelectorAll('.follower')]
        const other = lines()[1]
        other.querySelector('input').click()
        await turn()
        steps.one = [...now(), other.innerText.split('\\n').at(-1)]
        await choice('cat', 'Drogerie')
        steps.other = now()
        lines()[1].querySelector('input').click()
        await turn()
        steps.again = now()
        await choice('cat', '')
        steps.back = [...now(), savedNow() === before]
        // Before a choice the switch belongs to the button that confirms the automatic category.
        q('dialog').close()
        show(booking({ name: 'Testarchiv' }))
        const { data } = app
        await flip('remember')
        steps.untouched = [!q('.acceptCategory').hidden, app.data === data]
        return steps`,
      )
      const two = '2 weitere und alle künftigen'
      const one = '1 weitere und alle künftigen'
      assert.deepEqual(steps, {
        all: ['Geschenke,Geschenke,Geschenke', 'Geschenke', two],
        none: ['Geschenke,Kleidung,Kleidung', 'Kleidung', 'Nur diese Buchung'],
        one: ['Geschenke,Geschenke,Kleidung', 'Geschenke', one, 'Bleibt in Kleidung'],
        other: ['Drogerie,Drogerie,Kleidung', 'Drogerie', one],
        again: ['Drogerie,Drogerie,Drogerie', 'Drogerie', two],
        back: ['Kleidung,Kleidung,Kleidung', 'Kleidung', 'Alle künftigen', true],
        untouched: [true, true],
      })
      assert.deepEqual(errors, [])
    })

    await bookingTest('a category for a whole contract can be taken back', async () => {
      const steps = await page(
        withSaved +
          `
        addPerson()
        show(rents()[0])
        const before = savedNow()
        const now = () => [listed(), plans()]
        const steps = {}
        await choice('cat', 'Miete')
        steps.all = now()
        await flip('remember')
        steps.alone = now()
        await flip('remember')
        steps.again = now()
        await choice('cat', '')
        steps.back = savedNow() === before
        return steps`,
      )
      const all = [{ Miete: 6, Einnahmen: 2, Sonstiges: 1 }, [{ cat: 'Miete' }]]
      assert.deepEqual(steps, {
        all,
        alone: [{ Miete: 1, Einnahmen: 7, Sonstiges: 1 }, []],
        again: all,
        back: true,
      })
    })

    await bookingTest('both sides of a transfer change right away', async () => {
      const steps = await page(
        withSaved +
          `
        show(transferOf('Lena Muster'))
        const before = savedNow()
        const now = () => {
          const [r, p] = [-12300, 12300].map((n) => payments('Lena Muster').find((x) => x.amount === n))
          return [r.transfer, p.transfer, q('.txPair .txToggle small').innerText]
        }
        const steps = {}
        await flip('transfer')
        steps.neither = now()
        await flip('pairTransfer')
        steps.other = now()
        await choice('cat', 'Geschenke')
        steps.category = [...now(), payments('Lena Muster').map((r) => r.cat || '').sort().join()]
        await choice('cat', 'Umbuchung')
        steps.back = [...now().slice(0, 2), q('[name=transfer]').checked, savedNow() === before]
        return steps`,
      )
      assert.deepEqual(steps, {
        neither: [false, false, 'Beide sind keine Umbuchung mehr'],
        other: [false, true, 'Nur diese Buchung'],
        category: [false, true, 'Nur diese Buchung', 'Geschenke,Umbuchung'],
        back: [true, true, true, false],
      })
    })

    await bookingTest('savings leave the other side of a transfer as it is', async () => {
      const results = await page(
        withSaved +
          `
        for (const a of app.data.accounts) a.own = 'iban ' + a.id
        let amount = 12300
        const results = {}
        const now = () => {
          const [r, p] = [-amount, amount].map((n) => app.data.rows.find((x) => x.amount === n))
          return [r.transfer, p.transfer, q('[name=transfer]').checked, visible('.txPair .txToggle')]
        }
        const visible = (selector) => !!q(selector)?.checkVisibility()
        // The bank names the numbers of both accounts, or only the names tell.
        for (const numbers of [true, false])
          for (const payment of [true, false]) {
            amount += 100
            const name = 'Testkonto ' + amount
            const own = (account, other) => ({ name, account, ...(numbers && { peer: 'iban ' + other }) })
            const p = booking({ ...own('savings', 'main'), amount })
            const r = booking({ ...own('main', 'savings'), amount: -amount })
            show(payment ? r : p)
            const steps = [now()]
            await choice('cat', 'Sparen')
            steps.push(now())
            // A note for the other one changes neither of them.
            q('dialog').close()
            edit(app.data.rows.findIndex((x) => x.amount === (payment ? amount : -amount)))
            set('memo', 'Urlaub')
            q('dialog form').requestSubmit()
            await turn()
            while (q('dialog[open]')) await new Promise((done) => setTimeout(done, 20))
            edit(app.data.rows.findIndex((x) => x.memo === 'Urlaub' && Math.abs(x.amount) === amount))
            steps.push(now())
            results[(payment ? 'payment' : 'arrival') + (numbers ? '' : ', by name')] = steps
            q('dialog').close()
          }
        return results`,
      )
      const transfer = [true, true, true, false]
      const payment = [transfer, [false, true, false, false], [false, true, true, false]]
      const arrival = [transfer, transfer, transfer]
      assert.deepEqual(results, {
        payment,
        arrival,
        'payment, by name': payment,
        'arrival, by name': arrival,
      })
    })

    await bookingTest('a choice takes the note and the contract along', async () => {
      const steps = await page(
        withSaved +
          `
        const line = () => q('.txContractBox summary span:nth-child(2)').innerText.split('\\n')[0]
        openRent({ confirmed: true })
        q('dialog').close()
        const latest = () => app.data.rows.find((r) => r.name === rent && r.amount === -95000)
        show(latest())
        const steps = { first: [button(), line()] }
        set('memo', 'Für Lena ')
        set('assignment', 'none')
        await turn()
        steps.waiting = [button(), line(), latest().memo || '', latest().contractId || '']
        await choice('cat', 'Geschenke')
        steps.chosen = [button(), line(), latest().memo, latest().contractId, latest().cat]
        // The next change to the note brings the button back, and the category stays as it is.
        set('memo', 'Für Jonas')
        steps.typed = button()
        q('dialog form').requestSubmit()
        await turn()
        steps.saved = [q('dialog').open, latest().memo, latest().cat]
        return steps`,
      )
      assert.deepEqual(steps, {
        first: [false, 'Monatlich'],
        waiting: [true, 'Monatlich', '', ''],
        chosen: [false, 'Keiner', 'Für Lena', 'none', 'Geschenke'],
        typed: true,
        saved: [false, 'Für Jonas', 'Geschenke'],
      })
      assert.deepEqual(errors, [])
    })

    await bookingTest('a saved choice leads back to a contract as it is now', async () => {
      const steps = await page(
        withSaved +
          `
        app.data.plans = {}
        openContract('Netflix')
        const lines = () => document.querySelectorAll('.contractBookings [data-pay^="open-"]')
        const head = () => ['h2', '.catPick button'].map((s) => q('dialog ' + s).innerText.trim())
        const steps = { first: head() }
        lines()[0].click()
        await choice('cat', 'Geschenke')
        press('bookingBack')
        steps.changed = head()
        // The link to a contract that is edited in its own window still leads there.
        const source = { name: 'Studio Muster', account: 'main', cat: 'Sport', title: '' }
        const start = day(app.today, 28)
        setContract(app.data, null, { ...source, amount: -4000, start, interval: 1 })
        show(booking({ name: 'Studio Muster', amount: -4000, date: day(start, -30) }))
        const link = () => q('.txContractFields [data-act^=plan-]')
        const own = () => [
          q('.txContractBox summary span:nth-child(2) > *').innerText,
          !link().hidden,
          app.active[link().dataset.act.slice(5)]?.name ?? '',
        ]
        await choice('cat', 'Geschenke')
        steps.own = own()
        // As if another device had removed a contract in front of it.
        const [other] = app.active
        app.data.rows = app.data.rows.filter((r) => !other.rows.includes(r))
        await choice('cat', 'Bildung')
        steps.moved = [other.name !== 'Studio Muster', ...own()]
        set('assignment', 'none')
        await choice('cat', 'Kleidung')
        steps.left = own()
        // And now this one.
        app.data.plans = {}
        await choice('cat', 'Geschenke')
        steps.gone = own()
        return steps`,
      )
      assert.deepEqual(steps, {
        first: ['Vertrag', 'Streaming'],
        changed: ['Vertrag', 'Geschenke'],
        own: ['Monatlich', true, 'Studio Muster'],
        moved: [true, 'Monatlich', true, 'Studio Muster'],
        left: ['Keiner', true, 'Studio Muster'],
        gone: ['Keiner', false, ''],
      })
    })

    await bookingTest('the category of a contract is saved as soon as it is chosen', async () => {
      await open('contracts')
      await page(withSaved + "openContract('Netflix'); window.before = savedNow()")
      const now = () =>
        page(
          withSaved +
            `
          const { id, manual } = contract('Netflix')
          return [found('Netflix'), app.data.plans[id], id in app.data.cycles || manual]`,
        )
      await click('[data-for=planCat]')
      await keys('drogerie\uE007')
      await until(windowMessage, /^Kategorie gespeichert · Demo$/)
      const all = (cat) => Array(5).fill(cat).join()
      assert.deepEqual(await now(), [all('Drogerie'), { cat: 'Drogerie' }, false])
      assert.deepEqual([await visible(mainDialog), await visible(saving)], [true, false])
      assert.equal(await page('return document.activeElement.dataset.for'), 'planCat')
      assert.match(await text('dialog .contractAsk'), /^Ist das ein Vertrag\?/, 'still open')
      const line = await page(
        "return [...document.querySelectorAll('main .contract')].find((x) => /Netflix/.test(x.innerText)).innerText",
      )
      assert.match(line, /Drogerie/, 'also in the list behind')

      // The automatic category leaves nothing of the first one behind.
      await click('[data-for=planCat]')
      await click('.catList [data-cat=""]')
      assert.equal(await page(withSaved + 'return savedNow() === window.before'), true)
      assert.equal(await text('dialog .catPick button'), 'Streaming')
      await click('dialog [data-act=close]')
      assert.deepEqual(errors, [])
    })

    await bookingTest('all the rest of a contract waits for the button', async () => {
      const steps = await page(
        withSaved +
          `
        openRent()
        const { id } = contract(rent)
        const stored = () => [app.data.plans[id], app.data.cycles[id] ?? '']
        const out = () => app.data.rows.filter((r) => r.contractId === 'none').length
        const steps = {}
        set('planned', '850')
        set('interval', '3')
        drop(0)
        const head = header().slice(0, 3)
        await pick('planCat', 'Bildung')
        steps.chosen = [...stored(), out(), button(), q('[name=planned]').value, states()[0].removed]
        steps.header = header().slice(0, 3).join() === head.join()
        submit()
        await turn()
        steps.saved = [...stored(), out(), q('dialog').open]
        // The settings of a contract stay when its category becomes the automatic one again.
        openContract(rent)
        await pick('planCat', '')
        steps.back = [...stored(), button()]
        return steps`,
      )
      const plan = { amount: 85000, end: '', dom: 0, title: '' }
      assert.deepEqual(steps, {
        chosen: [{ cat: 'Bildung' }, '', 0, true, '850,00\u00a0€', 1],
        header: true,
        saved: [{ ...plan, cat: 'Bildung' }, 3, 1, false],
        back: [{ ...plan, cat: '' }, 3, false],
      })
      assert.deepEqual(errors, [])
    })

    await bookingTest('a category alone does not confirm a contract', async () => {
      const steps = await page(
        withSaved +
          `
        // Lately the debit comes earlier in the month. Confirming the contract would go by the later day.
        let last = app.today
        while (+last.slice(-2) < 3 || +last.slice(-2) > 15) last = day(last, -1)
        const later = day(month(last, -1), 9)
        for (const date of [last, later, month(later, -1), month(later, -2)])
          booking({ name: 'Disney Plus', amount: -900, date })
        openContract('Disney Plus')
        const first = header().slice(0, 3).join()
        await pick('planCat', 'Bildung')
        const steps = { header: header().slice(0, 3).join() === first }
        const c = contract('Disney Plus')
        steps.open = [c.manual, !!q('.contractAsk'), app.data.plans[c.id]]
        // Whoever then rejects it keeps the category for the payments.
        press('rejectPlan')
        await turn()
        steps.rejected = [q('dialog').open, !!contract('Disney Plus'), found('Disney Plus')]
        return steps`,
      )
      assert.deepEqual(steps, {
        header: true,
        open: [false, true, { cat: 'Bildung' }],
        rejected: [false, false, 'Bildung,Bildung,Bildung,Bildung'],
      })
      assert.deepEqual(errors, [])
    })

    await bookingTest('a suggestion and a new contract are saved in one piece', async () => {
      await open('contracts')
      const steps = await page(
        withSaved +
          `
        const { newContract } = await import('/ui/contract-dialog.mjs')
        // Another price needs an answer first.
        const name = 'Disney Plus'
        for (const [n, amount] of [[-1, -900], [0, -2900]])
          booking({ name, amount, date: month(day(app.today, -5), n) })
        openContract(name)
        const before = savedNow()
        await pick('planCat', 'Bildung')
        const steps = { suggestion: [app.suggestions.length, picked(), button(), savedNow() === before] }
        press('confirmPlan')
        await turn()
        steps.confirmed = [q('dialog').open, contract(name).manual, found(name)]
        const then = savedNow()
        newContract()
        await pick('planCat', 'Bildung')
        steps.fresh = [title(), picked(), button(), savedNow() === then]
        return steps`,
      )
      assert.deepEqual(steps, {
        suggestion: [1, 'Bildung', true, true],
        confirmed: [false, true, 'Bildung,Bildung'],
        fresh: ['Vertrag hinzufügen', 'Bildung', true, true],
      })
      assert.deepEqual(errors, [])
    })

    await bookingTest('the category of a merchant is saved as soon as it is chosen', async () => {
      await page(
        withSaved +
          `
        const { manageShops } = await import('/ui/merchants.mjs')
        booking({ name: 'Disney Plus' })
        prepare(app.data)
        window.before = savedNow()
        manageShops({ term: 'disney' })`,
      )
      const now = () =>
        page(
          withSaved +
            `
          const own = Object.values(app.data.shops || {}).map(({ name, cat }) => [name, cat])
          const reset = q('dialog [data-act=resetShop]')
          return [found('Disney Plus'), own, picked(), button(), !reset.hidden && reset.innerText]`,
        )
      await click('dialog [data-act=shopItem-0]')
      assert.deepEqual(await now(), ['Streaming', [], 'Streaming', false, false])
      await click('[data-for=shopCat]')
      const without = 'return document.querySelectorAll(\'.catList [data-cat=""]\').length'
      assert.equal(await page(without), 0, 'a known merchant always has a category')
      await keys('drogerie\uE007')
      await until(windowMessage, /^Kategorie gespeichert · Demo$/)
      const [found, [[name, cat]], ...shown] = await now()
      assert.deepEqual([found, cat], ['Drogerie', 'Drogerie'])
      assert.deepEqual(shown, ['Drogerie', false, 'Standard wiederherstellen'])
      assert.equal(await page('return document.activeElement.dataset.for'), 'shopCat')
      const line =
        "[...document.querySelectorAll('main .row')].find((x) => /Disney/.test(x.innerText))"
      assert.match(
        await page('return ' + line + '.innerText'),
        /\nDrogerie · /,
        'also in the list behind',
      )

      // The category it had leaves no rule behind.
      await click('[data-for=shopCat]')
      await keys('streaming\uE007')
      assert.deepEqual(await now(), ['Streaming', [], 'Streaming', false, false])

      // Only the rest needs the button.
      await click('dialog [name=shopName]')
      assert.equal(await visible(saving), true)

      // The list with all merchants knows the new one as well.
      await click('[data-for=shopCat]')
      await keys('kino\uE007')
      await click('dialog [data-act=back]')
      assert.equal(await text('dialog .shopItem'), name + '\nKino · Eigene Regel')
      await click('dialog [data-act=newShop]')
      await click('[data-for=shopCat]')
      assert.equal(await text('.catList [data-cat=""]'), 'Bitte auswählen')
      await keys('kino\uE007')
      assert.deepEqual([await text('dialog h2'), await visible(saving)], ['Neuer Händler', true])
      await click('dialog [data-act=close]')
      assert.deepEqual(errors, [])
    })

    await bookingTest('all the rest of a merchant waits for the button', async () => {
      const steps = await page(
        withSaved +
          `
        const { manageShops } = await import('/ui/merchants.mjs')
        const { changeShop, shopIndex } = await import('/shared/merchants.mjs')
        const openShop = (term) => {
          manageShops({ term })
          press('shopItem-0')
        }
        const rule = (id) => app.data.shops?.[id] || null
        const { id, name } = shopIndex(app.data).list.find((x) => /^disney/i.test(x.name))
        const tag = 'shop:' + id
        const steps = {}
        // The rule of a booking comes back as well.
        app.data.tags[tag] = 'Bildung'
        openShop('disney')
        const reset = () => !q('dialog [data-act=resetShop]').hidden
        steps.first = [picked(), reset()]
        await pick('shopCat', 'Bekleidung')
        steps.chosen = [rule(id).cat, tag in app.data.tags, reset()]
        await pick('shopCat', 'Bildung')
        steps.back = [rule(id), app.data.tags[tag], reset()]

        set('shopName', 'Kino daheim')
        await pick('shopCat', 'Bekleidung')
        steps.typed = [rule(id).name === name, q('[name=shopName]').value, button()]
        // The question before the rule goes leads back to the same window.
        press('resetShop')
        const asked = title()
        press('back')
        steps.asked = [asked, picked(), q('[name=shopName]').value, button()]
        q('dialog form').requestSubmit()
        await turn()
        steps.saved = [title(), rule(id).name, rule(id).cat]

        // The names of a merchant of one's own stay, even if they would not be allowed any more.
        changeShop(app.data, '', 'Testladen', 'Bekleidung', ['Testmarkt'])
        app.data.shops['@anders'] = { name: 'Testmarkt', cat: 'Bildung', aliases: ['Testladen'] }
        manageShops({ term: 'testladen' })
        const places = [...document.querySelectorAll('.shopItem')].map((x) => x.children[1].firstChild.data)
        press('shopItem-' + places.indexOf('Testladen'))
        await pick('shopCat', 'Kino')
        steps.own = [rule('@testladen'), q('dialog form > [role=alert]').textContent, reset()]
        await pick('shopCat', 'Bekleidung')
        steps.kept = [rule('@testladen'), reset()]

        // The Enter key in a window without a change makes no rule either.
        openShop('netflix')
        q('dialog form').requestSubmit()
        await turn()
        steps.nothing = [title(), Object.keys(app.data.shops).some((x) => /netflix/i.test(x))]
        return steps`,
      )
      const own = { name: 'Testladen', aliases: ['Testmarkt'] }
      assert.deepEqual(steps, {
        first: ['Bildung', true],
        chosen: ['Bekleidung', false, true],
        back: [null, 'Bildung', true],
        typed: [true, 'Kino daheim', true],
        asked: ['Standard wiederherstellen?', 'Bekleidung', 'Kino daheim', true],
        saved: ['Händler verwalten', 'Kino daheim', 'Bekleidung'],
        own: [{ ...own, cat: 'Kino' }, '', true],
        kept: [{ ...own, cat: 'Bekleidung' }, true],
        nothing: ['Händler verwalten', false],
      })
      assert.deepEqual(errors, [])
    })

    await bookingTest('a contract shows the category its booking has set since', async () => {
      const steps = await page(
        withSaved +
          `
        openContract('Netflix')
        await pick('planCat', 'Geschenke')
        q('.contractBookings summary').click()
        q('.contractBookings [data-pay^="open-"]').click()
        const steps = { booking: [title(), picked()] }
        await choice('cat', 'Bildung')
        press('bookingBack')
        steps.back = [title(), picked(), button(), q('.contractBookings').open]
        // Without a change in between it is the same window as before.
        const form = q('dialog form')
        q('.contractBookings [data-pay^="open-"]').click()
        press('bookingBack')
        steps.same = q('dialog form') === form
        return steps`,
      )
      assert.deepEqual(steps, {
        booking: ['Buchung', 'Geschenke'],
        back: ['Vertrag', 'Bildung', false, true],
        same: true,
      })
      assert.deepEqual(errors, [])
    })

    await bankTest('a choice keeps what others have saved in the meantime', async () => {
      const steps = await page(
        onServer(`
        for (const n of [9, 3, 0]) booking({ date: day(app.today, -n), bankId: 'n' + n })
        booking({ name: 'Testarchiv', bankId: 'archive' })
        prepare(app.data)
        const server = connected()
        edit(app.data.rows.findIndex((r) => r.bankId === 'n0'))
        const now = () => {
          const one = (id) => app.data.rows.find((r) => r.bankId === id)
          return [found('Testladen'), one('archive').cat || '', !!one('new')]
        }
        elsewhere((s) => {
          s.rows.find((r) => r.bankId === 'archive').cat = 'Bildung'
          s.rows.unshift({ ...booking({ bankId: 'new', name: 'Testdienst' }) })
          app.data.rows.pop()
        })
        const steps = {}
        choose('cat', 'Restaurants')
        await saved()
        steps.first = now()
        elsewhere((s) => (s.rows.find((r) => r.bankId === 'archive').cat = 'Gesundheit'))
        choose('cat', 'Drogerie')
        await saved()
        steps.second = now()
        choose('cat', '')
        await saved()
        steps.back = [...now(), app.data.tags.testladen || '', server.saves]
        steps.message = q('dialog .settingsFeedback').innerText
        return steps`),
      )
      const all = (cat) => [cat, cat, cat].join()
      assert.deepEqual(steps, {
        first: [all('Restaurants'), 'Bildung', true],
        second: [all('Drogerie'), 'Gesundheit', true],
        back: [all('Sonstiges?'), 'Gesundheit', true, '', 3],
        message: 'Buchung gespeichert · Synchronisiert',
      })
      assert.deepEqual(errors, [])
    })

    await bankTest('if saving a choice fails, the window shows what is really set', async () => {
      const steps = await page(
        onServer(`
        for (const n of [3, 0]) booking({ date: day(app.today, -n), bankId: 'n' + n })
        prepare(app.data)
        const server = connected()
        const answer = server.answers.save
        edit(app.data.rows.findIndex((r) => r.bankId === 'n0'))
        const now = () => [
          q('.txCategory .catPick button').innerText.trim(),
          q('[name=memo]').value,
          !q('dialog form > .primary').hidden,
          !q('.txOthers').hidden,
          q('dialog .settingsFeedback').innerText,
          found('Testladen'),
        ]
        const steps = {}
        set('memo', 'Für Lena')
        server.answers.save = () => ({ status: 500, error: 'Im Moment nicht.' })
        choose('cat', 'Restaurants')
        await saved()
        steps.failed = now()
        server.answers.save = answer
        choose('cat', 'Restaurants')
        await saved()
        steps.worked = now()
        // Another device gives the shop a category, and then this one does the same.
        q('dialog').close()
        edit(app.data.rows.findIndex((r) => r.bankId === 'n3'))
        q('[name=remember]').click()
        choose('cat', 'Geschenke')
        await saved()
        steps.alone = now()
        elsewhere((s) => (s.tags.testladen = 'Bildung'))
        set('memo', 'Sparen')
        choose('cat', 'Kleidung')
        await saved()
        q('[name=remember]').click()
        await saved()
        steps.conflict = now()
        return steps`),
      )
      const failed = 'Speichern nicht bestätigt. Bitte Daten erneut prüfen.'
      const done = 'Buchung gespeichert · Synchronisiert'
      const conflict = 'Die Daten wurden inzwischen aktualisiert. Bitte Änderung erneut eingeben.'
      assert.deepEqual(steps, {
        failed: ['Sonstiges', 'Für Lena', true, true, failed, 'Sonstiges?,Sonstiges?'],
        worked: ['Restaurants', 'Für Lena', false, true, done, 'Restaurants,Restaurants'],
        alone: ['Geschenke', '', false, true, done, 'Restaurants,Geschenke'],
        conflict: ['Kleidung', 'Sparen', false, false, conflict, 'Restaurants,Kleidung'],
      })
      assert.deepEqual(errors, [])
    })

    await bankTest('two bookings that look the same are not mixed up', async () => {
      const steps = await page(
        onServer(`
        const twins = (extra) => [{ cat: 'Bildung', noTransfer: true }, {}].map((own) => booking({ ...extra, ...own }))
        const [, second] = twins()
        const r = booking({ name: 'Lena Muster', amount: -12300 })
        twins({ name: 'Lena Muster', account: 'savings', amount: 12300 })
        prepare(app.data)
        const server = connected()
        const picked = () => q('.txCategory .catPick button').innerText.trim()
        edit(app.data.rows.indexOf(second))
        q('[name=remember]').click()
        choose('cat', 'Kleidung')
        await saved()
        const steps = { saved: found('Testladen') }
        const answer = server.answers.save
        server.answers.save = () => ({ status: 500, error: 'Im Moment nicht.' })
        choose('cat', 'Geschenke')
        await saved()
        steps.failed = picked()
        server.answers.save = answer
        q('dialog').close()
        edit(app.data.rows.findIndex((x) => x.name === 'Lena Muster' && x.amount < 0))
        q('[name=pairTransfer]').click()
        // A booking that has arrived in the meantime moves all the others.
        elsewhere((s) => s.rows.unshift({ ...s.rows[0], name: 'Testdienst', bankId: 'new' }))
        choose('cat', 'Geschenke')
        await saved()
        press('openPair')
        steps.other = picked()
        return steps`),
      )
      assert.deepEqual(steps, {
        saved: 'Bildung,Kleidung',
        failed: 'Kleidung',
        other: 'Umbuchung',
      })
      assert.deepEqual(errors, [])
    })

    await bankTest('the category of a reserved payment is saved right away as well', async () => {
      const steps = await page(
        onServer(`
        prepare(app.data)
        hold({ name: 'Testladen' })
        q('dialog').close()
        const server = connected()
        pendingDialog(0)
        const now = () => [
          q('.txCategory .catPick button').innerText.trim(),
          q('dialog .settingsFeedback').innerText,
          q('dialog form > .primary').hidden,
          (server.state.pendingChoices || []).map((r) => r.cat).join(),
        ]
        const steps = {}
        choose('cat', 'Geschenke')
        await saved()
        steps.first = now()
        choose('cat', 'Bildung')
        await saved()
        steps.second = now()
        const answer = server.answers.save
        server.answers.save = () => ({ status: 500, error: 'Im Moment nicht.' })
        choose('cat', 'Kleidung')
        await saved()
        steps.failed = now()
        server.answers.save = answer
        choose('cat', '')
        await saved()
        steps.back = now()
        return steps`),
      )
      const done = 'Buchung gespeichert · Synchronisiert'
      const failed = 'Speichern nicht bestätigt. Bitte Daten erneut prüfen.'
      assert.deepEqual(steps, {
        first: ['Geschenke', done, true, 'Geschenke'],
        second: ['Bildung', done, true, 'Bildung'],
        failed: ['Bildung', failed, true, 'Bildung'],
        back: ['Sonstiges', done, true, ''],
      })
      assert.deepEqual(errors, [])
    })

    await bankTest('a contract goes on with what others have saved', async () => {
      const steps = await page(
        onServer(`
        openRent()
        q('dialog').close()
        const server = connected()
        openContract(rent)
        const { id } = contract(rent)
        q('.contractBookings').open = true
        set('planned', '850')
        drop(0)
        q('[name=planned]').focus()
        const form = q('dialog form')
        elsewhere((s) => s.rows.unshift({ ...s.rows[0], name: 'Testdienst', bankId: 'new' }))
        set('planCat', 'Bildung')
        await saved()
        const steps = {}
        steps.merged = [
          q('dialog form') === form,
          document.activeElement.name,
          picked(),
          q('[name=planned]').value,
          states()[0].removed,
          said(),
        ]
        steps.stored = [server.state.plans[id], app.data.rows.some((r) => r.bankId === 'new')]
        q('dialog form').requestSubmit()
        await saved()
        const out = server.state.rows.filter((r) => r.contractId === 'none')
        steps.saved = [q('dialog').open, server.state.plans[id].amount, out.map((r) => [r.name, r.amount])]
        return steps`),
      )
      assert.deepEqual(spaced(steps), {
        merged: [
          true,
          'planned',
          'Bildung',
          '850,00 €',
          1,
          'Kategorie gespeichert · Synchronisiert',
        ],
        stored: [{ cat: 'Bildung' }, true],
        saved: [false, 85000, [['Lena und Jonas Muster', -95000]]],
      })
      assert.deepEqual(errors, [])
    })

    await bankTest('the buttons of a contract wait until its category is saved', async () => {
      const steps = await page(
        onServer(`
        openRent()
        q('dialog').close()
        const server = connected()
        const { id } = contract(rent)
        openContract(rent)
        const stored = (key = id) => [server.state.plans[key] || null, server.state.cycles[key] ?? null]
        const closed = async () => {
          server.release()
          while (q('dialog').open) await turn()
          await saved()
        }
        const steps = {}
        // If saving fails, the window shows what is really set, and nothing else follows.
        set('planned', '850')
        slowly('fails')
        await pick('planCat', 'Bildung')
        press('rejectPlan')
        await turn()
        steps.waiting = [q('dialog').open, q('dialog form').inert]
        server.release()
        await saved()
        await turn()
        steps.failed = [title(), picked(), q('[name=planned]').value, button(), said(), ...stored()]

        // Of several quick choices the last one counts.
        slowly()
        for (const cat of ['Bildung', 'Bekleidung', 'Drogerie']) await pick('planCat', cat)
        q('dialog form > .primary').click()
        await turn()
        steps.still = [q('dialog').open, server.saves, id in app.data.cycles]
        await closed()
        steps.saved = [...stored(), server.saves]

        openContract('Netflix')
        const netflix = contract('Netflix').id
        slowly()
        await pick('planCat', 'Bildung')
        press('rejectPlan')
        await closed()
        steps.rejected = [...stored(netflix), found('Netflix')]

        // What opens another window waits as well.
        openContract(rent)
        slowly()
        await pick('planCat', 'Bildung')
        press('removePlan')
        steps.question = title()
        server.release()
        await saved()
        await turn()
        steps.asked = title()
        press('contractBack')
        slowly()
        await pick('planCat', 'Bekleidung')
        q('.contractBookings [data-pay^="open-"]').click()
        steps.list = title()
        server.release()
        await saved()
        await turn()
        steps.booking = [title(), picked()]
        press('bookingBack')
        steps.back = [title(), picked(), button()]
        return steps`),
      )
      const plan = { amount: 85000, end: '', dom: 0, title: '' }
      const failed = 'Speichern nicht bestätigt. Bitte Daten erneut prüfen.'
      const five = (cat) => Array(5).fill(cat).join()
      assert.deepEqual(spaced(steps), {
        waiting: [true, true],
        failed: ['Vertrag', 'Miete', '850,00 €', true, failed, null, null],
        still: [true, 0, false],
        saved: [{ ...plan, cat: 'Drogerie' }, 1, 3],
        rejected: [null, 0, five('Bildung')],
        question: 'Vertrag',
        asked: 'Vertrag entfernen?',
        list: 'Vertrag',
        booking: ['Buchung', 'Bekleidung'],
        back: ['Vertrag', 'Bekleidung', false],
      })
      assert.deepEqual(errors, [])
    })

    await bankTest('a merchant shows what is really set if saving fails', async () => {
      const steps = await page(
        onServer(`
        const { manageShops } = await import('/ui/merchants.mjs')
        const { shopIndex } = await import('/shared/merchants.mjs')
        const { id } = shopIndex(app.data).list.find((x) => /^disney/i.test(x.name))
        app.data.shopImages = { [id]: 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=' }
        const server = connected()
        manageShops({ term: 'disney' })
        press('shopItem-0')
        const name = () => q('[name=shopName]').value
        const picture = () => !!q('dialog [data-act=removePicture]')
        const stored = () => Object.values(server.state.shops || {}).map((x) => x.cat)
        const steps = { first: [picture(), button()] }
        press('removePicture')
        steps.removed = [picture(), button()]
        set('shopName', 'Kino daheim')
        slowly('fails')
        await pick('shopCat', 'Bildung')
        press('back')
        server.release()
        await saved()
        await turn()
        steps.failed = [title(), picked(), name(), picture(), button(), said(), stored()]
        slowly()
        await pick('shopCat', 'Bildung')
        press('back')
        await turn()
        steps.waiting = [title(), stored()]
        server.release()
        while (title() !== 'Händler verwalten') await turn()
        steps.list = [q('.shopItem small').innerText, stored()]
        // Neither the new name nor the picture that was taken out has been saved.
        press('shopItem-0')
        steps.rest = [name() !== 'Kino daheim', picture()]
        // Nor is what is typed when the button follows the category at once.
        set('shopName', 'Kino daheim')
        slowly()
        await pick('shopCat', 'Bekleidung')
        q('dialog form > .primary').click()
        server.release()
        while (title() !== 'Händler verwalten') await turn()
        steps.both = Object.values(server.state.shops).map((x) => [x.name, x.cat])
        // The question before the rule goes waits as well.
        press('shopItem-0')
        slowly()
        await pick('shopCat', 'Kino')
        press('resetShop')
        await turn()
        steps.still = title()
        server.release()
        while (title() === steps.still) await turn()
        steps.question = [title(), stored()]
        return steps`),
      )
      const failed = 'Speichern nicht bestätigt. Bitte Daten erneut prüfen.'
      assert.deepEqual(steps, {
        first: [true, false],
        removed: [false, true],
        failed: ['Händler bearbeiten', 'Streaming', 'Kino daheim', false, true, failed, []],
        waiting: ['Händler bearbeiten', []],
        list: ['Bildung · Eigene Regel', ['Bildung']],
        rest: [true, true],
        both: [['Kino daheim', 'Bekleidung']],
        still: 'Händler bearbeiten',
        question: ['Standard wiederherstellen?', ['Kino']],
      })
      assert.deepEqual(errors, [])
    })

    await bankTest('what leads out of the window waits until a choice is saved', async () => {
      const steps = await page(
        onServer(`
        app.data.plans = {}
        const server = connected()
        openContract('Netflix')
        document.querySelector('.contractBookings [data-pay^="open-"]').click()
        // If saving fails, the window stays and says so.
        slowly('fails')
        choose('cat', 'Geschenke')
        await turn()
        press('bookingBack')
        server.release()
        await saved()
        const steps = { failed: [title(), picked(), said()] }
        slowly()
        choose('cat', 'Geschenke')
        await turn()
        // Several choices while the first one is on its way are saved together.
        for (const cat of ['Bildung', 'Kleidung', 'Restaurants']) choose('cat', cat)
        press('bookingBack')
        await turn()
        steps.waiting = [title(), q('dialog form').inert]
        server.release()
        while (title() === 'Buchung') await turn()
        steps.after = [title(), picked(), server.saves]
        steps.stored = Object.values(server.state.plans).map((plan) => plan.cat)
        // So does the way to the other side of a transfer. Back in the window everything works again.
        q('dialog').close()
        show(transferOf('Lena Muster'))
        slowly()
        choose('cat', 'Geschenke')
        await turn()
        press('openPair')
        server.release()
        while (!q('dialog [data-act=bookingBack]')) await turn()
        press('bookingBack')
        steps.usable = [picked(), !q('dialog form').inert]
        // Whoever closes the window in the meantime does not see it again.
        slowly()
        choose('cat', 'Bildung')
        await turn()
        press('openPair')
        q('dialog').close()
        server.release()
        await saved()
        await turn()
        steps.closed = [!q('dialog').open, payments('Lena Muster').find((r) => r.amount < 0).cat]
        return steps`),
      )
      assert.deepEqual(steps, {
        failed: ['Buchung', 'Streaming', 'Speichern nicht bestätigt. Bitte Daten erneut prüfen.'],
        waiting: ['Buchung', true],
        after: ['Vertrag', 'Restaurants', 2],
        stored: ['Restaurants'],
        usable: ['Geschenke', true],
        closed: [true, 'Bildung'],
      })
      assert.deepEqual(errors, [])
    })
  },
)
