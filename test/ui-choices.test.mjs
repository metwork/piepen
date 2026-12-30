// What is chosen in the window of a booking is saved right away, while the window stays open.
import assert from 'node:assert/strict'
import {
  category,
  mainDialog,
  saving,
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

    await bookingTest('a choice takes the note and the contract along', async () => {
      const steps = await page(
        withSaved +
          `
        const button = () => !q('dialog form > .primary').hidden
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

    await bankTest('what leads out of the window waits until a choice is saved', async () => {
      const steps = await page(
        onServer(`
        app.data.plans = {}
        const server = connected()
        openContract('Netflix')
        document.querySelector('.contractBookings [data-pay^="open-"]').click()
        const title = () => q('dialog h2').innerText
        const picked = () => q('dialog .catPick button').innerText.trim()
        let release
        const slowly = () => (server.wait = new Promise((done) => (release = done)))
        // If saving fails, the window stays and says so.
        const answer = server.answers.save
        server.answers.save = async () => {
          await server.wait
          return { status: 500, error: 'Im Moment nicht.' }
        }
        slowly()
        choose('cat', 'Geschenke')
        await turn()
        press('bookingBack')
        release()
        await saved()
        const steps = { failed: [title(), picked(), q('dialog .settingsFeedback').innerText] }
        server.answers.save = answer
        slowly()
        choose('cat', 'Geschenke')
        await turn()
        // Several choices while the first one is on its way are saved together.
        for (const cat of ['Bildung', 'Kleidung', 'Restaurants']) choose('cat', cat)
        press('bookingBack')
        await turn()
        steps.waiting = [title(), q('dialog form').inert]
        release()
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
        release()
        while (!q('dialog [data-act=bookingBack]')) await turn()
        press('bookingBack')
        steps.usable = [picked(), !q('dialog form').inert]
        // Whoever closes the window in the meantime does not see it again.
        slowly()
        choose('cat', 'Bildung')
        await turn()
        press('openPair')
        q('dialog').close()
        release()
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
